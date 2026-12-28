import { ensureOfferHistory } from './offer-history.js';

const DAY = 86400000;
const MAX_CENTS = 100000000;
const MAX_SOURCES = 5;

function safeUrl(value) {
  try {
    const url = new URL(String(value || ''));
    if (url.protocol !== 'https:' || url.username || url.password || url.port
      || !url.hostname.includes('.') || url.hostname === 'localhost'
      || url.hostname.endsWith('.local') || /^[0-9.]+$/.test(url.hostname)) return '';
    url.hash = '';
    return url.href.slice(0, 500);
  } catch { return ''; }
}

export function extractWebCitations(payload) {
  const found = new Map();
  for (const step of Array.isArray(payload?.steps) ? payload.steps : []) {
    for (const block of Array.isArray(step?.content) ? step.content : []) {
      for (const annotation of Array.isArray(block?.annotations) ? block.annotations : []) {
        if (annotation?.type !== 'url_citation') continue;
        const url = safeUrl(annotation.url);
        if (url && !found.has(url)) found.set(url, { url, title: String(annotation.title || url).slice(0, 120) });
      }
    }
  }
  return [...found.values()].slice(0, MAX_SOURCES);
}

function evaluatePrices(rows, now) {
  const dayKey = timestamp => Math.floor((timestamp - 10800000) / DAY);
  const daily = new Map();
  const clean = rows.filter(row => Number.isSafeInteger(row.amount) && row.amount > 0
    && row.amount <= MAX_CENTS && Number.isSafeInteger(row.checked_at)
    && row.checked_at <= now && now - row.checked_at <= 30 * DAY)
    .sort((a, b) => b.checked_at - a.checked_at);
  for (const row of clean) {
    const key = dayKey(row.checked_at);
    if (!daily.has(key)) daily.set(key, row);
  }
  const points = [...daily.values()].sort((a, b) => b.checked_at - a.checked_at);
  const latest = points[0] || null;
  const baseline = points.slice(1, 8).map(row => row.amount);
  const mean = baseline.length ? baseline.reduce((sum, value) => sum + value, 0) / baseline.length : null;
  const change = mean && latest ? Math.round((latest.amount / mean - 1) * 1000) / 10 : null;
  const refs = new Set(clean.map(row => safeUrl(row.reference_url)).filter(Boolean));
  let score = 50, verdict = 'dados_insuficientes';
  const strengths = [], risks = [];
  if (latest && mean && baseline.length >= 3) {
    score = Math.max(0, Math.min(100, Math.round(70 - change * 2)));
    if (change <= -10) {
      verdict = 'favoravel';
      strengths.push('Preço atual pelo menos 10% abaixo da média dos registros anteriores.');
    } else {
      verdict = 'cautela';
      strengths.push(change <= 0 ? 'Preço atual igual ou abaixo da média recente.' : 'Histórico de preços permite comparação.');
      if (change > 0) risks.push('Preço atual acima da média dos registros anteriores.');
    }
  } else {
    risks.push('Histórico insuficiente para comparar o preço atual com segurança.');
  }
  if (refs.size < 2) {
    risks.push('Há menos de duas páginas de referência distintas para comparação.');
    if (verdict === 'favoravel') verdict = 'cautela';
    score = Math.min(score, 69);
  }
  if (latest && now - latest.checked_at > DAY) {
    risks.push('O registro mais recente tem mais de 24 horas.');
    if (verdict === 'favoravel') verdict = 'cautela';
    score = Math.min(score, 69);
  }
  if (!latest) risks.push('O coletor não registrou preço nos últimos 30 dias.');
  const sources = [];
  for (const row of clean) {
    const url = safeUrl(row.reference_url);
    if (url && !sources.some(source => source.url === url)) {
      sources.push({ url, title: String(row.source || 'Fonte coletada').slice(0, 120) });
    }
    if (sources.length >= MAX_SOURCES) break;
  }
  const summary = latest
    ? 'Avaliação limitada ao preço e ao histórico salvo pelo coletor; não avalia qualidade, reputação do vendedor ou disponibilidade. Último registro: R$ '
      + (latest.amount / 100).toFixed(2).replace('.', ',') + '. '
      + (mean ? 'Variação frente à média de ' + baseline.length + ' registros anteriores: '
        + (change > 0 ? '+' : '') + change + '%.' : 'Ainda não há histórico anterior suficiente para medir tendência.')
      + ' Amostra: ' + clean.length + ' registros em ' + points.length + ' dias, com ' + refs.size + ' páginas de referência.'
    : 'Sem registro recente do coletor para avaliar este produto. Nenhuma conclusão de preço foi gerada.';
  return { score, verdict, summary: summary.slice(0, 500), strengths, risks, sources,
    sampleCount: clean.length, dayCount: points.length, latestAt: latest?.checked_at || 0,
    priceChangePercent: change };
}

export async function researchApprovedProduct(env, db, products, { now = Date.now() } = {}) {
  const approved = (Array.isArray(products) ? products : [])
    .filter(product => product?.visible === true && typeof product.id === 'string'
      && typeof product.name === 'string' && typeof product.link === 'string')
    .sort((a, b) => a.id.localeCompare(b.id));
  if (!approved.length) return { status: 'empty', detail: 'Nenhum produto aprovado e visível para avaliar.' };
  await ensureOfferHistory(db);
  await db.prepare("CREATE TABLE IF NOT EXISTS ai_product_research (id TEXT PRIMARY KEY, product_id TEXT NOT NULL, researched_at INTEGER NOT NULL, status TEXT NOT NULL, score INTEGER NOT NULL, verdict TEXT NOT NULL, evaluation_json TEXT NOT NULL, sources_json TEXT NOT NULL)").run();
  const prior = await db.prepare('SELECT product_id, MAX(researched_at) AS researched_at FROM ai_product_research GROUP BY product_id').all();
  const lastChecked = new Map((prior.results || []).map(row => [row.product_id, Number(row.researched_at) || 0]));
  approved.sort((a, b) => (lastChecked.get(a.id) || 0) - (lastChecked.get(b.id) || 0) || a.id.localeCompare(b.id));
  const product = approved[0];
  const query = "SELECT h.amount, h.checked_at, h.observation_id, COALESCE(s.source, 'manual') AS source, COALESCE(s.reference_url, '') AS reference_url FROM offer_price_history h LEFT JOIN offer_price_sources s ON s.observation_id = h.observation_id WHERE h.product_id = ? AND h.affiliate_link = ? AND h.checked_at >= ? AND h.checked_at <= ? AND h.amount BETWEEN 1 AND ? AND (COALESCE(s.note,'')<>'browser-manual' OR s.reference_url=h.affiliate_link) ORDER BY h.checked_at DESC, h.observation_id DESC LIMIT 300";
  const result = await db.prepare(query).bind(product.id, product.link, now - 30 * DAY, now, MAX_CENTS).all();
  const evaluation = evaluatePrices(result.results || [], now);
  const status = evaluation.verdict !== 'dados_insuficientes' ? 'ok' : 'warning';
  const detail = status === 'ok'
    ? 'Avaliação feita sem busca paga, com dados do coletor e histórico de preços.'
    : evaluation.latestAt ? 'Há dados do coletor, mas a amostra ainda é pequena para uma avaliação firme.'
      : 'Aguardando o coletor registrar preços para este produto.';
  await db.prepare('INSERT INTO ai_product_research (id,product_id,researched_at,status,score,verdict,evaluation_json,sources_json) VALUES(?,?,?,?,?,?,?,?)')
    .bind(crypto.randomUUID(), product.id, now, status, evaluation.score, evaluation.verdict,
      JSON.stringify(evaluation), JSON.stringify(evaluation.sources)).run();
  await db.prepare("DELETE FROM ai_product_research WHERE id NOT IN (SELECT id FROM ai_product_research ORDER BY researched_at DESC,id DESC LIMIT 100)").run();
  return { status, detail, product: product.name, score: evaluation.score,
    verdict: evaluation.verdict, summary: evaluation.summary, strengths: evaluation.strengths,
    risks: evaluation.risks, sources: evaluation.sources, sampleCount: evaluation.sampleCount,
    dayCount: evaluation.dayCount, priceChangePercent: evaluation.priceChangePercent };
}

export async function recentProductResearch(db, limit = 12) {
  const safeLimit = Math.max(1, Math.min(50, Math.floor(Number(limit) || 12)));
  const result = await db.prepare('SELECT id,product_id,researched_at,status,score,verdict,evaluation_json,sources_json FROM ai_product_research ORDER BY researched_at DESC,id DESC LIMIT ?')
    .bind(safeLimit).all();
  return (result.results || []).map(row => {
    let evaluation = {}, sources = [];
    try { evaluation = JSON.parse(row.evaluation_json) || {}; } catch {}
    try { sources = JSON.parse(row.sources_json) || []; } catch {}
    return { ...row, evaluation, sources };
  });
}
