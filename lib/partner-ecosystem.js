import { productGroups,productTitleKey } from './product-identity.js';
const DEFAULT_PLATFORMS = [
  { id: 'magalu', name: 'Magalu / Parceiro Magalu', kind: 'marketplace', status: 'active', commission_label: '3% a 12%', affiliate_url: 'https://www.magazinevoce.com.br/', assigned_agent: 'priceintel', notes: 'Comparativo de preços e vitrine de eletrônicos, casa e beleza.' },
  { id: 'facebook', name: 'Facebook / Meta Ads & Shops', kind: 'media', status: 'active', commission_label: 'Tráfego + Catálogo', affiliate_url: 'https://www.facebook.com/', assigned_agent: 'copywriter', notes: 'Campanhas pagas, grupos e testes de criativos A/B.' },
  { id: 'instagram', name: 'Instagram', kind: 'media', status: 'active', commission_label: 'Orgânico + Story/Reel', affiliate_url: 'https://www.instagram.com/', assigned_agent: 'copywriter', notes: 'Estúdio da Maya, inbox de comentários e Link na Bio.' },
  { id: 'mercadolivre', name: 'Mercado Livre', kind: 'marketplace', status: 'active', commission_label: 'Até 16%', affiliate_url: 'https://www.mercadolivre.com.br/', assigned_agent: 'priceintel', notes: 'Links de afiliado existentes na vitrine.' },
  { id: 'amazon', name: 'Amazon Associados', kind: 'marketplace', status: 'testing', commission_label: '5% a 15%', affiliate_url: 'https://www.amazon.com.br/', assigned_agent: 'partnerhunter', notes: 'Avaliar giro de importados e eletrônicos recorrentes.' },
  { id: 'shopee', name: 'Shopee Afiliados', kind: 'marketplace', status: 'testing', commission_label: '3% a 14%', affiliate_url: 'https://shopee.com.br/', assigned_agent: 'partnerhunter', notes: 'Boa conversão para itens de ticket baixo/médio e kits.' },
  { id: 'tiktok', name: 'TikTok / TikTok Shop', kind: 'media', status: 'planned', commission_label: 'Reels & Descoberta', affiliate_url: 'https://www.tiktok.com/', assigned_agent: 'copywriter', notes: 'Reaproveitar roteiros curtos da Maya.' },
  { id: 'youtube', name: 'YouTube / Shorts', kind: 'media', status: 'planned', commission_label: 'Reviews & Busca', affiliate_url: 'https://www.youtube.com/', assigned_agent: 'researcher', notes: 'Reviews comparativos e links na descrição.' },
];

export const PLATFORM_STATUSES = ['active', 'testing', 'planned', 'paused'];
export const PLATFORM_KINDS = ['marketplace', 'media'];
export const STOCK_READINESS = ['candidate', 'validated', 'priority_stock', 'discarded'];
export const BESTSELLER_STATUSES = ['draft', 'approved_catalog', 'stock_queue'];

const safeUrl = (raw) => {
  const s = String(raw || '').trim().slice(0, 400);
  if (!s) return '';
  return /^https:\/\/[^\s]+$/i.test(s) ? s : null;
};

export async function ensurePartnerEcosystem(db) {
  if (!db) throw Error('Banco indisponível');
  await db.batch([
    db.prepare(`CREATE TABLE IF NOT EXISTS affiliate_platforms (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      kind TEXT NOT NULL DEFAULT 'marketplace',
      status TEXT NOT NULL DEFAULT 'planned',
      commission_label TEXT NOT NULL DEFAULT '',
      affiliate_url TEXT NOT NULL DEFAULT '',
      assigned_agent TEXT NOT NULL DEFAULT 'partnerhunter',
      notes TEXT NOT NULL DEFAULT '',
      updated_at INTEGER NOT NULL DEFAULT 0
    )`),
    db.prepare(`CREATE TABLE IF NOT EXISTS bestseller_evaluations (
      id TEXT PRIMARY KEY,
      product_name TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT '',
      platform_id TEXT NOT NULL DEFAULT 'magalu',
      source_url TEXT NOT NULL DEFAULT '',
      avg_price_cents INTEGER NOT NULL DEFAULT 0,
      demand_score INTEGER NOT NULL DEFAULT 50,
      margin_score INTEGER NOT NULL DEFAULT 50,
      stock_readiness TEXT NOT NULL DEFAULT 'candidate',
      evaluation_summary TEXT NOT NULL DEFAULT '',
      agent_id TEXT NOT NULL DEFAULT 'researcher',
      status TEXT NOT NULL DEFAULT 'draft',
      created_at INTEGER NOT NULL DEFAULT 0,
      updated_at INTEGER NOT NULL DEFAULT 0
    )`),
    ...DEFAULT_PLATFORMS.map(p =>
      db.prepare(
        'INSERT OR IGNORE INTO affiliate_platforms(id, name, kind, status, commission_label, affiliate_url, assigned_agent, notes, updated_at) VALUES(?, ?, ?, ?, ?, ?, ?, ?, 0)'
      ).bind(p.id, p.name, p.kind, p.status, p.commission_label, p.affiliate_url, p.assigned_agent, p.notes)
    ),
  ]);
}

export async function listPlatforms(db) {
  await ensurePartnerEcosystem(db);
  const { results } = await db.prepare('SELECT * FROM affiliate_platforms ORDER BY CASE status WHEN \'active\' THEN 0 WHEN \'testing\' THEN 1 WHEN \'planned\' THEN 2 ELSE 3 END, name ASC').all();
  return results;
}

export async function upsertPlatform(db, payload) {
  await ensurePartnerEcosystem(db);
  const id = String(payload?.id || '').trim().toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 40);
  const name = String(payload?.name || '').trim().slice(0, 80);
  if (!id || !name) return { ok: false, error: 'Informe identificador e nome da plataforma.' };
  const kind = PLATFORM_KINDS.includes(payload?.kind) ? payload.kind : 'marketplace';
  const status = PLATFORM_STATUSES.includes(payload?.status) ? payload.status : 'planned';
  const commission = String(payload?.commission_label || '').trim().slice(0, 60);
  const url = safeUrl(payload?.affiliate_url);
  if (url === null) return { ok: false, error: 'URL de afiliado deve começar com https://' };
  const agent = ['partnerhunter', 'researcher', 'priceintel', 'copywriter', 'analyst', 'producthunter', 'siteeditor', 'publisher'].includes(payload?.assigned_agent)
    ? payload.assigned_agent
    : 'partnerhunter';
  const notes = String(payload?.notes || '').trim().slice(0, 260);
  const now = Date.now();
  await db.prepare(
    `INSERT INTO affiliate_platforms(id, name, kind, status, commission_label, affiliate_url, assigned_agent, notes, updated_at)
     VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       name = excluded.name,
       kind = excluded.kind,
       status = excluded.status,
       commission_label = excluded.commission_label,
       affiliate_url = excluded.affiliate_url,
       assigned_agent = excluded.assigned_agent,
       notes = excluded.notes,
       updated_at = excluded.updated_at`
  ).bind(id, name, kind, status, commission, url, agent, notes, now).run();
  return { ok: true, id };
}

export async function listBestsellers(db,{dedupe=false}={}) {
  await ensurePartnerEcosystem(db);
  const { results } = await db.prepare(
    'SELECT * FROM bestseller_evaluations ORDER BY CASE stock_readiness WHEN \'priority_stock\' THEN 0 WHEN \'validated\' THEN 1 WHEN \'candidate\' THEN 2 ELSE 3 END, demand_score DESC, updated_at DESC'
  ).all();
  return dedupe?productGroups(results).map(group=>group.items[0]):results;
}

export async function saveBestsellerEvaluation(db, payload, { insertOnly=false }={}) {
  await ensurePartnerEcosystem(db);
  const productName = String(payload?.product_name || '').trim().slice(0, 120);
  if (!productName) return { ok: false, error: 'Informe o nome do produto avaliado.' };
  const category = String(payload?.category || 'Geral').trim().slice(0, 60);
  const platformId = String(payload?.platform_id || 'magalu').trim().toLowerCase().slice(0, 40);
  const sourceUrl = safeUrl(payload?.source_url);
  if (sourceUrl === null) return { ok: false, error: 'Link de referência deve começar com https://' };
  const avgPriceCents = Math.max(0, Math.min(100_000_000, Math.round(Number(payload?.avg_price_cents) || 0)));
  const demandScore = Math.max(0, Math.min(100, Math.round(Number(payload?.demand_score) || 50)));
  const marginScore = Math.max(0, Math.min(100, Math.round(Number(payload?.margin_score) || 50)));
  const stockReadiness = STOCK_READINESS.includes(payload?.stock_readiness) ? payload.stock_readiness : 'candidate';
  const status = BESTSELLER_STATUSES.includes(payload?.status) ? payload.status : 'draft';
  const summary = String(payload?.evaluation_summary || '').trim().slice(0, 500);
  const agentId = String(payload?.agent_id || 'researcher').trim().slice(0, 40) || 'researcher';
  const id = typeof payload?.id === 'string' && /^[a-z0-9-]{6,64}$/.test(payload.id)
    ? payload.id
    : 'bs-' + crypto.randomUUID().replaceAll('-', '').slice(0, 16);
  const now = Date.now();
  const write=await db.prepare(
    `INSERT INTO bestseller_evaluations(id, product_name, category, platform_id, source_url, avg_price_cents, demand_score, margin_score, stock_readiness, evaluation_summary, agent_id, status, created_at, updated_at)
     VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) ${insertOnly?'DO NOTHING':`DO UPDATE SET
       product_name = excluded.product_name,
       category = excluded.category,
       platform_id = excluded.platform_id,
       source_url = excluded.source_url,
       avg_price_cents = excluded.avg_price_cents,
       demand_score = excluded.demand_score,
       margin_score = excluded.margin_score,
       stock_readiness = excluded.stock_readiness,
       evaluation_summary = excluded.evaluation_summary,
       status = excluded.status,
       updated_at = excluded.updated_at`}`
  ).bind(id, productName, category, platformId, sourceUrl, avgPriceCents, demandScore, marginScore, stockReadiness, summary, agentId, status, now, now).run();
  return { ok: !insertOnly||Boolean(write.meta.changes), id };
}

export async function updateBestsellerStatus(db, id, stockReadiness, status) {
  await ensurePartnerEcosystem(db);
  if (!id || !STOCK_READINESS.includes(stockReadiness) || !BESTSELLER_STATUSES.includes(status)) {
    return { ok: false, error: 'Dados de status inválidos.' };
  }
  const res = await db.prepare(
    'UPDATE bestseller_evaluations SET stock_readiness = ?, status = ?, updated_at = ? WHERE id = ?'
  ).bind(stockReadiness, status, Date.now(), id).run();
  return { ok: Boolean(res?.meta?.changes) };
}

export async function evaluateBestsellersWithAI({ db, apiKey, site, demandMap, askGemini, postMessage, dedupe=false }) {
  await ensurePartnerEcosystem(db);
  if (!apiKey) return { ok: false, reason: 'GEMINI_API_KEY ausente.' };
  const platforms = await listPlatforms(db);
  const existing = await listBestsellers(db);
  const visible = (site?.products || []).filter(p => p.visible);
  const categories = [...new Set(visible.map(p => p.category).filter(Boolean))];
  const topDemand = visible
    .map(p => ({ id: p.id, name: p.name, category: p.category, clicks: demandMap?.get(p.id) || 0 }))
    .sort((a, b) => b.clicks - a.clicks)
    .slice(0, 6);

  const activePlatforms = platforms.filter(p => p.status === 'active' || p.status === 'testing').map(p => ({
    id: p.id, name: p.name, kind: p.kind, status: p.status,
  }));

  const seen=dedupe?new Set([...existing.map(e=>productTitleKey(e.product_name)),...(site?.products||[]).map(p=>productTitleKey(p.name))]):null;
  const out = await askGemini(
    apiKey,
    'Você é a Pesquisadora (Curadoria & Catálogo para Estoque Futuro) da MECCARTPLACE. Com base apenas nas categorias atuais da loja, nos cliques reais da vitrine e nas plataformas/mídias conectadas (ex.: Magalu, Facebook, Mercado Livre, Shopee, Amazon), avalie de 2 a 3 tipos de produtos mais vendidos coerentes com o catálogo atual que façam sentido testar como afiliado agora e preparar para futura venda com estoque próprio. Não invente números externos de faturamento ou vendas que não estejam nos dados; explique a coerência de categoria, giro esperado e margem qualitativa. Retorne JSON: {"evaluations": [{"product_name": string, "category": string, "platform_id": string, "demand_score": number 0..100, "margin_score": number 0..100, "stock_readiness": "candidate"|"validated", "evaluation_summary": string até 280 chars}]}.',
    JSON.stringify({ categories, topDemand, activePlatforms, alreadyEvaluated: existing.slice(0, dedupe?50:8).map(e => e.product_name),
     ...(dedupe?{avoid:'Não proponha novamente modelos no catálogo nem já avaliados. Pode retornar uma lista vazia.'}:{}) })
  );

  const items = Array.isArray(out?.evaluations) ? out.evaluations.slice(0, 3) : [];
  let saved = 0;
  for (const item of items) {
    if (!item?.product_name) continue;
    const key=dedupe?productTitleKey(item.product_name):'';
    if(dedupe&&(!key||seen.has(key)))continue;
    if(dedupe)seen.add(key);
    const digest=dedupe?Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(key))),b=>b.toString(16).padStart(2,'0')).join('').slice(0,40):'';
    const dup = existing.find(e => e.product_name.toLowerCase() === String(item.product_name).trim().toLowerCase());
    if (dup) continue;
    const r = await saveBestsellerEvaluation(db, {
      ...(dedupe?{id:'bs-'+digest}:{}),
      product_name: item.product_name,
      category: item.category || categories[0] || 'Geral',
      platform_id: activePlatforms.some(p => p.id === item.platform_id) ? item.platform_id : (activePlatforms[0]?.id || 'magalu'),
      demand_score: item.demand_score,
      margin_score: item.margin_score,
      stock_readiness: item.stock_readiness === 'validated' ? 'validated' : 'candidate',
      evaluation_summary: item.evaluation_summary,
      agent_id: 'researcher',
      status: 'approved_catalog',
    },{insertOnly:dedupe});
    if (r.ok) saved++;
  }

  if (saved > 0 && typeof postMessage === 'function') {
    await postMessage(
      db,
      'researcher',
      'partnerhunter',
      'Catálogo de mais vendidos atualizado para futuro estoque',
      `Gabriel, avaliei ${saved} nova(s) oportunidade(s) de produtos mais vendidos alinhadas ao catálogo atual e às plataformas ativas. Confira em Plataformas & Estoque.`
    );
  }
  return { ok: true, saved };
}
