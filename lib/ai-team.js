import { readSite, validSite } from './site.js';
import { cleanSite, ensureAudit } from './security.js';
import { mediaExists, ensureMedia, isWebp, MAX_BYTES, MEDIA_LIMIT } from './media.js';
import { collect } from './intelligence.js';
import { ensureMarketing } from './marketing.js';
import { today } from '../assets/finance-model.js';

export const AGENT_DEFS = [
  {
    id: 'researcher',
    name: 'Pesquisadora',
    role: 'Curadoria e tendências',
    description: 'Analisa cliques, categorias e lacunas do catálogo para sugerir novos produtos e melhorias.',
    interval: 360,
  },
  {
    id: 'copywriter',
    name: 'Marketing & Produção Visual',
    role: 'Stories, Reels, duração e gatilhos',
    description: 'Especialista em marketing e produção visual: cria Stories e Reels com duração ideal (7s/15s/30s/45s) e gatilhos mentais alinhados a cada postagem.',
    interval: 360,
  },
  {
    id: 'publisher',
    name: 'Publicadora',
    role: 'Otimização e publicação',
    description: 'Aprimora títulos de SEO e publica novas versões da vitrine com segurança quando encontra melhorias.',
    interval: 720,
  },
  {
    id: 'analyst',
    name: 'Analista',
    role: 'Supervisão e acompanhamento executivo',
    description: 'Supervisiona prazos (SLA) dos agentes e cruza tráfego, finanças e marketing em prioridades acionáveis.',
    interval: 1440,
  },
  {
    id: 'producthunter',
    name: 'Product Hunter',
    role: 'Pesquisa de Mercado',
    description: 'Pesquisa produtos recomendados, baixa fotos reais em WebP para a biblioteca e submete ao Conselho Unânime.',
    interval: 360,
  },
  {
    id: 'priceintel',
    name: 'Price Intelligence',
    role: 'Comparador de Preços',
    description: 'Analisa preços e oportunidades comerciais.',
    interval: 180,
  },
  {
    id: 'siteeditor',
    name: 'Editora do Site',
    role: 'Edição do site e ofertas',
    description: 'Coordena o Conselho Unânime de Fotos e publica as imagens aprovadas na vitrine em tempo real.',
    interval: 60,
  },
  {
    id: 'partnerhunter',
    name: 'Caçador de Parcerias',
    role: 'Parcerias e afiliados',
    description: 'Procura programas de afiliados e parceiros que aceitem o modelo de operação da MECCARTPLACE.',
    interval: 720,
  },
];

export const VALID_INTERVALS = [1, 5, 15, 30, 60, 180, 360, 720, 1440];
const VOTERS = ['researcher', 'producthunter', 'priceintel', 'analyst', 'publisher'];
const COUNCIL_VOTERS = ['researcher', 'producthunter', 'priceintel', 'analyst', 'publisher'];
const CONSENSUS_REQUIRED = 3;
const UNANIMOUS_REQUIRED = COUNCIL_VOTERS.length;

const AGENT_CHAIN = {
  researcher: { to: 'producthunter', text: 'Caio, preciso que você baixe as fotos reais e traga novos produtos para fechar minha curadoria.' },
  producthunter: { to: 'siteeditor', text: 'Sofia, subi as novas fotos/produtos — preciso que você convoque o Conselho e publique na vitrine.' },
  priceintel: { to: 'siteeditor', text: 'Sofia, conferi os links e preços — atualize os destaques/ofertas na vitrine para eu fechar o monitoramento.' },
  siteeditor: { to: 'copywriter', text: 'Maya, a vitrine foi atualizada — distribua as novas fotos e ofertas nas campanhas e no Instagram.' },
  copywriter: { to: 'publisher', text: 'Helena, criei as campanhas — alinhe o SEO da vitrine com esses produtos para aumentar os cliques.' },
  publisher: { to: 'analyst', text: 'Rafaela, publiquei a otimização de SEO — acompanhe os cliques e valide o resultado no relatório.' },
  partnerhunter: { to: 'researcher', text: 'Lívia, mapeei novas redes de afiliados — selecione os melhores produtos desses parceiros para o catálogo.' },
  analyst: { to: 'council', text: 'Conselho, revisei os indicadores e prazos — cada especialista deve concluir sua pendência na fila agora.' },
};

async function emitFollowUpDemand(db, fromId, result) {
  const link = AGENT_CHAIN[fromId];
  if (!link || result?.status === 'blocked' || result?.status === 'error') return '';
  const recent = await db
    .prepare("SELECT created_at FROM ai_messages WHERE from_agent = ? AND topic = 'Cobrança de Fluxo' ORDER BY created_at DESC LIMIT 1")
    .bind(fromId)
    .first();
  if (recent && Date.now() - recent.created_at < 5 * 60000) return '';
  const msg = `${link.text} (Ref.: ${String(result.title || '').slice(0, 70)})`;
  await postMessage(db, fromId, link.to, 'Cobrança de Fluxo', msg);
  return link.to;
}

export async function ensureTeam(db) {
  if (!db) throw Error('Banco indisponível');
  await db.batch([
    db.prepare(
      "CREATE TABLE IF NOT EXISTS ai_agents (id TEXT PRIMARY KEY, name TEXT NOT NULL, role TEXT NOT NULL, description TEXT NOT NULL, enabled INTEGER NOT NULL DEFAULT 1, interval_minutes INTEGER NOT NULL DEFAULT 360, last_run INTEGER NOT NULL DEFAULT 0, status TEXT NOT NULL DEFAULT 'idle', last_summary TEXT NOT NULL DEFAULT '')"
    ),
    db.prepare(
      'CREATE TABLE IF NOT EXISTS ai_logs (id TEXT PRIMARY KEY, agent_id TEXT NOT NULL, created_at INTEGER NOT NULL, status TEXT NOT NULL, title TEXT NOT NULL, detail TEXT NOT NULL, duration_ms INTEGER NOT NULL DEFAULT 0)'
    ),
    db.prepare(
      "CREATE TABLE IF NOT EXISTS ai_proposals (id TEXT PRIMARY KEY, created_at INTEGER NOT NULL, author_id TEXT NOT NULL, kind TEXT NOT NULL, title TEXT NOT NULL, payload_json TEXT NOT NULL, votes_json TEXT NOT NULL DEFAULT '{}', status TEXT NOT NULL DEFAULT 'voting', detail TEXT NOT NULL DEFAULT '')"
    ),
    db.prepare(
      "CREATE TABLE IF NOT EXISTS ai_messages (id TEXT PRIMARY KEY, created_at INTEGER NOT NULL, from_agent TEXT NOT NULL, to_agent TEXT NOT NULL, topic TEXT NOT NULL, message TEXT NOT NULL, proposal_id TEXT NOT NULL DEFAULT '')"
    ),
    db.prepare(
      "CREATE TABLE IF NOT EXISTS ai_creatives (id TEXT PRIMARY KEY, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, requester_id TEXT NOT NULL, product_id TEXT NOT NULL, campaign_id TEXT NOT NULL DEFAULT '', format TEXT NOT NULL, title TEXT NOT NULL, price_label TEXT NOT NULL DEFAULT '', price_verified_at INTEGER NOT NULL DEFAULT 0, story_headline TEXT NOT NULL DEFAULT '', story_cta TEXT NOT NULL DEFAULT '', reel_script_json TEXT NOT NULL DEFAULT '{}', caption TEXT NOT NULL DEFAULT '', image_url TEXT NOT NULL DEFAULT '', hypothesis TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT 'pending_review')"
    ),
    db.prepare(
      "CREATE TABLE IF NOT EXISTS ai_creative_benchmarks (id TEXT PRIMARY KEY, created_at INTEGER NOT NULL, source TEXT NOT NULL, title TEXT NOT NULL, url TEXT NOT NULL DEFAULT '', duration_seconds INTEGER NOT NULL DEFAULT 15, trigger_type TEXT NOT NULL DEFAULT 'curiosidade', winning_hook TEXT NOT NULL DEFAULT '', notes TEXT NOT NULL DEFAULT '', score INTEGER NOT NULL DEFAULT 10)"
    ),
    db.prepare(
      "CREATE TABLE IF NOT EXISTS ai_publish_queue (id TEXT PRIMARY KEY, created_at INTEGER NOT NULL, scheduled_at INTEGER NOT NULL, creative_id TEXT NOT NULL DEFAULT '', title TEXT NOT NULL DEFAULT '', target TEXT NOT NULL, payload_json TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'scheduled', result_note TEXT NOT NULL DEFAULT '')"
    ),
    db.prepare(
      "CREATE TABLE IF NOT EXISTS seo_guides (id TEXT PRIMARY KEY, slug TEXT UNIQUE NOT NULL, title TEXT NOT NULL, summary TEXT NOT NULL, body_html TEXT NOT NULL, product_ids_json TEXT NOT NULL DEFAULT '[]', faq_json TEXT NOT NULL DEFAULT '[]', updated_at INTEGER NOT NULL)"
    ),
    db.prepare(
      "CREATE TABLE IF NOT EXISTS price_alerts (id TEXT PRIMARY KEY, created_at INTEGER NOT NULL, product_id TEXT NOT NULL, product_name TEXT NOT NULL, contact TEXT NOT NULL, target_price TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT 'active')"
    ),
    ...AGENT_DEFS.map((a) =>
      db
        .prepare('INSERT OR IGNORE INTO ai_agents(id, name, role, description, enabled, interval_minutes) VALUES(?,?,?,?,1,?)')
        .bind(a.id, a.name, a.role, a.description, a.interval)
    ),
  ]);
  try {
    await db.prepare('ALTER TABLE ai_logs ADD COLUMN duration_ms INTEGER NOT NULL DEFAULT 0').run();
  } catch {}
}

export async function teamStatus(db) {
  await ensureTeam(db);
  const [agents, logs, proposals, messages, creatives, benchmarks, publishQueue, seoGuides, alertsRow, epc] = await Promise.all([
    db.prepare('SELECT * FROM ai_agents ORDER BY rowid').all(),
    db.prepare('SELECT id, agent_id, created_at, status, title, detail, duration_ms FROM ai_logs ORDER BY created_at DESC LIMIT 60').all(),
    db.prepare('SELECT * FROM ai_proposals ORDER BY created_at DESC LIMIT 12').all(),
    db.prepare('SELECT * FROM ai_messages ORDER BY created_at DESC LIMIT 24').all(),
    db.prepare('SELECT * FROM ai_creatives ORDER BY updated_at DESC LIMIT 20').all(),
    db.prepare('SELECT * FROM ai_creative_benchmarks ORDER BY score DESC, created_at DESC LIMIT 20').all().catch(() => ({ results: [] })),
    db.prepare('SELECT id, created_at, scheduled_at, creative_id, title, target, status, result_note FROM ai_publish_queue ORDER BY scheduled_at ASC LIMIT 20').all().catch(() => ({ results: [] })),
    db.prepare('SELECT id, slug, title, summary, updated_at FROM seo_guides ORDER BY updated_at DESC LIMIT 12').all().catch(() => ({ results: [] })),
    db.prepare("SELECT COUNT(*) AS total FROM price_alerts WHERE status = 'active'").first().catch(() => ({ total: 0 })),
    loadEpcMetrics(db).catch(() => ({ totalClicks: 0, totalIncomeCents: 0, overallEpcCents: 0, channels: [] })),
  ]);
  return {
    agents: agents.results,
    logs: logs.results,
    proposals: proposals.results.map((p) => ({
      ...p,
      payload: JSON.parse(p.payload_json || '{}'),
      votes: JSON.parse(p.votes_json || '{}'),
    })),
    messages: messages.results,
    creatives: creatives.results.map((c) => ({
      ...c,
      reelScript: JSON.parse(c.reel_script_json || '{}'),
    })),
    benchmarks: benchmarks.results || [],
    publishQueue: publishQueue.results || [],
    seoGuides: seoGuides.results || [],
    priceAlertsCount: Number(alertsRow?.total || 0),
    epc,
  };
}

export async function setAgent(db, id, enabled, interval) {
  if (!AGENT_DEFS.some((a) => a.id === id) || typeof enabled !== 'boolean' || !VALID_INTERVALS.includes(interval)) {
    return false;
  }
  await ensureTeam(db);
  await db.prepare('UPDATE ai_agents SET enabled = ?, interval_minutes = ? WHERE id = ?').bind(Number(enabled), interval, id).run();
  return true;
}

const GEMINI_MODELS = ['gemini-3.5-flash-lite', 'gemini-3.5-flash', 'gemini-3.8-flash'];

async function askGemini(apiKey, systemInstruction, userPrompt) {
  let lastError = 'Falha ao consultar Gemini';
  for (const model of GEMINI_MODELS) {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey,
      },
      signal: AbortSignal.timeout(25000),
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemInstruction }] },
        contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
        generationConfig: {
          responseMimeType: 'application/json',
          temperature: 0.4,
        },
      }),
    });
    if (response.ok) {
      const data = await response.json();
      const raw = data?.candidates?.[0]?.content?.parts?.[0]?.text;
      if (!raw) throw Error('Resposta vazia da IA');
      return JSON.parse(raw);
    }
    const errBody = await response.json().catch(() => ({}));
    lastError = `Gemini ${model} HTTP ${response.status}${errBody?.error?.message ? ': ' + errBody.error.message : ''}`;
    if (response.status === 429) {
      await new Promise((r) => setTimeout(r, 700));
      continue;
    }
    if (![404, 503].includes(response.status)) break;
  }
  throw Error(lastError);
}

async function listLibraryMedia(db) {
  try {
    await ensureMedia(db);
    const rows = await db.prepare('SELECT id, name FROM media_library ORDER BY created DESC LIMIT 20').all();
    return rows.results.map((r) => ({ path: `/media/${r.id}.webp`, name: r.name }));
  } catch {
    return [];
  }
}

async function postMessage(db, fromAgent, toAgent, topic, message, proposalId = '') {
  const id = 'msg-' + crypto.randomUUID().replaceAll('-', '').slice(0, 16);
  await db.batch([
    db.prepare('INSERT INTO ai_messages(id, created_at, from_agent, to_agent, topic, message, proposal_id) VALUES(?,?,?,?,?,?,?)')
      .bind(id, Date.now(), fromAgent, toAgent, String(topic).slice(0, 80), String(message).slice(0, 420), proposalId),
    db.prepare('DELETE FROM ai_messages WHERE id NOT IN (SELECT id FROM ai_messages ORDER BY created_at DESC LIMIT 50)'),
  ]);
}

async function downloadAndStoreMedia(db, rawUrl, name) {
  let targetUrl = String(rawUrl || '').trim();
  if (!/^https:\/\/[^\s]+$/i.test(targetUrl)) return null;
  try {
    const u = new URL(targetUrl);
    if (u.hostname === 'images.unsplash.com') {
      u.searchParams.set('fm', 'webp');
      u.searchParams.set('w', '900');
      u.searchParams.set('q', '80');
      targetUrl = u.toString();
    } else if (/^http2\.mlstatic\.com(\.br)?$/i.test(u.hostname) && /\.(jpg|jpeg|png)$/i.test(u.pathname)) {
      targetUrl = targetUrl.replace(/\.(jpg|jpeg|png)$/i, '.webp');
    }
    const res = await fetch(targetUrl, {
      headers: { Accept: 'image/webp,image/*;q=0.8' },
      signal: AbortSignal.timeout(12000),
    });
    if (!res.ok) return null;
    const buffer = await res.arrayBuffer();
    const bytes = new Uint8Array(buffer);
    if (bytes.length < 20 || bytes.length > MAX_BYTES || !isWebp(bytes)) {
      if (/^https:\/\/(images\.unsplash\.com|http2\.mlstatic\.com|http2\.mlstatic\.com\.br)\/[^\s]+$/.test(rawUrl)) {
        return { path: rawUrl, stored: false };
      }
      return null;
    }
    const id = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', buffer)), (b) => b.toString(16).padStart(2, '0')).join('');
    await ensureMedia(db);
    await db
      .prepare('INSERT OR IGNORE INTO media_library(id,name,size,created,bytes) SELECT ?,?,?,?,? WHERE (SELECT COUNT(*) FROM media_library) < ?')
      .bind(id, String(name || 'Produto').slice(0, 120), bytes.length, Date.now(), buffer, MEDIA_LIMIT)
      .run();
    return { path: `/media/${id}.webp`, stored: true };
  } catch {
    return null;
  }
}

async function fetchProductOgImage(productUrl) {
  if (!/^https:\/\/[^\s]+$/i.test(String(productUrl || ''))) return '';
  try {
    const res = await fetch(productUrl, {
      redirect: 'follow',
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; MECCARTPLACE/1.0)' },
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return '';
    const html = await res.text();
    const m = html.match(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i)
      || html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image["']/i);
    return m?.[1]?.trim() || '';
  } catch {
    return '';
  }
}

async function inspectProductOffer(productUrl) {
  if (!/^https:\/\/[^\s]+$/i.test(String(productUrl || ''))) return { ok: false };
  try {
    const res = await fetch(productUrl, {
      redirect: 'follow',
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; MECCARTPLACE/1.0)' },
      signal: AbortSignal.timeout(4500),
    });
    if (!res.ok) return { ok: false, status: res.status };
    const html = await res.text();
    const priceMatch = html.match(/property=["']product:price:amount["'][^>]+content=["']([^"']+)["']/i)
      || html.match(/"price":\s*"?([0-9]+(?:\.[0-9]+)?)"?/i);
    const outOfStock = /esgotado|sem estoque|an[úu]ncio pausado|out of stock/i.test(html);
    return {
      ok: true,
      price: priceMatch?.[1] || '',
      available: !outOfStock,
    };
  } catch {
    return { ok: false };
  }
}

async function distributePhoto(env, product, imageUrl, revision) {
  const db = env.TRAFFIC_DB;
  if (!product) return;
  await ensureMarketing(db);
  const campId = 'c-' + crypto.randomUUID().replaceAll('-', '').slice(0, 24);
  const day = today();
  const now = Date.now();
  const caption = `Novidade na vitrine! ${product.name} com foto atualizada. Confira a oferta no link de afiliado.`;
  await db
    .prepare("INSERT INTO marketing_campaigns(id, name, channel, medium, status, date, caption, target, created, updated) VALUES(?, ?, 'instagram', 'social', 'planned', ?, ?, ?, ?, ?)")
    .bind(campId, `Oferta · ${product.name}`.slice(0, 80), day, caption.slice(0, 500), product.id, now, now)
    .run();

  let socialNote = 'Campanha salva em Marketing; conecte o Instagram OAuth em /admin/conexoes para publicar direto no feed.';
  try {
    const ig = await db.prepare("SELECT status, access_token FROM social_connections WHERE id = 'instagram'").first();
    if (ig?.status === 'connected' && ig.access_token) {
      const baseUrl = env.SITE_URL || 'https://meccartplace.pages.dev';
      const fullImage = imageUrl.startsWith('/') ? `${baseUrl}${imageUrl}` : imageUrl;
      const pagesRes = await fetch(`https://graph.facebook.com/v21.0/me/accounts?fields=id,name,access_token,instagram_business_account&access_token=${encodeURIComponent(ig.access_token)}`, { signal: AbortSignal.timeout(8000) });
      const pages = await pagesRes.json().catch(() => ({}));
      const page = pages?.data?.find((x) => x.instagram_business_account?.id) || pages?.data?.[0];
      const igId = page?.instagram_business_account?.id;
      const posted = [];
      if (igId) {
        const mediaRes = await fetch(`https://graph.facebook.com/v21.0/${igId}/media`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ image_url: fullImage, caption, access_token: ig.access_token }),
          signal: AbortSignal.timeout(10000),
        });
        const mediaJson = await mediaRes.json().catch(() => ({}));
        if (mediaJson.id) {
          const pubRes = await fetch(`https://graph.facebook.com/v21.0/${igId}/media_publish`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ creation_id: mediaJson.id, access_token: ig.access_token }),
            signal: AbortSignal.timeout(10000),
          });
          if (pubRes.ok) posted.push('Instagram');
        }
      }
      if (page?.id && page?.access_token) {
        const fbRes = await fetch(`https://graph.facebook.com/v21.0/${page.id}/photos`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ url: fullImage, caption, access_token: page.access_token }),
          signal: AbortSignal.timeout(10000),
        });
        if (fbRes.ok) posted.push('Página do Facebook');
      }
      if (posted.length) {
        socialNote = `Foto e legenda publicadas automaticamente em: ${posted.join(' e ')}!`;
      }
    }
  } catch {}

  await postMessage(
    db,
    'copywriter',
    'siteeditor',
    'Distribuição de Imagem',
    `Sofia, distribuí a nova foto de "${product.name}" (Versão ${revision}). ${socialNote}`
  );
}

async function replyInstagramComments(env) {
  const db = env.TRAFFIC_DB;
  const ig = await db.prepare("SELECT status, access_token FROM social_connections WHERE id = 'instagram'").first();
  if (ig?.status !== 'connected' || !ig.access_token) {
    return { replied: 0, note: 'Conecte o Instagram/Meta OAuth em /admin/conexoes para responder comentários automaticamente.' };
  }
  const pagesRes = await fetch(`https://graph.facebook.com/v21.0/me/accounts?fields=instagram_business_account&access_token=${encodeURIComponent(ig.access_token)}`, { signal: AbortSignal.timeout(8000) });
  const pages = await pagesRes.json().catch(() => ({}));
  const igId = pages?.data?.find((x) => x.instagram_business_account?.id)?.instagram_business_account?.id;
  if (!igId) return { replied: 0, note: 'Nenhuma conta Instagram Business vinculada encontrada.' };

  const mediaRes = await fetch(`https://graph.facebook.com/v21.0/${igId}/media?fields=id,caption,comments.limit(5){id,text,username,replies{id}}&limit=3&access_token=${encodeURIComponent(ig.access_token)}`, { signal: AbortSignal.timeout(10000) });
  const mediaData = await mediaRes.json().catch(() => ({}));
  let replied = 0;
  for (const post of mediaData?.data || []) {
    for (const c of post?.comments?.data || []) {
      if (c.replies?.data?.length || !c.text) continue;
      try {
        const ai = await askGemini(
          env.GEMINI_API_KEY,
          'Você é a Maya, Social Media da MECCARTPLACE. Responda ao comentário no Instagram em português do Brasil de forma simpática, curta (máx 180 chars), sem inventar preços ou prazos, convidando a conferir a oferta no link da bio/vitrine. Retorne JSON: {"reply": string}.',
          JSON.stringify({ postCaption: post.caption || '', username: c.username || '', comment: c.text })
        );
        const replyText = String(ai.reply || '').trim().slice(0, 220);
        if (!replyText) continue;
        const r = await fetch(`https://graph.facebook.com/v21.0/${c.id}/replies`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ message: replyText, access_token: ig.access_token }),
          signal: AbortSignal.timeout(8000),
        });
        if (r.ok) {
          replied++;
          await postMessage(db, 'copywriter', 'siteeditor', 'Social Care IG', `Respondi @${c.username || 'seguidor'}: "${replyText}"`);
        }
      } catch {}
      if (replied >= 3) break;
    }
    if (replied >= 3) break;
  }
  return { replied, note: replied ? `${replied} comentário(s) respondido(s) no Instagram.` : 'Nenhum comentário novo sem resposta.' };
}

async function voteOnPendingProposals(env, voterId) {
  if (!VOTERS.includes(voterId) || !env.GEMINI_API_KEY) return;
  const db = env.TRAFFIC_DB;
  const { results } = await db.prepare("SELECT * FROM ai_proposals WHERE status = 'voting' ORDER BY created_at DESC LIMIT 3").all();
  for (const row of results) {
    const votes = JSON.parse(row.votes_json || '{}');
    if (votes[voterId]) continue;
    const isPhoto = row.kind === 'update_image';
    const required = isPhoto ? UNANIMOUS_REQUIRED : CONSENSUS_REQUIRED;
    const def = AGENT_DEFS.find((a) => a.id === voterId);
    try {
      const decision = await askGemini(
        env.GEMINI_API_KEY,
        `Você é ${def.name} (${def.role}) no ${isPhoto ? 'Conselho Unânime de Fotos (5/5 votos necessários)' : 'Conselho de Catálogo'} da MECCARTPLACE. Avalie se a proposta é segura, coerente com as ofertas e melhora a conversão. Retorne JSON: {"approve": boolean, "reason": string curta max 120 chars}.`,
        JSON.stringify({ kind: row.kind, title: row.title, payload: JSON.parse(row.payload_json || '{}') })
      );
      const approve = Boolean(decision.approve);
      const reason = String(decision.reason || (approve ? 'Aprovado.' : 'Rejeitado.')).slice(0, 140);
      votes[voterId] = { approve, reason, at: Date.now() };
      const allVotes = Object.values(votes);
      const approvals = allVotes.filter((v) => v.approve).length;
      const rejections = allVotes.filter((v) => !v.approve).length;
      let status = 'voting';
      let detail = row.detail;
      if (isPhoto) {
        if (rejections >= 1) {
          status = 'rejected';
          detail = `Recusada no Conselho Unânime de Fotos (${def.name} votou contra: ${reason}).`;
        } else if (approvals >= required) {
          status = 'approved';
          detail = `Unanimidade atingida (${approvals}/${required} votos). Publicando em tempo real.`;
        } else {
          detail = `Em deliberação unânime: ${approvals}/${required} votos favoráveis.`;
        }
      } else {
        if (approvals >= required) status = 'approved';
        else if (rejections >= 2) status = 'rejected';
      }
      await db.prepare('UPDATE ai_proposals SET votes_json = ?, status = ?, detail = ? WHERE id = ?')
        .bind(JSON.stringify(votes), status, detail, row.id)
        .run();
      await postMessage(
        db,
        voterId,
        row.author_id || 'siteeditor',
        isPhoto ? 'Conselho Unânime de Fotos' : 'Votação de Catálogo',
        `${approve ? 'Aprovo' : 'Não aprovo'} "${row.title}": ${reason}`,
        row.id
      );
    } catch {}
  }
}

async function conveneCouncilAndApply(env, propId) {
  const db = env.TRAFFIC_DB;
  const row = await db.prepare('SELECT * FROM ai_proposals WHERE id = ?').bind(propId).first();
  if (row && row.status === 'voting' && env.GEMINI_API_KEY) {
    const votes = JSON.parse(row.votes_json || '{}');
    const isPhoto = row.kind === 'update_image';
    const required = isPhoto ? UNANIMOUS_REQUIRED : CONSENSUS_REQUIRED;
    const payload = JSON.parse(row.payload_json || '{}');
    const pendingVoters = COUNCIL_VOTERS.filter((v) => !votes[v]);

    const settled = await Promise.allSettled(
      pendingVoters.map(async (voterId) => {
        const def = AGENT_DEFS.find((a) => a.id === voterId);
        const decision = await askGemini(
          env.GEMINI_API_KEY,
          `Você é ${def.name} (${def.role}) no ${isPhoto ? 'Conselho Unânime de Fotos (5/5 votos necessários)' : 'Conselho de Catálogo'} da MECCARTPLACE. Avalie se a proposta é segura, coerente com as ofertas e melhora a conversão. Retorne JSON: {"approve": boolean, "reason": string curta max 120 chars}.`,
          JSON.stringify({ kind: row.kind, title: row.title, payload })
        );
        return {
          voterId,
          approve: Boolean(decision.approve),
          reason: String(decision.reason || (decision.approve ? 'Aprovado.' : 'Rejeitado.')).slice(0, 140),
        };
      })
    );

    for (const item of settled) {
      if (item.status !== 'fulfilled') continue;
      const { voterId, approve, reason } = item.value;
      votes[voterId] = { approve, reason, at: Date.now() };
      await postMessage(
        db,
        voterId,
        row.author_id || 'siteeditor',
        isPhoto ? 'Conselho Unânime de Fotos' : 'Votação de Catálogo',
        `${approve ? 'Aprovo' : 'Não aprovo'} "${row.title}": ${reason}`,
        row.id
      );
    }

    const allVotes = Object.values(votes);
    const approvals = allVotes.filter((v) => v.approve).length;
    const rejections = allVotes.filter((v) => !v.approve).length;
    let status = 'voting';
    let detail = row.detail;
    if (isPhoto) {
      if (rejections >= 1) {
        status = 'rejected';
        detail = 'Recusada no Conselho Unânime de Fotos (voto contrário registrado).';
      } else if (approvals >= required) {
        status = 'approved';
        detail = `Unanimidade atingida (${approvals}/${required} votos). Publicando em tempo real.`;
      } else {
        detail = `Em deliberação unânime: ${approvals}/${required} votos favoráveis.`;
      }
    } else {
      if (approvals >= required) status = 'approved';
      else if (rejections >= 2) status = 'rejected';
    }
    await db.prepare('UPDATE ai_proposals SET votes_json = ?, status = ?, detail = ? WHERE id = ?')
      .bind(JSON.stringify(votes), status, detail, row.id)
      .run();
  }
  const applied = await applyApprovedProposals(db, env);
  const prop = await db.prepare('SELECT status, detail FROM ai_proposals WHERE id = ?').bind(propId).first();
  return { applied, status: prop?.status || 'voting', detail: prop?.detail || '' };
}

async function applyApprovedProposals(db, env = null) {
  const { results } = await db.prepare("SELECT * FROM ai_proposals WHERE status = 'approved' ORDER BY created_at ASC LIMIT 3").all();
  let appliedCount = 0;
  for (const row of results) {
    const site = await readSite(db);
    const payload = JSON.parse(row.payload_json || '{}');
    let nextSite = null;

    if (row.kind === 'update_image' && payload.imageUrl) {
      if (payload.target === 'banner' || payload.target === 'featuredImage') {
        nextSite = { ...site, fields: { ...site.fields, [payload.target]: payload.imageUrl } };
      } else if (payload.productId) {
        nextSite = {
          ...site,
          products: site.products.map((p) => (p.id === payload.productId ? { ...p, image: payload.imageUrl } : p)),
        };
      }
    } else if (row.kind === 'create_product' && payload.product && site.products.length < 100) {
      const hexId = crypto.randomUUID().replaceAll('-', '').slice(0, 20);
      const prod = {
        id: `p-${hexId}`,
        name: String(payload.product.name || '').slice(0, 140),
        category: String(payload.product.category || '').slice(0, 50),
        description: String(payload.product.description || '').slice(0, 500),
        image: String(payload.product.image || ''),
        link: String(payload.product.link || ''),
        visible: Boolean(payload.product.visible ?? true),
      };
      nextSite = { ...site, products: [prod, ...site.products] };
    }

    if (!nextSite || !validSite(nextSite) || !(await mediaExists(db, nextSite))) {
      await db.prepare("UPDATE ai_proposals SET status = 'rejected', detail = ? WHERE id = ?")
        .bind('Proposta aprovada no consenso, mas bloqueada na validação final de mídia/link.', row.id)
        .run();
      continue;
    }

    await ensureAudit(db);
    const { fields, products } = cleanSite(nextSite);
    const res = await db
      .prepare('INSERT OR IGNORE INTO site_versions (revision, content) SELECT ?, ? WHERE COALESCE((SELECT MAX(revision) FROM site_versions), 0) = ?')
      .bind(site.revision + 1, JSON.stringify({ fields, products }), site.revision)
      .run();
    if (res.meta.changes) {
      appliedCount++;
      await db.prepare("UPDATE ai_proposals SET status = 'applied', detail = ? WHERE id = ?")
        .bind(`Publicada na Versão ${site.revision + 1} após consenso do time.`, row.id)
        .run();
      if (env && row.kind === 'update_image' && payload.productId) {
        const updatedProd = nextSite.products.find((p) => p.id === payload.productId);
        await distributePhoto(env, updatedProd, payload.imageUrl, site.revision + 1);
      }
    }
  }
  return appliedCount;
}

async function superviseAgents(env, { recover = false } = {}) {
  const db = env.TRAFFIC_DB;
  await ensureTeam(db);
  const { results } = await db.prepare('SELECT * FROM ai_agents ORDER BY rowid').all();
  const now = Date.now();
  const delayed = [];
  const errored = [];
  const paused = [];
  const onTime = [];

  for (const ag of results) {
    if (ag.id === 'analyst') continue;
    if (!ag.enabled) {
      paused.push(ag.name);
      continue;
    }
    if (ag.status === 'error' || ag.status === 'blocked') {
      errored.push(ag.name);
      continue;
    }
    const limitMs = Math.max(1, Number(ag.interval_minutes || 60)) * 60000 * 1.5;
    if (!ag.last_run || now - ag.last_run > limitMs) {
      delayed.push(ag);
    } else {
      onTime.push(ag.name);
    }
  }

  let recovered = 0;
  if (recover && delayed.length) {
    for (const ag of delayed.slice(0, 2)) {
      await runAgent(env, ag.id, 'scheduled');
      recovered++;
    }
  }

  const parts = [];
  parts.push(`${onTime.length} em dia`);
  if (delayed.length) parts.push(`${delayed.length} atrasado(s): ${delayed.map((d) => d.name).join(', ')}`);
  if (errored.length) parts.push(`${errored.length} com erro/bloqueio: ${errored.join(', ')}`);
  if (paused.length) parts.push(`${paused.length} pausado(s): ${paused.join(', ')}`);
  if (recovered) parts.push(`${recovered} reativado(s) automaticamente`);

  const summary = parts.join(' · ');
  const hasIssue = delayed.length > 0 || errored.length > 0;
  await postMessage(
    db,
    'analyst',
    'council',
    'Supervisão de Prazos (SLA)',
    hasIssue ? `Atenção Conselho — ${summary}.` : `Todos os agentes ativos estão cumprindo o prazo: ${summary}.`
  );
  return {
    status: hasIssue ? 'warning' : 'ok',
    title: hasIssue ? 'Supervisão detectou atrasos/alertas' : 'Todos os agentes em dia no prazo',
    detail: summary,
  };
}

async function executeAgent(env, id) {
  const db = env.TRAFFIC_DB;
  if (!env.GEMINI_API_KEY) {
    return {
      status: 'blocked',
      title: 'Chave GEMINI_API_KEY ausente',
      detail: 'Adicione o segredo GEMINI_API_KEY no Pages e no Worker da Cloudflare para ativar a execução automática.',
    };
  }

  const snapshot = await collect(env);
  const site = await readSite(db);

  await voteOnPendingProposals(env, id);

  if (id === 'researcher') {
    const out = await askGemini(
      env.GEMINI_API_KEY,
      'Você é a IA Pesquisadora de curadoria da MECCARTPLACE (vitrine de afiliados Mercado Livre em português do Brasil). Retorne JSON: {"title": string curta, "summary": string de 2-3 frases com recomendações concretas de novos produtos ou categorias}.',
      JSON.stringify({
        categories: [...new Set(site.products.map((p) => p.category))],
        products: site.products.map((p) => ({ name: p.name, category: p.category, visible: p.visible })),
        traffic: snapshot.traffic,
      })
    );
    const summary = String(out.summary || '').slice(0, 800);
    await postMessage(
      db,
      'researcher',
      'producthunter',
      'Curadoria & Pedido de Fotos',
      `Caio, confira minha recomendação de catálogo e priorize fotos reais para: ${summary.slice(0, 260)}`
    );
    return {
      status: 'ok',
      title: String(out.title || 'Pesquisa de catálogo concluída').slice(0, 120),
      detail: summary,
    };
  }

  if (id === 'copywriter') {
    await ensureMarketing(db);
    const visible = site.products.filter((p) => p.visible);
    if (!visible.length) {
      return { status: 'warning', title: 'Sem produtos visíveis', detail: 'Nenhum produto visível na vitrine para gerar campanha.' };
    }
    const existing = await db.prepare('SELECT target, date FROM marketing_campaigns ORDER BY created DESC LIMIT 10').all();
    const day = today();
    const target = visible.find((p) => !existing.results.some((c) => c.target === p.id && c.date === day)) || visible[0];
    const out = await askGemini(
      env.GEMINI_API_KEY,
      'Você é a IA Redatora de Marketing da MECCARTPLACE. Gere uma legenda curta e persuasiva em português do Brasil para Instagram divulgando o produto, incluindo obrigatoriamente a menção de link de afiliado. Retorne JSON: {"campaignName": string max 60 chars, "caption": string max 400 chars}.',
      JSON.stringify({ product: { name: target.name, category: target.category, description: target.description } })
    );
    const campId = 'c-' + crypto.randomUUID().replaceAll('-', '').slice(0, 24);
    const now = Date.now();
    await db
      .prepare(
        "INSERT INTO marketing_campaigns(id, name, channel, medium, status, date, caption, target, created, updated) VALUES(?, ?, 'instagram', 'social', 'planned', ?, ?, ?, ?, ?)"
      )
      .bind(campId, String(out.campaignName || target.name).slice(0, 80), day, String(out.caption || '').slice(0, 500), target.id, now, now)
      .run();
    let igNote = '';
    try {
      const socialCare = await replyInstagramComments(env);
      if (socialCare.replied) igNote = ` ${socialCare.note}`;
    } catch {}
    let creativeNote = '';
    try {
      const cr = await createCreativeDemand(env, { requesterId: 'copywriter', productId: target.id });
      creativeNote = ` Criativo visual "${cr.title}" (${cr.durationSeconds}s · ${cr.triggerLabel}) pronto para revisão.`;
    } catch {}
    return {
      status: 'ok',
      title: 'Campanha & Criativo Visual criados',
      detail: `Rascunho planejado para "${target.name}" salvo em Marketing (${String(out.campaignName || '').slice(0, 60)}).${creativeNote}${igNote}`,
    };
  }

  if (id === 'publisher') {
    if (!validSite(site) || !(await mediaExists(db, site))) {
      return { status: 'warning', title: 'Publicação adiada', detail: 'O catálogo atual possui campos ou mídias inválidas.' };
    }
    const out = await askGemini(
      env.GEMINI_API_KEY,
      'Você é a IA Publicadora da MECCARTPLACE. Avalie seoTitle (max 90 chars) e seoDescription (max 280 chars) do site. Só sugira alteração se houver melhoria clara de clareza e conversão mantendo o tom da marca. Retorne JSON: {"shouldPublish": boolean, "seoTitle": string, "seoDescription": string, "reason": string}.',
      JSON.stringify({
        seoTitle: site.fields.seoTitle,
        seoDescription: site.fields.seoDescription,
        products: site.products.filter((p) => p.visible).map((p) => p.name),
      })
    );
    if (!out.shouldPublish) {
      return { status: 'ok', title: 'Vitrine já otimizada', detail: String(out.reason || 'Nenhuma alteração necessária nesta revisão.').slice(0, 500) };
    }
    const nextSite = {
      ...site,
      fields: {
        ...site.fields,
        seoTitle: String(out.seoTitle || site.fields.seoTitle).trim().slice(0, 95),
        seoDescription: String(out.seoDescription || site.fields.seoDescription).trim().slice(0, 300),
      },
    };
    if (!validSite(nextSite)) {
      return { status: 'warning', title: 'Sugestão descartada na validação', detail: 'A sugestão não passou na validação de segurança.' };
    }
    await ensureAudit(db);
    const { fields, products } = cleanSite(nextSite);
    const res = await db
      .prepare('INSERT OR IGNORE INTO site_versions (revision, content) SELECT ?, ? WHERE COALESCE((SELECT MAX(revision) FROM site_versions), 0) = ?')
      .bind(site.revision + 1, JSON.stringify({ fields, products }), site.revision)
      .run();
    if (!res.meta.changes) {
      return { status: 'warning', title: 'Conflito de revisão', detail: 'Outra versão foi publicada ao mesmo tempo.' };
    }
    return {
      status: 'ok',
      title: `Versão ${site.revision + 1} publicada automaticamente`,
      detail: String(out.reason || 'SEO atualizado e publicado na vitrine.').slice(0, 500),
    };
  }

  if (id === 'analyst') {
    const sla = await superviseAgents(env, { recover: false });
    const out = await askGemini(
      env.GEMINI_API_KEY,
      'Você é a IA Analista Executiva da MECCARTPLACE. Analise os indicadores do negócio e gere um resumo direto em português do Brasil com os principais achados e a próxima prioridade prática. Retorne JSON: {"title": string curta, "briefing": string max 600 chars}.',
      JSON.stringify({
        catalog: snapshot.catalog,
        traffic: snapshot.traffic,
        finance: snapshot.finance,
        marketing: snapshot.marketing,
        alerts: snapshot.alerts,
        supervision: sla.detail,
      })
    );
    const briefing = String(out.briefing || '').slice(0, 800);
    await postMessage(
      db,
      'analyst',
      'owner',
      'Resumo Diário',
      `MECCARTPLACE (${today()}): ${snapshot.traffic?.views || 0} views, ${snapshot.traffic?.clicks || 0} cliques, ${snapshot.catalog?.visible || 0} produtos visíveis. ${briefing.slice(0, 220)}`
    );
    return {
      status: 'ok',
      title: String(out.title || 'Relatório do time atualizado').slice(0, 120),
      detail: briefing,
    };
  }

  if (id === 'producthunter') {
    const mediaList = await listLibraryMedia(db);
    const [recentRecs, recentProps] = await Promise.all([
      db.prepare("SELECT from_agent, message FROM ai_messages WHERE to_agent = 'producthunter' ORDER BY created_at DESC LIMIT 3").all(),
      db.prepare("SELECT payload_json, created_at FROM ai_proposals WHERE kind = 'update_image' ORDER BY created_at DESC LIMIT 12").all(),
    ]);
    const pendingCount = (await db.prepare("SELECT COUNT(*) AS total FROM ai_proposals WHERE status = 'voting'").first())?.total || 0;

    const recentProdIds = new Set();
    const recentImageUrls = new Set();
    const cutoff = Date.now() - 30 * 60000;
    for (const rp of recentProps.results) {
      try {
        const pl = JSON.parse(rp.payload_json || '{}');
        if (pl.imageUrl) recentImageUrls.add(pl.imageUrl);
        if (pl.productId && rp.created_at > cutoff) recentProdIds.add(pl.productId);
      } catch {}
    }

    const visibleProds = site.products.filter((p) => p.visible);
    const unlocal = visibleProds.filter((p) => !String(p.image).startsWith('/media/'));
    const pool = unlocal.length ? unlocal : visibleProds;
    const freshPool = pool.filter((p) => !recentProdIds.has(p.id));
    const pickFrom = freshPool.length ? freshPool : pool;
    const candidateProd = pickFrom.length
      ? pickFrom[Math.floor(Date.now() / 60000) % pickFrom.length]
      : null;

    const ogImage = candidateProd ? await fetchProductOgImage(candidateProd.link) : '';

    let chosenUrl = '';
    let chosenProdId = candidateProd?.id || '';
    let title = '';
    let note = '';

    if (ogImage && candidateProd && !recentImageUrls.has(ogImage)) {
      const saved = await downloadAndStoreMedia(db, ogImage, candidateProd.name);
      if (saved?.path && saved.path !== candidateProd.image && !recentImageUrls.has(saved.path)) {
        chosenUrl = saved.path;
        title = `Foto real baixada para ${candidateProd.name}`.slice(0, 120);
        note = `Baixei a foto oficial do produto "${candidateProd.name}" para a biblioteca (${saved.path}) e enviei ao Conselho Unânime.`;
      }
    }

    if (!chosenUrl) {
      const out = await askGemini(
        env.GEMINI_API_KEY,
        'Você é o Caio (Product Hunter) da MECCARTPLACE. Leia as recomendações recentes dos colegas e os produtos do catálogo. NÃO repita imagens que já estão em avoidImages ou produtos já tentados recentemente em avoidProductIds. Escolha um produto diferente que precise de foto nova e informe um path da mediaList (não usado ainda) ou uma URL pública válida do Unsplash (https://images.unsplash.com/photo-...) diferente das anteriores. Retorne JSON: {"proposePhoto": boolean, "productId": string, "imageUrl": string, "title": string curta, "note": string clara max 300 chars}.',
        JSON.stringify({
          colleagueMessages: recentRecs.results,
          avoidProductIds: [...recentProdIds],
          avoidImages: [...recentImageUrls],
          mediaList,
          products: visibleProds.map((p) => ({ id: p.id, name: p.name, category: p.category, image: p.image })),
        })
      );
      note = String(out.note || `Analisei ${visibleProds.length} produtos em rodízio e alinhei oportunidades com a Sofia.`).slice(0, 500);
      if (out.proposePhoto && out.productId && out.imageUrl && !recentImageUrls.has(out.imageUrl)) {
        chosenProdId = out.productId;
        const targetProd = site.products.find((p) => p.id === chosenProdId);
        title = String(out.title || `Nova foto para ${targetProd?.name || 'produto'}`).slice(0, 120);
        if (mediaList.some((m) => m.path === out.imageUrl) && out.imageUrl !== targetProd?.image) {
          chosenUrl = out.imageUrl;
        } else if (/^https:\/\/(images\.unsplash\.com|http2\.mlstatic\.com|http2\.mlstatic\.com\.br)\//i.test(out.imageUrl)) {
          const saved = await downloadAndStoreMedia(db, out.imageUrl, targetProd?.name || 'Produto');
          if (saved?.path && saved.path !== targetProd?.image && !recentImageUrls.has(saved.path)) {
            chosenUrl = saved.path;
          }
        }
      }
    }

    if (pendingCount === 0 && chosenUrl && chosenProdId && !recentImageUrls.has(chosenUrl)) {
      const propId = 'prop-' + crypto.randomUUID().replaceAll('-', '').slice(0, 16);
      await db.prepare(
        "INSERT INTO ai_proposals(id, created_at, author_id, kind, title, payload_json, votes_json, status, detail) VALUES(?, ?, 'producthunter', 'update_image', ?, ?, '{}', 'voting', 'Enviada ao Conselho Unânime de Fotos (5/5 votos).')"
      ).bind(propId, Date.now(), title, JSON.stringify({ target: '', productId: chosenProdId, imageUrl: chosenUrl })).run();
      await postMessage(
        db,
        'producthunter',
        'siteeditor',
        'Foto baixada para vitrine',
        `Sofia, baixei e salvei a foto na biblioteca (${chosenUrl}) para "${title}". Submeti ao Conselho Unânime para publicar e distribuir.`,
        propId
      );
      const council = await conveneCouncilAndApply(env, propId);
      return {
        status: 'ok',
        title: council.applied ? 'Foto baixada, aprovada por unanimidade e distribuída!' : 'Foto baixada e enviada ao Conselho Unânime',
        detail: `${title} — ${council.detail}`,
      };
    }

    await postMessage(db, 'producthunter', 'siteeditor', 'Pesquisa de Produtos e Fotos', note);
    return {
      status: 'ok',
      title: 'Pesquisa de produtos e fotos concluída',
      detail: note,
    };
  }

  if (id === 'priceintel') {
    const visible = site.products.filter((p) => p.visible).slice(0, 4);
    const checks = [];
    let unavailable = 0;
    const inspected = await Promise.all(visible.map(async (prod) => ({ prod, info: await inspectProductOffer(prod.link) })));
    for (const { prod, info } of inspected) {
      if (info.ok) {
        if (!info.available) {
          unavailable++;
          await db.prepare("UPDATE marketing_campaigns SET status = 'paused', updated = ? WHERE target = ? AND status = 'active'").bind(Date.now(), prod.id).run().catch(() => {});
        } else if (info.price) {
          const liveNum = Number(String(info.price).replace(/[^0-9.,]/g, '').replace('.', '').replace(',', '.'));
          const siteNum = Number(String(prod.price || '').replace(/[^0-9.,]/g, '').replace('.', '').replace(',', '.'));
          if (liveNum > 0 && siteNum > 0 && liveNum <= siteNum * 0.9) {
            await createCreativeDemand(env, {
              requesterId: 'priceintel',
              productId: prod.id,
              priceLabel: `R$ ${info.price}`,
              priceVerifiedAt: Date.now(),
              triggerType: 'urgencia',
              durationSeconds: 15,
              hypothesis: `Queda de preço detectada automaticamente (${prod.price} → R$ ${info.price})`,
            }).catch(() => {});
            const alertCnt = (await db.prepare("SELECT COUNT(*) AS total FROM price_alerts WHERE product_id = ? AND status = 'active'").bind(prod.id).first().catch(() => ({ total: 0 })))?.total || 0;
            if (alertCnt > 0) {
              await postMessage(db, 'priceintel', 'owner', 'Alerta de Preço (Leads)', `${prod.name} caiu para R$ ${info.price} e há ${alertCnt} visitante(s) inscritos para receber o alerta!`).catch(() => {});
            }
          }
        }
        checks.push(`${prod.name}: ${info.available ? (info.price ? 'R$ ' + info.price : 'disponível') : 'indisponível (campanha pausada)'}`);
      }
    }
    const detail = checks.length
      ? `Links verificados (${checks.length}): ${checks.join(' · ')}.`
      : `${snapshot?.traffic?.views || 0} visualizações e ${snapshot?.traffic?.clicks || 0} cliques analisados.`;
    if (checks.length) {
      await postMessage(
        db,
        'priceintel',
        'siteeditor',
        'Monitoramento de Preços e Estoque',
        unavailable ? `Atenção Sofia: ${unavailable} oferta(s) parecem indisponíveis. ${detail}` : `Preços e estoque conferidos no Mercado Livre: ${detail}`
      );
    }
    return {
      status: unavailable ? 'warning' : 'ok',
      title: unavailable ? `${unavailable} oferta(s) com alerta de estoque` : 'Monitoramento de preços e estoque concluído',
      detail: detail.slice(0, 800),
    };
  }

  if (id === 'siteeditor') {
    if (!validSite(site) || !(await mediaExists(db, site))) {
      return { status: 'warning', title: 'Edição adiada', detail: 'O catálogo atual possui campos ou mídias inválidas.' };
    }

    const applied = await applyApprovedProposals(db, env);
    let offersSummary = {};
    try {
      const st = await db.prepare('SELECT status, offers, updated_at FROM automation_state WHERE id = 1').first();
      if (st?.offers) offersSummary = JSON.parse(st.offers);
    } catch {}
    const mediaList = await listLibraryMedia(db);
    const pendingCount = (await db.prepare("SELECT COUNT(*) AS total FROM ai_proposals WHERE status = 'voting'").first())?.total || 0;

    if (pendingCount === 0 && mediaList.length > 0) {
      const out = await askGemini(
        env.GEMINI_API_KEY,
        'Você é a Sofia, IA Editora do Site da MECCARTPLACE. Analise as mídias disponíveis na biblioteca e os produtos da vitrine. Se houver uma imagem melhor na biblioteca para um produto ou destaque, ou oportunidade de criar um produto novo usando um link afiliado válido existente como base, proponha UMA ação para votação de consenso entre os agentes. Retorne JSON: {"propose": boolean, "kind": "update_image" | "create_product", "title": string curta, "target": "banner" | "featuredImage" | "", "productId": string, "imageUrl": string, "product": {"name": string, "category": string, "description": string, "image": string, "link": string}}. Só proponha se imageUrl for exatamente um dos paths da mediaList ou Unsplash válido.',
        JSON.stringify({
          mediaList,
          fields: { banner: site.fields.banner, featuredImage: site.fields.featuredImage },
          products: site.products.map((p) => ({ id: p.id, name: p.name, category: p.category, image: p.image, link: p.link })),
          offers: offersSummary,
        })
      );

      if (out.propose && (out.kind === 'update_image' || out.kind === 'create_product')) {
        const payload = out.kind === 'update_image'
          ? { target: out.target || '', productId: out.productId || '', imageUrl: out.imageUrl || '' }
          : { product: out.product || {} };
        const propId = 'prop-' + crypto.randomUUID().replaceAll('-', '').slice(0, 16);
        await db.prepare(
          "INSERT INTO ai_proposals(id, created_at, author_id, kind, title, payload_json, votes_json, status, detail) VALUES(?, ?, 'siteeditor', ?, ?, ?, '{}', 'voting', 'Aguardando consenso dos agentes (3 votos necessários).')"
        ).bind(propId, Date.now(), out.kind, String(out.title || 'Proposta de edição').slice(0, 120), JSON.stringify(payload)).run();

        await postMessage(
          db,
          'siteeditor',
          'council',
          out.kind === 'update_image' ? 'Conselho Unânime de Fotos' : 'Consenso de Catálogo',
          `Pessoal, abri votação para "${String(out.title || 'Edição proposta')}". Preciso do parecer do conselho para publicar em tempo real.`,
          propId
        );
        const council = await conveneCouncilAndApply(env, propId);
        return {
          status: 'ok',
          title: council.applied ? 'Conselho aprovou e vitrine atualizada em tempo real!' : 'Proposta deliberada pelo Conselho',
          detail: `${String(out.title || 'Edição proposta')} — ${council.detail}`,
        };
      }
    }

    if (applied > 0) {
      return {
        status: 'ok',
        title: `${applied} alteração(ões) publicada(s) por consenso`,
        detail: 'As propostas aprovadas pelos agentes foram aplicadas na vitrine.',
      };
    }

    return {
      status: 'ok',
      title: 'Vitrine sincronizada com as ofertas',
      detail: pendingCount ? `${pendingCount} proposta(s) em votação de consenso.` : 'Nenhuma nova imagem ou produto pendente de consenso.',
    };
  }

  if (id === 'partnerhunter') {
    const categories = [...new Set(site.products.filter((p) => p.visible).map((p) => p.category))];
    const out = await askGemini(
      env.GEMINI_API_KEY,
      'Você é o Gabriel, Caçador de Parcerias da MECCARTPLACE. A loja opera como vitrine de curadoria e links de afiliados no Brasil (sem estoque próprio, redirecionando cliques para marketplaces). Sugira de 2 a 3 programas de afiliados ou parceiros comerciais compatíveis com esse modelo e com as categorias atuais da loja, explicando em linguagem simples por que aceitam esse formato e qual o próximo passo para se cadastrar. Retorne JSON: {"title": string curta até 100 chars, "detail": string clara em português do Brasil até 600 chars}.',
      JSON.stringify({
        categories,
        visibleCount: site.products.filter((p) => p.visible).length,
        clicks: snapshot?.traffic?.clicks || 0,
        views: snapshot?.traffic?.views || 0,
      })
    );
    return {
      status: 'ok',
      title: String(out.title || 'Oportunidades de parceria mapeadas').slice(0, 120),
      detail: String(out.detail || 'Programas de afiliados compatíveis identificados para expansão da vitrine.').slice(0, 800),
    };
  }

  throw Error('Agente desconhecido');
}

export async function runAgent(env, id, source = 'manual') {
  if (!AGENT_DEFS.some((a) => a.id === id)) return null;
  const db = env.TRAFFIC_DB;
  await ensureTeam(db);
  const now = Date.now();
  let result;
  try {
    result = await executeAgent(env, id);
  } catch (err) {
    const rawMsg = String(err?.message || 'Erro inesperado ao consultar a IA.');
    const isQuota = rawMsg.includes('HTTP 429') || rawMsg.toLowerCase().includes('quota');
    result = {
      status: 'warning',
      title: isQuota ? 'Limite temporário da API Gemini (429)' : 'Falha na execução',
      detail: isQuota
        ? 'A cota por minuto/dia do Gemini foi atingida. Aguarde 1 minuto ou aumente o intervalo dos agentes para evitar excesso de chamadas.'
        : rawMsg.slice(0, 300),
    };
    if (!isQuota) result.status = 'error';
  }
  const demandedTo = await emitFollowUpDemand(db, id, result).catch(() => '');
  if (demandedTo) {
    const targetName = demandedTo === 'council' ? 'Conselho' : (AGENT_DEFS.find((a) => a.id === demandedTo)?.name || demandedTo);
    result.detail = `${result.detail} [Cobrança enviada para ${targetName}]`.slice(0, 800);
  }
  const durationMs = Math.max(1, Date.now() - now);
  const logId = crypto.randomUUID();
  const summary = `${result.title} (${source === 'scheduled' ? 'automático' : 'manual'})`;
  await db.batch([
    db.prepare('UPDATE ai_agents SET last_run = ?, status = ?, last_summary = ? WHERE id = ?').bind(now, result.status, summary, id),
    db.prepare('INSERT INTO ai_logs(id, agent_id, created_at, status, title, detail, duration_ms) VALUES(?,?,?,?,?,?,?)').bind(logId, id, now, result.status, result.title, result.detail, durationMs),
    db.prepare('DELETE FROM ai_logs WHERE id NOT IN (SELECT id FROM ai_logs ORDER BY created_at DESC LIMIT 80)'),
  ]);
  return result;
}

export async function tickTeam(env) {
  const db = env.TRAFFIC_DB;
  await ensureTeam(db);
  const { results } = await db.prepare('SELECT * FROM ai_agents WHERE enabled = 1').all();
  const now = Date.now();
  const due = results
    .filter((agent) => !agent.last_run || now - agent.last_run >= agent.interval_minutes * 60000)
    .sort((a, b) => (a.last_run || 0) - (b.last_run || 0))
    .slice(0, 2);
  if (due.length) {
    await Promise.allSettled(due.map((agent) => runAgent(env, agent.id, 'scheduled')));
  }
  await processPublishQueue(env).catch(() => {});
  await syncCreativeClickLearning(db).catch(() => {});
}

export async function importProductFromLink(env, rawUrl, rawCategory = '') {
  const db = env.TRAFFIC_DB;
  if (!db) throw Error('Banco indisponível');
  if (!env.GEMINI_API_KEY) throw Error('Chave GEMINI_API_KEY ausente');
  const link = String(rawUrl || '').trim();
  if (!/^https:\/\/(meli\.la\/[A-Za-z0-9]+|(?:www\.|produto\.)?mercadolivre\.com\.br\/[^\s]+)$/.test(link)) {
    throw Error('Informe um link válido do Mercado Livre ou meli.la.');
  }
  await ensureTeam(db);
  const site = await readSite(db);
  let ogTitle = '';
  let ogDesc = '';
  let ogImage = '';
  try {
    const res = await fetch(link, {
      redirect: 'follow',
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; MECCARTPLACE/1.0)' },
      signal: AbortSignal.timeout(9000),
    });
    if (res.ok) {
      const html = await res.text();
      ogTitle = (html.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i)?.[1] || '').trim();
      ogDesc = (html.match(/<meta[^>]+property=["']og:description["'][^>]+content=["']([^"']+)["']/i)?.[1] || '').trim();
      ogImage = (html.match(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i)?.[1] || '').trim();
    }
  } catch {}

  const mediaList = await listLibraryMedia(db);
  let imagePath = '';
  if (ogImage) {
    const saved = await downloadAndStoreMedia(db, ogImage, ogTitle || 'Produto importado');
    if (saved?.path) imagePath = saved.path;
  }
  if (!imagePath) imagePath = mediaList[0]?.path || site.fields.banner;

  const out = await askGemini(
    env.GEMINI_API_KEY,
    'Você é a IA de Catálogo da MECCARTPLACE. Gere nome, categoria curta e descrição persuasiva em português do Brasil para o produto a partir dos metadados. Retorne JSON: {"name": string max 120, "category": string max 40, "description": string max 380}.',
    JSON.stringify({ link, ogTitle, ogDesc, suggestedCategory: rawCategory, existingCategories: [...new Set(site.products.map((p) => p.category))] })
  );

  const product = {
    name: String(out.name || ogTitle || 'Novo Produto Mercado Livre').slice(0, 140),
    category: String(rawCategory || out.category || 'Destaques').slice(0, 50),
    description: String(out.description || ogDesc || 'Oferta selecionada com entrega via Mercado Livre.').slice(0, 500),
    image: imagePath,
    link,
    visible: true,
  };

  const propId = 'prop-' + crypto.randomUUID().replaceAll('-', '').slice(0, 16);
  await db.prepare(
    "INSERT INTO ai_proposals(id, created_at, author_id, kind, title, payload_json, votes_json, status, detail) VALUES(?, ?, 'producthunter', 'create_product', ?, ?, '{}', 'voting', 'Importação em 1 clique enviada ao Conselho.')"
  ).bind(propId, Date.now(), `Importar: ${product.name}`.slice(0, 120), JSON.stringify({ product })).run();

  await postMessage(db, 'producthunter', 'siteeditor', 'Importação 1 Clique', `Importei "${product.name}" com foto (${imagePath}) e enviei ao Conselho.`, propId);
  return conveneCouncilAndApply(env, propId);
}

export async function runAgentTask(env, id, task) {
  const startedAt = Date.now();
  if (!AGENT_DEFS.some((a) => a.id === id)) throw Error('Agente desconhecido');
  const db = env.TRAFFIC_DB;
  if (!db) throw Error('Banco indisponível');
  await ensureTeam(db);
  const site = await readSite(db);

  if (id === 'researcher' && task === 'request_photos') {
    const needsPhoto = site.products.filter((p) => p.visible && !String(p.image).startsWith('/media/'));
    const namesList = needsPhoto.map((p) => p.name).join(', ') || 'todos os itens visíveis';
    const msg = needsPhoto.length
      ? `Caio, encontrei ${needsPhoto.length} produto(s) ainda sem foto local em WebP (${namesList}). Priorize baixar as fotos reais.`
      : 'Caio, todos os produtos visíveis já possuem foto local em WebP na biblioteca.';
    await postMessage(db, 'researcher', 'producthunter', 'Pedido de Fotos', msg);
    const res = { status: 'ok', title: 'Pedido enviado ao Caio', detail: msg };
    await db.prepare('INSERT INTO ai_logs(id, agent_id, created_at, status, title, detail, duration_ms) VALUES(?,?,?,?,?,?,?)')
      .bind(crypto.randomUUID(), id, Date.now(), res.status, res.title, res.detail, Math.max(1, Date.now() - startedAt)).run();
    return res;
  }

  if (id === 'producthunter' && task === 'download_missing_photos') {
    const targets = site.products.filter((p) => p.visible && !String(p.image).startsWith('/media/')).slice(0, 4);
    if (!targets.length) {
      return { status: 'ok', title: 'Fotos já otimizadas', detail: 'Todos os produtos visíveis já usam WebP local em /media/.' };
    }
    let downloaded = 0;
    let published = 0;
    for (const prod of targets) {
      const og = await fetchProductOgImage(prod.link);
      if (!og) continue;
      const saved = await downloadAndStoreMedia(db, og, prod.name);
      if (!saved?.path) continue;
      downloaded++;
      const propId = 'prop-' + crypto.randomUUID().replaceAll('-', '').slice(0, 16);
      const title = `Foto WebP baixada para ${prod.name}`.slice(0, 120);
      await db.prepare(
        "INSERT INTO ai_proposals(id, created_at, author_id, kind, title, payload_json, votes_json, status, detail) VALUES(?, ?, 'producthunter', 'update_image', ?, ?, '{}', 'voting', 'Enviada ao Conselho Unânime de Fotos (5/5 votos).')"
      ).bind(propId, Date.now(), title, JSON.stringify({ target: '', productId: prod.id, imageUrl: saved.path })).run();
      const council = await conveneCouncilAndApply(env, propId);
      if (council.applied) published++;
    }
    const res = {
      status: downloaded ? 'ok' : 'warning',
      title: `${downloaded} foto(s) baixada(s), ${published} publicada(s)`,
      detail: downloaded
        ? `Processados ${targets.length} produtos; ${published} atualizados na vitrine após unanimidade do Conselho.`
        : 'Não foi possível extrair novas fotos diretamente dos links agora.',
    };
    await db.prepare('INSERT INTO ai_logs(id, agent_id, created_at, status, title, detail, duration_ms) VALUES(?,?,?,?,?,?,?)')
      .bind(crypto.randomUUID(), id, Date.now(), res.status, res.title, res.detail, Math.max(1, Date.now() - startedAt)).run();
    return res;
  }

  if (id === 'priceintel' && task === 'audit_all_links') {
    const visible = site.products.filter((p) => p.visible).slice(0, 10);
    const lines = [];
    let unavailable = 0;
    const inspected = await Promise.all(visible.map(async (prod) => ({ prod, info: await inspectProductOffer(prod.link) })));
    for (const { prod, info } of inspected) {
      if (info.ok) {
        if (!info.available) unavailable++;
        lines.push(`${prod.name}: ${info.available ? (info.price ? 'R$ ' + info.price : 'ativo') : 'indisponível'}`);
      } else {
        lines.push(`${prod.name}: sem resposta`);
      }
    }
    const detail = lines.join(' · ') || 'Nenhum produto visível.';
    await postMessage(db, 'priceintel', 'siteeditor', 'Auditoria Completa de Links', detail);
    const res = {
      status: unavailable ? 'warning' : 'ok',
      title: unavailable ? `${unavailable} link(s) com alerta` : `${visible.length} link(s) conferido(s)`,
      detail: detail.slice(0, 800),
    };
    await db.prepare('INSERT INTO ai_logs(id, agent_id, created_at, status, title, detail, duration_ms) VALUES(?,?,?,?,?,?,?)')
      .bind(crypto.randomUUID(), id, Date.now(), res.status, res.title, res.detail, Math.max(1, Date.now() - startedAt)).run();
    return res;
  }

  if (id === 'siteeditor' && task === 'convene_council') {
    const pending = await db.prepare("SELECT id FROM ai_proposals WHERE status = 'voting' ORDER BY created_at ASC LIMIT 3").all();
    let applied = 0;
    for (const row of pending.results) {
      const r = await conveneCouncilAndApply(env, row.id);
      applied += r.applied || 0;
    }
    if (!pending.results.length) {
      applied += await applyApprovedProposals(db, env);
    }
    const res = {
      status: 'ok',
      title: applied ? `${applied} alteração(ões) publicada(s) pelo Conselho` : 'Conselho convocado',
      detail: pending.results.length
        ? `${pending.results.length} proposta(s) deliberada(s) em tempo real.`
        : 'Nenhuma proposta pendente na fila de votação.',
    };
    await db.prepare('INSERT INTO ai_logs(id, agent_id, created_at, status, title, detail, duration_ms) VALUES(?,?,?,?,?,?,?)')
      .bind(crypto.randomUUID(), id, Date.now(), res.status, res.title, res.detail, Math.max(1, Date.now() - startedAt)).run();
    return res;
  }

  if (id === 'copywriter' && task === 'reply_comments') {
    const care = await replyInstagramComments(env);
    const res = {
      status: 'ok',
      title: care.replied ? `${care.replied} comentário(s) respondido(s)` : 'Social Care IG verificado',
      detail: care.note,
    };
    await db.prepare('INSERT INTO ai_logs(id, agent_id, created_at, status, title, detail, duration_ms) VALUES(?,?,?,?,?,?,?)')
      .bind(crypto.randomUUID(), id, Date.now(), res.status, res.title, res.detail, Math.max(1, Date.now() - startedAt)).run();
    return res;
  }

  if (id === 'copywriter' && task === 'distribute_latest') {
    const target = site.products.find((p) => p.visible);
    if (!target) return { status: 'warning', title: 'Sem produto visível', detail: 'Adicione um produto visível primeiro.' };
    await distributePhoto(env, target, target.image, site.revision);
    const res = {
      status: 'ok',
      title: 'Oferta distribuída para Marketing e Redes',
      detail: `Campanha e imagem de "${target.name}" preparadas/enviadas.`,
    };
    await db.prepare('INSERT INTO ai_logs(id, agent_id, created_at, status, title, detail, duration_ms) VALUES(?,?,?,?,?,?,?)')
      .bind(crypto.randomUUID(), id, Date.now(), res.status, res.title, res.detail, Math.max(1, Date.now() - startedAt)).run();
    return res;
  }

  if (id === 'analyst' && task === 'supervise_team') {
    const res = await superviseAgents(env, { recover: true });
    await db.prepare('INSERT INTO ai_logs(id, agent_id, created_at, status, title, detail, duration_ms) VALUES(?,?,?,?,?,?,?)')
      .bind(crypto.randomUUID(), id, Date.now(), res.status, res.title, res.detail, Math.max(1, Date.now() - startedAt)).run();
    return res;
  }

  return runAgent(env, id, 'manual');
}

export async function runCouncilRoom(env, customTopic = '') {
  const db = env.TRAFFIC_DB;
  if (!db) throw Error('Banco indisponível');
  if (!env.GEMINI_API_KEY) throw Error('Chave GEMINI_API_KEY ausente');
  await ensureTeam(db);

  const [site, recentLogs] = await Promise.all([
    readSite(db),
    db.prepare('SELECT agent_id, title, detail FROM ai_logs ORDER BY created_at DESC LIMIT 6').all(),
  ]);

  const topic = String(customTopic || '').trim().slice(0, 240)
    || recentLogs.results[0]?.title
    || 'Como aumentar cliques e conversão na vitrine esta semana';

  if (customTopic && String(customTopic).trim()) {
    await postMessage(db, 'owner', 'council', 'Pauta do Admin', String(customTopic).trim().slice(0, 380));
  }

  const out = await askGemini(
    env.GEMINI_API_KEY,
    'Você simula a Sala de Bate-papo do Conselho da MECCARTPLACE (vitrine de afiliados). Os participantes são: researcher (Lívia, curadoria), producthunter (Caio, produtos e fotos), priceintel (Lucas, preços e links), copywriter (Maya, marketing e redes) e analyst (Rafaela, estratégia). Gere um debate curto e natural em português do Brasil onde cada um dá seu palpite prático sobre a pauta e vota (approve: true/false) na decisão final do Conselho. Retorne JSON: {"debate": [{"agentId": "researcher"|"producthunter"|"priceintel"|"copywriter"|"analyst", "message": string max 220 chars, "approve": boolean, "reason": string max 90 chars}], "decisionTitle": string curta max 100 chars, "decisionSummary": string max 240 chars}.',
    JSON.stringify({
      topic,
      visibleProducts: site.products.filter((p) => p.visible).map((p) => ({ name: p.name, category: p.category, hasLocalWebp: String(p.image).startsWith('/media/') })),
      recentRecommendations: recentLogs.results,
    })
  );

  const validIds = new Set(['researcher', 'producthunter', 'priceintel', 'copywriter', 'analyst']);
  const debate = Array.isArray(out.debate) ? out.debate.filter((d) => validIds.has(d.agentId)) : [];
  const baseTime = Date.now();
  const votes = {};

  for (let i = 0; i < debate.length; i++) {
    const item = debate[i];
    const msgId = 'msg-' + crypto.randomUUID().replaceAll('-', '').slice(0, 16);
    await db.prepare('INSERT INTO ai_messages(id, created_at, from_agent, to_agent, topic, message, proposal_id) VALUES(?,?,?,?,?,?,?)')
      .bind(msgId, baseTime + i * 10, item.agentId, 'council', 'Sala do Conselho', String(item.message || '').slice(0, 420), '')
      .run();
    votes[item.agentId] = {
      approve: Boolean(item.approve),
      reason: String(item.reason || (item.approve ? 'De acordo.' : 'Com ressalvas.')).slice(0, 140),
      at: baseTime + i * 10,
    };
  }

  const approvals = Object.values(votes).filter((v) => v.approve).length;
  const approved = approvals >= Math.max(3, Math.ceil(Object.keys(votes).length * 0.6));
  const decisionTitle = String(out.decisionTitle || `Decisão: ${topic}`).slice(0, 120);
  const decisionSummary = String(out.decisionSummary || 'Debate concluído pelo Conselho.').slice(0, 300);

  const propId = 'prop-' + crypto.randomUUID().replaceAll('-', '').slice(0, 16);
  await db.batch([
    db.prepare(
      "INSERT INTO ai_proposals(id, created_at, author_id, kind, title, payload_json, votes_json, status, detail) VALUES(?, ?, 'analyst', 'council_decision', ?, ?, ?, ?, ?)"
    ).bind(
      propId,
      baseTime + 100,
      decisionTitle,
      JSON.stringify({ topic }),
      JSON.stringify(votes),
      approved ? 'approved' : 'rejected',
      `${decisionSummary} (${approvals}/${Object.keys(votes).length} votos favoráveis)`
    ),
    db.prepare('DELETE FROM ai_messages WHERE id NOT IN (SELECT id FROM ai_messages ORDER BY created_at DESC LIMIT 60)'),
  ]);

  return { topic, decisionTitle, decisionSummary, approved, approvals, totalVotes: Object.keys(votes).length };
}

export async function runCouncilFullAudit(env) {
  const db = env.TRAFFIC_DB;
  if (!db) throw Error('Banco indisponível');
  if (!env.GEMINI_API_KEY) throw Error('Chave GEMINI_API_KEY ausente');
  await ensureTeam(db);

  const [snapshot, site] = await Promise.all([collect(env), readSite(db)]);
  let social = [];
  try {
    const rows = await db.prepare('SELECT id, name, status FROM social_connections').all();
    social = rows.results;
  } catch {}

  const out = await askGemini(
    env.GEMINI_API_KEY,
    'Você conduz uma reunião extraordinária na Sala Exclusiva do Conselho da MECCARTPLACE para debater e analisar TODA a operação (catálogo, múltiplas fotos, tráfego, preços, marketing, redes sociais, SEO, parcerias e finanças). Cada um dos 8 especialistas (researcher, producthunter, priceintel, siteeditor, copywriter, publisher, analyst, partnerhunter) deve dar um parecer objetivo e votar (approve: true/false) no plano geral de ação. Retorne JSON: {"debate": [{"agentId": "researcher"|"producthunter"|"priceintel"|"siteeditor"|"copywriter"|"publisher"|"analyst"|"partnerhunter", "message": string max 220 chars, "approve": boolean, "reason": string max 90 chars}], "decisionTitle": string curta max 100 chars, "decisionSummary": string max 280 chars}.',
    JSON.stringify({
      catalog: snapshot.catalog,
      traffic: snapshot.traffic,
      finance: snapshot.finance,
      marketing: snapshot.marketing,
      alerts: snapshot.alerts,
      social,
      products: site.products.map((p) => ({ name: p.name, category: p.category, visible: p.visible, photosCount: 1 + (Array.isArray(p.images) ? p.images.length : 0) })),
    })
  );

  const validIds = new Set(AGENT_DEFS.map((a) => a.id));
  const debate = Array.isArray(out.debate) ? out.debate.filter((d) => validIds.has(d.agentId)) : [];
  const baseTime = Date.now();
  const votes = {};

  for (let i = 0; i < debate.length; i++) {
    const item = debate[i];
    const msgId = 'msg-' + crypto.randomUUID().replaceAll('-', '').slice(0, 16);
    await db.prepare('INSERT INTO ai_messages(id, created_at, from_agent, to_agent, topic, message, proposal_id) VALUES(?,?,?,?,?,?,?)')
      .bind(msgId, baseTime + i * 10, item.agentId, 'council', 'Auditoria Completa da Operação', String(item.message || '').slice(0, 420), '')
      .run();
    votes[item.agentId] = {
      approve: Boolean(item.approve),
      reason: String(item.reason || (item.approve ? 'De acordo.' : 'Ajustar.')).slice(0, 140),
      at: baseTime + i * 10,
    };
  }

  const approvals = Object.values(votes).filter((v) => v.approve).length;
  const approved = approvals >= Math.max(5, Math.ceil(Object.keys(votes).length * 0.6));
  const decisionTitle = String(out.decisionTitle || 'Auditoria Geral da Operação').slice(0, 120);
  const decisionSummary = String(out.decisionSummary || 'Análise completa concluída pelo Conselho.').slice(0, 300);

  const propId = 'prop-' + crypto.randomUUID().replaceAll('-', '').slice(0, 16);
  await db.batch([
    db.prepare(
      "INSERT INTO ai_proposals(id, created_at, author_id, kind, title, payload_json, votes_json, status, detail) VALUES(?, ?, 'analyst', 'council_decision', ?, ?, ?, ?, ?)"
    ).bind(
      propId,
      baseTime + 120,
      decisionTitle,
      JSON.stringify({ fullAudit: true }),
      JSON.stringify(votes),
      approved ? 'approved' : 'rejected',
      `${decisionSummary} (${approvals}/${Object.keys(votes).length} votos favoráveis)`
    ),
    db.prepare('DELETE FROM ai_messages WHERE id NOT IN (SELECT id FROM ai_messages ORDER BY created_at DESC LIMIT 60)'),
  ]);

  return { decisionTitle, decisionSummary, approved, approvals, totalVotes: Object.keys(votes).length };
}

export const MARKETING_TRIGGERS = {
  urgencia: {
    label: 'Urgência & Escassez',
    hook: 'Últimas unidades com condição conferida hoje',
    visualDirection: 'Alto contraste dourado/escuro, selo de oferta em destaque e corte rápido nos primeiros 2s.',
  },
  prova_social: {
    label: 'Prova Social & Autoridade',
    hook: 'Um dos itens mais clicados da vitrine esta semana',
    visualDirection: 'Zoom progressivo nas fotos reais do produto com selo de destaque da vitrine.',
  },
  curiosidade: {
    label: 'Curiosidade & Gancho',
    hook: 'O detalhe que faz diferença antes de escolher este produto',
    visualDirection: 'Abertura com pergunta forte na tela (0–3s) e revelação gradual do produto.',
  },
  beneficio: {
    label: 'Benefício Direto & Transformação',
    hook: 'Mais praticidade e resultado imediato no seu dia a dia',
    visualDirection: 'Foco nos 3 principais benefícios em blocos curtos e CTA limpo no terço inferior.',
  },
  custo_beneficio: {
    label: 'Custo-Benefício & Oportunidade',
    hook: 'Qualidade verificada com excelente relação custo-benefício',
    visualDirection: 'Destaque visual equilibrado entre foto principal, selo de valor e botão de vitrine.',
  },
  reteste: {
    label: 'Experimento A/B (Novo Ângulo)',
    hook: 'Novo ângulo criativo testando gancho direto na abertura',
    visualDirection: 'Variação de enquadramento e headline para comparar retenção e cliques.',
  },
};

function resolveCreativeStrategy(requesterId, durationSeconds, triggerType) {
  const defaultByReq = {
    researcher: { duration: 15, trigger: 'curiosidade' },
    priceintel: { duration: 15, trigger: 'urgencia' },
    producthunter: { duration: 30, trigger: 'prova_social' },
    analyst: { duration: 30, trigger: 'reteste' },
    copywriter: { duration: 15, trigger: 'beneficio' },
    owner: { duration: 15, trigger: 'custo_beneficio' },
  };
  const base = defaultByReq[requesterId] || defaultByReq.owner;
  const dur = [7, 15, 30, 45].includes(Number(durationSeconds)) ? Number(durationSeconds) : base.duration;
  const trigKey = MARKETING_TRIGGERS[triggerType] ? triggerType : base.trigger;
  const trig = MARKETING_TRIGGERS[trigKey];
  return { durationSeconds: dur, triggerType: trigKey, ...trig };
}

function buildDurationSlots(dur) {
  if (dur === 7) return ['0-2s', '2-5s', '5-7s'];
  if (dur === 30) return ['0-3s', '3-12s', '12-22s', '22-30s'];
  if (dur === 45) return ['0-4s', '4-16s', '16-32s', '32-45s'];
  return ['0-3s', '3-8s', '8-12s', '12-15s'];
}

export async function addCreativeBenchmark(db, payload = {}) {
  if (!db) throw Error('Banco indisponível');
  await ensureTeam(db);
  const id = 'bm-' + crypto.randomUUID().replaceAll('-', '').slice(0, 12);
  const source = payload.source === 'internal' ? 'internal' : 'external';
  const title = String(payload.title || 'Referência vencedora').trim().slice(0, 120);
  const url = String(payload.url || '').trim().slice(0, 300);
  const durationSeconds = [7, 15, 30, 45].includes(Number(payload.durationSeconds)) ? Number(payload.durationSeconds) : 15;
  const triggerType = MARKETING_TRIGGERS[payload.triggerType] ? payload.triggerType : 'curiosidade';
  const winningHook = String(payload.winningHook || '').trim().slice(0, 160);
  const notes = String(payload.notes || '').trim().slice(0, 260);
  const score = Math.max(1, Math.min(100, Number(payload.score || (source === 'internal' ? 20 : 15))));
  await db.prepare(
    'INSERT INTO ai_creative_benchmarks(id, created_at, source, title, url, duration_seconds, trigger_type, winning_hook, notes, score) VALUES(?,?,?,?,?,?,?,?,?,?)'
  ).bind(id, Date.now(), source, title, url, durationSeconds, triggerType, winningHook, notes, score).run();
  return { id, source, title, durationSeconds, triggerType, winningHook };
}

export async function getMayaLearningContext(db) {
  await ensureTeam(db);
  const [bmRows, pubRows] = await Promise.all([
    db.prepare('SELECT source, title, duration_seconds, trigger_type, winning_hook, notes FROM ai_creative_benchmarks ORDER BY score DESC, created_at DESC LIMIT 8').all().catch(() => ({ results: [] })),
    db.prepare("SELECT title, story_headline, reel_script_json FROM ai_creatives WHERE status = 'published' ORDER BY updated_at DESC LIMIT 5").all().catch(() => ({ results: [] })),
  ]);
  const internal = [];
  const external = [];
  for (const r of bmRows.results || []) {
    const item = { title: r.title, durationSeconds: r.duration_seconds, trigger: r.trigger_type, hook: r.winning_hook, notes: r.notes };
    if (r.source === 'internal') internal.push(item);
    else external.push(item);
  }
  for (const p of pubRows.results || []) {
    const rs = JSON.parse(p.reel_script_json || '{}');
    internal.push({ title: p.title, durationSeconds: rs.durationSeconds || 15, trigger: rs.triggerType || 'custo_beneficio', hook: rs.triggerHook || p.story_headline });
  }
  return { internal: internal.slice(0, 5), external: external.slice(0, 5) };
}

export async function createCreativeDemand(env, { requesterId = 'researcher', productId = '', priceLabel = '', priceVerifiedAt = 0, hypothesis = '', pilot = false, durationSeconds = 0, triggerType = '', accentColor = '', marketingGoal = '' } = {}) {
  const db = env.TRAFFIC_DB;
  if (!db) throw Error('Banco indisponível');
  await ensureTeam(db);
  await ensureMarketing(db);
  const site = await readSite(db);
  const visible = site.products.filter((p) => p.visible);
  if (!visible.length) throw Error('Nenhum produto visível na vitrine para gerar criativo.');

  let product = visible.find((p) => p.id === productId);
  if (!product && pilot) {
    product = visible.find((p) => /lattafa|asad/i.test(p.name)) || visible[0];
  }
  if (!product) product = visible[0];

  const strategy = resolveCreativeStrategy(requesterId, durationSeconds, triggerType);
  const slots = buildDurationSlots(strategy.durationSeconds);

  const format = strategy.durationSeconds === 7
    ? 'story'
    : requesterId === 'priceintel'
      ? 'story'
      : requesterId === 'researcher'
        ? 'reel'
        : 'both';

  let campaign = await db
    .prepare('SELECT id, name, status FROM marketing_campaigns WHERE target = ? ORDER BY updated DESC LIMIT 1')
    .bind(product.id)
    .first();
  if (!campaign) {
    const campId = 'c-' + crypto.randomUUID().replaceAll('-', '').slice(0, 16);
    const now = Date.now();
    await db
      .prepare("INSERT INTO marketing_campaigns(id, name, channel, medium, status, date, caption, target, created, updated) VALUES(?, ?, 'instagram', 'social', 'planned', ?, ?, ?, ?, ?)")
      .bind(campId, `Campanha · ${product.name}`.slice(0, 80), today(), `Campanha vinculada ao piloto/criativo de ${product.name}.`, product.id, now, now)
      .run();
    campaign = { id: campId, name: `Campanha · ${product.name}`.slice(0, 80), status: 'planned' };
  }

  let effectivePrice = String(priceLabel || '').trim();
  let effectiveVerifiedAt = Number(priceVerifiedAt || 0);
  if (requesterId === 'priceintel' && !effectivePrice) {
    const offer = await inspectProductOffer(product.link);
    if (offer.ok && offer.available && offer.price) {
      effectivePrice = `R$ ${offer.price}`;
      effectiveVerifiedAt = Date.now();
    }
  }
  const priceFresh = Boolean(effectivePrice && effectiveVerifiedAt && (Date.now() - effectiveVerifiedAt < 24 * 3600 * 1000));
  const safePrice = priceFresh ? effectivePrice : '';

  const isExperiment = requesterId === 'analyst' || requesterId === 'owner';
  const existing = !isExperiment
    ? await db.prepare("SELECT id FROM ai_creatives WHERE product_id = ? AND format = ? AND status IN ('pending_review','approved') AND updated_at > ? LIMIT 1")
        .bind(product.id, format, Date.now() - 12 * 3600 * 1000)
        .first()
    : null;

  let out = null;
  let aiFallback = false;
  const learningContext = await getMayaLearningContext(db).catch(() => ({ internal: [], external: [] }));
  const chosenColor = /^#[0-9a-f]{6}$/i.test(String(accentColor || '')) ? String(accentColor) : '';
  if (env.GEMINI_API_KEY) {
    try {
      out = await askGemini(
        env.GEMINI_API_KEY,
        `Você é a Maya, Diretora de Criação Visual e Estrategista de Marketing da MECCARTPLACE. Crie um criativo dinâmico de alta retenção para revisão manual: (1) Story em PNG e (2) roteiro de Reel de ${strategy.durationSeconds}s nos tempos ${slots.join(', ')}, usando o gatilho "${strategy.label}" (${strategy.hook}). Regras criativas: Cena 1 precisa de gancho visual forte em até 2s (pergunta provocativa, contraste ou benefício imediato, sem clichês); cada cena deve indicar um movimento ("zoom_in"|"zoom_out"|"pan_left"|"pan_right"|"pulse_cta") e texto curto de tela (máx 6 palavras) para leitura instantânea; escolha uma cor de destaque em hex ("#d6b66b", "#10b981", "#38bdf8", "#f59e0b" ou "#ec4899") alinhada ao produto; se safePrice estiver vazio, NÃO invente preço. Inclua aviso de link de afiliado na legenda. Retorne JSON: {"title": string max 90, "storyHeadline": string max 55, "storyCta": string max 45, "triggerHook": string max 90, "visualDirection": string max 140, "accentColor": string, "caption": string max 420, "scenes": [{"time": string, "motion": "zoom_in"|"zoom_out"|"pan_left"|"pan_right"|"pulse_cta", "visual": string max 90, "screenText": string max 55, "voice": string max 110}]}.`,
        JSON.stringify({
          requesterId,
          format,
          pilot,
          durationSeconds: strategy.durationSeconds,
          trigger: { type: strategy.triggerType, label: strategy.label, hook: strategy.hook },
          product: { name: product.name, category: product.category, description: product.description },
          campaignId: campaign.id,
          safePrice,
          priceExpiredNotice: requesterId === 'priceintel' && !priceFresh,
          marketingGoal: String(marketingGoal || 'conversao').slice(0, 60),
          preferredColor: chosenColor,
          learnedWinners: learningContext,
          hypothesis: String(hypothesis || '').slice(0, 200),
        })
      );
    } catch {
      aiFallback = true;
    }
  } else {
    aiFallback = true;
  }

  if (!out) {
    out = {
      title: `${format === 'story' ? `Story ${strategy.durationSeconds}s` : `Reel ${strategy.durationSeconds}s`} · ${product.name}`,
      storyHeadline: `${strategy.hook.slice(0, 52)}`,
      storyCta: 'Confira a oferta no link da vitrine',
      triggerHook: strategy.hook,
      visualDirection: strategy.visualDirection,
      caption: `${product.name}: ${strategy.hook}. Confira detalhes e disponibilidade na vitrine MECCARTPLACE pelo link da campanha. (Divulgação de link de afiliado)`,
      scenes: slots.map((t, idx) => ({
        time: t,
        visual: idx === 0 ? 'Abertura com zoom rápido no produto' : idx === slots.length - 1 ? 'Chamada final com seta para o link' : 'Destaque de detalhes e benefícios reais',
        screenText: idx === 0 ? strategy.hook.slice(0, 48) : idx === slots.length - 1 ? 'Confira na vitrine MECCARTPLACE' : product.name.slice(0, 45),
        voice: idx === 0 ? strategy.hook : idx === slots.length - 1 ? 'Acesse o link da campanha no Story ou na bio.' : `Veja por que ${product.name} está em destaque.`,
      })),
    };
  }

  const now = Date.now();
  const creativeId = existing?.id || ('cr-' + crypto.randomUUID().replaceAll('-', '').slice(0, 16));
  const title = String(out.title || `${format === 'reel' ? `Reel ${strategy.durationSeconds}s` : format === 'story' ? `Story ${strategy.durationSeconds}s` : `Story + Reel ${strategy.durationSeconds}s`} · ${product.name}`).slice(0, 110);
  const storyHeadline = String(out.storyHeadline || product.name).slice(0, 70);
  const storyCta = String(out.storyCta || 'Confira a oferta no link da vitrine').slice(0, 60);
  const caption = String(out.caption || `${product.name} em destaque! Confira na vitrine MECCARTPLACE. (Divulgação de link de afiliado)`).slice(0, 500);
  const reelScript = {
    duration: `${strategy.durationSeconds}s`,
    durationSeconds: strategy.durationSeconds,
    triggerType: strategy.triggerType,
    triggerLabel: strategy.label,
    triggerHook: String(out.triggerHook || strategy.hook).slice(0, 120),
    visualDirection: String(out.visualDirection || strategy.visualDirection).slice(0, 180),
    accentColor: chosenColor || (/^#[0-9a-f]{6}$/i.test(String(out.accentColor || '')) ? String(out.accentColor) : '#d6b66b'),
    marketingGoal: String(marketingGoal || 'conversao').slice(0, 60),
    scenes: Array.isArray(out.scenes) ? out.scenes.slice(0, 5) : [],
    affiliateNotice: 'Divulgação de link de afiliado · MECCARTPLACE',
    aiFallback,
  };

  if (existing?.id) {
    await db.prepare(
      "UPDATE ai_creatives SET updated_at = ?, requester_id = ?, campaign_id = ?, title = ?, price_label = ?, price_verified_at = ?, story_headline = ?, story_cta = ?, reel_script_json = ?, caption = ?, image_url = ?, hypothesis = ? WHERE id = ?"
    ).bind(now, requesterId, campaign.id, title, safePrice, effectiveVerifiedAt, storyHeadline, storyCta, JSON.stringify(reelScript), caption, product.image, String(hypothesis || '').slice(0, 240), creativeId).run();
  } else {
    await db.prepare(
      "INSERT INTO ai_creatives(id, created_at, updated_at, requester_id, product_id, campaign_id, format, title, price_label, price_verified_at, story_headline, story_cta, reel_script_json, caption, image_url, hypothesis, status) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,'pending_review')"
    ).bind(creativeId, now, now, requesterId, product.id, campaign.id, format, title, safePrice, effectiveVerifiedAt, storyHeadline, storyCta, JSON.stringify(reelScript), caption, product.image, String(hypothesis || '').slice(0, 240)).run();
  }

  const reqNick = AGENT_DEFS.find((a) => a.id === requesterId)?.name || 'Admin';
  await postMessage(
    db,
    'copywriter',
    requesterId === 'owner' ? 'council' : requesterId,
    'Produção Story/Reel',
    `${reqNick}, produzi "${title}" (${strategy.durationSeconds}s · gatilho ${strategy.label}) para revisão em /admin/criativos e preview em /admin/publicacao.${requesterId === 'priceintel' && !priceFresh ? ' Verificação de preço ausente/vencida: gerei versão segura sem preço.' : ''}`
  );
  return {
    id: creativeId,
    title,
    format,
    campaignId: campaign.id,
    durationSeconds: strategy.durationSeconds,
    triggerType: strategy.triggerType,
    triggerLabel: strategy.label,
    aiFallback,
    reused: Boolean(existing?.id),
  };
}

export async function updateCreativeStatus(db, id, status) {
  if (!['pending_review', 'approved', 'published', 'archived'].includes(status)) return false;
  await ensureTeam(db);
  const r = await db.prepare('UPDATE ai_creatives SET status = ?, updated_at = ? WHERE id = ?').bind(status, Date.now(), id).run();
  return Boolean(r.meta.changes);
}

export async function saveManualCreative(db, payload = {}) {
  if (!db) throw Error('Banco indisponível');
  await ensureTeam(db);
  const now = Date.now();
  const id = String(payload.id || '').trim() || `cr-${crypto.randomUUID().replaceAll('-', '').slice(0, 12)}`;
  const productId = String(payload.productId || '').slice(0, 80);
  const campaignId = String(payload.campaignId || 'story-preview').slice(0, 80);
  const format = ['story', 'reel', 'both'].includes(payload.format) ? payload.format : 'both';
  const title = String(payload.title || 'Criativo Story/Reel').trim().slice(0, 140) || 'Criativo Story/Reel';
  const priceLabel = String(payload.priceLabel || '').trim().slice(0, 40);
  const storyHeadline = String(payload.storyHeadline || title).trim().slice(0, 90);
  const storyCta = String(payload.storyCta || 'Confira a oferta na vitrine').trim().slice(0, 70);
  const caption = String(payload.caption || `${title} — Confira na vitrine MECCARTPLACE. Divulgação de link de afiliado.`).trim().slice(0, 2200);
  const imageUrl = String(payload.imageUrl || '').trim().slice(0, 500);
  const hypothesis = String(payload.hypothesis || '').trim().slice(0, 240);
  const status = ['pending_review', 'approved', 'published', 'archived'].includes(payload.status) ? payload.status : 'pending_review';
  const scenes = Array.isArray(payload.scenes) && payload.scenes.length
    ? payload.scenes.slice(0, 5).map((s, idx) => ({
        time: String(s.time || `${idx * 5}–${(idx + 1) * 5}s`).slice(0, 20),
        screenText: String(s.screenText || storyHeadline).slice(0, 90),
        visual: String(s.visual || 'Destaque do produto na vitrine').slice(0, 140),
        voice: String(s.voice || '').slice(0, 200),
      }))
    : [
        { time: '0–5s', screenText: storyHeadline, visual: 'Zoom suave no produto', voice: 'Olha esse destaque da vitrine MECCARTPLACE.' },
        { time: '5–10s', screenText: priceLabel || 'Oferta verificada', visual: 'Detalhes e benefícios', voice: 'Conferido para você comprar com segurança.' },
        { time: '10–15s', screenText: storyCta, visual: 'Chamada para o link', voice: 'Acesse o link da campanha na vitrine.' },
      ];
  const dur = [7, 15, 30, 45].includes(Number(payload.durationSeconds)) ? Number(payload.durationSeconds) : 15;
  const trigKey = MARKETING_TRIGGERS[payload.triggerType] ? payload.triggerType : 'custo_beneficio';
  const trig = MARKETING_TRIGGERS[trigKey];
  const reelScript = {
    duration: `${dur}s`,
    durationSeconds: dur,
    triggerType: trigKey,
    triggerLabel: trig.label,
    triggerHook: String(payload.triggerHook || trig.hook).slice(0, 120),
    visualDirection: String(payload.visualDirection || trig.visualDirection).slice(0, 180),
    scenes,
    affiliateNotice: 'Divulgação de link de afiliado · MECCARTPLACE',
  };

  const existing = await db.prepare('SELECT id FROM ai_creatives WHERE id = ?').bind(id).first();
  if (existing?.id) {
    await db.prepare(
      'UPDATE ai_creatives SET updated_at = ?, product_id = ?, campaign_id = ?, format = ?, title = ?, price_label = ?, story_headline = ?, story_cta = ?, reel_script_json = ?, caption = ?, image_url = ?, hypothesis = ?, status = ? WHERE id = ?'
    ).bind(now, productId, campaignId, format, title, priceLabel, storyHeadline, storyCta, JSON.stringify(reelScript), caption, imageUrl, hypothesis, status, id).run();
  } else {
    await db.prepare(
      "INSERT INTO ai_creatives(id, created_at, updated_at, requester_id, product_id, campaign_id, format, title, price_label, price_verified_at, story_headline, story_cta, reel_script_json, caption, image_url, hypothesis, status) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)"
    ).bind(id, now, now, 'owner', productId, campaignId, format, title, priceLabel, priceLabel ? now : 0, storyHeadline, storyCta, JSON.stringify(reelScript), caption, imageUrl, hypothesis, status).run();
  }
  return { id, title, format, campaignId, status, savedAt: now };
}

function resolvePublicMediaUrl(env, origin, imageUrl) {
  const raw = String(imageUrl || '').trim();
  if (!raw) return '';
  if (/^https?:\/\//i.test(raw)) return raw;
  const base = String(env.SITE_URL || origin || 'https://meccartplace.pages.dev').replace(/\/+$/, '');
  return `${base}${raw.startsWith('/') ? raw : '/' + raw}`;
}

export async function testCreativePublication(env, payload = {}, origin = '') {
  const db = env.TRAFFIC_DB;
  if (!db) throw Error('Banco indisponível');
  await ensureTeam(db);
  const target = String(payload.target || 'instagram_story');
  const fullImageUrl = resolvePublicMediaUrl(env, origin, payload.imageUrl);
  const caption = String(payload.caption || '').trim();
  const headline = String(payload.storyHeadline || '').trim();
  const checks = [];

  checks.push({
    label: 'Imagem pública HTTPS (obrigatório na Meta Graph API)',
    ok: /^https:\/\/.+/i.test(fullImageUrl),
    detail: fullImageUrl ? fullImageUrl : 'Nenhuma imagem selecionada no criativo.',
  });
  checks.push({
    label: 'Headline do Story & CTA preenchidos',
    ok: headline.length >= 3,
    detail: headline ? `"${headline}"` : 'Headline vazia.',
  });
  checks.push({
    label: 'Legenda e aviso de afiliado',
    ok: caption.length > 0 && caption.length <= 2200,
    detail: `${caption.length}/2200 caracteres${/afiliad/i.test(caption) ? ' · Aviso de afiliado detectado' : ' · Recomenda-se incluir aviso de afiliado'}`,
  });

  let igConn = null;
  try {
    igConn = await db.prepare("SELECT status, account_name, access_token FROM social_connections WHERE id = 'instagram'").first();
  } catch {}

  let accountInfo = { connected: false, pageName: '', igId: '' };
  if (igConn?.status === 'connected' && igConn.access_token) {
    try {
      const pagesRes = await fetch(
        `https://graph.facebook.com/v21.0/me/accounts?fields=id,name,instagram_business_account&access_token=${encodeURIComponent(igConn.access_token)}`,
        { signal: AbortSignal.timeout(8000) }
      );
      const pages = await pagesRes.json().catch(() => ({}));
      const page = pages?.data?.find((x) => x.instagram_business_account?.id) || pages?.data?.[0];
      accountInfo = {
        connected: Boolean(page?.id),
        pageName: page?.name || igConn.account_name || 'Página conectada',
        igId: page?.instagram_business_account?.id || '',
      };
      checks.push({
        label: 'Token Meta / Instagram Business válido',
        ok: Boolean(page?.id),
        detail: page?.id
          ? `Página: ${accountInfo.pageName}${accountInfo.igId ? ` · IG Business ID: ${accountInfo.igId}` : ' (sem IG Business vinculado)'}`
          : pages?.error?.message || 'Token sem páginas vinculadas.',
      });
    } catch (e) {
      checks.push({ label: 'Token Meta / Instagram Business válido', ok: false, detail: 'Falha ao consultar Graph API.' });
    }
  } else {
    checks.push({
      label: 'Conexão Meta / Instagram (/admin/conexoes)',
      ok: false,
      detail: 'Não conectado ainda — o Modo Teste funciona normalmente, mas para Publicação Real conecte em /admin/conexoes.',
    });
  }

  const readyToPublish = checks.every((c) => c.ok);
  const payloadPreview = {
    mode: 'DRY_RUN_SIMULATION',
    target,
    endpoint: target === 'facebook_page' ? '/v21.0/{page-id}/photos' : '/v21.0/{ig-user-id}/media + /media_publish',
    media_type: target === 'instagram_story' ? 'STORIES' : 'IMAGE',
    image_url: fullImageUrl,
    caption: target === 'instagram_story' ? '(Story usa imagem 9:16 + sticker/link manual)' : caption,
  };

  await db.prepare(
    'INSERT INTO ai_logs(id, agent_id, created_at, status, title, detail, duration_ms) VALUES(?,?,?,?,?,?,?)'
  ).bind(
    crypto.randomUUID(),
    'copywriter',
    Date.now(),
    readyToPublish ? 'ok' : 'warning',
    'Teste de publicação (Simulação)',
    `Alvo: ${target} · ${checks.filter((c) => c.ok).length}/${checks.length} validações aprovadas.`,
    120
  ).run();

  return { readyToPublish, target, checks, accountInfo, payloadPreview };
}

export async function publishCreativeToSocial(env, payload = {}, origin = '') {
  const db = env.TRAFFIC_DB;
  if (!db) throw Error('Banco indisponível');
  await ensureTeam(db);
  await ensureMarketing(db);

  const target = String(payload.target || 'instagram_story');
  const fullImageUrl = resolvePublicMediaUrl(env, origin, payload.imageUrl);
  const caption = String(payload.caption || '').trim();
  if (!/^https?:\/\/.+/i.test(fullImageUrl)) {
    throw Error('O criativo precisa de uma imagem com URL pública válida.');
  }

  let ig = null;
  try {
    ig = await db.prepare("SELECT status, access_token FROM social_connections WHERE id = 'instagram'").first();
  } catch {}
  if (ig?.status !== 'connected' || !ig.access_token) {
    throw Error('Instagram/Meta não conectado. Conecte sua conta em /admin/conexoes antes de publicar de verdade.');
  }

  const pagesRes = await fetch(
    `https://graph.facebook.com/v21.0/me/accounts?fields=id,name,access_token,instagram_business_account&access_token=${encodeURIComponent(ig.access_token)}`,
    { signal: AbortSignal.timeout(8000) }
  );
  const pages = await pagesRes.json().catch(() => ({}));
  const page = pages?.data?.find((x) => x.instagram_business_account?.id) || pages?.data?.[0];
  const igId = page?.instagram_business_account?.id;

  const publishedTargets = [];
  const errors = [];

  const wantIgStory = target === 'instagram_story' || target === 'all';
  const wantIgFeed = target === 'instagram_feed' || target === 'all';
  const wantFb = target === 'facebook_page' || target === 'all';

  if ((wantIgStory || wantIgFeed) && !igId) {
    errors.push('Nenhuma conta Instagram Business vinculada à página do Facebook.');
  }

  if (wantIgStory && igId) {
    const mediaRes = await fetch(`https://graph.facebook.com/v21.0/${igId}/media`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ image_url: fullImageUrl, media_type: 'STORIES', access_token: ig.access_token }),
      signal: AbortSignal.timeout(12000),
    });
    const mediaJson = await mediaRes.json().catch(() => ({}));
    if (mediaJson.id) {
      const pubRes = await fetch(`https://graph.facebook.com/v21.0/${igId}/media_publish`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ creation_id: mediaJson.id, access_token: ig.access_token }),
        signal: AbortSignal.timeout(12000),
      });
      const pubJson = await pubRes.json().catch(() => ({}));
      if (pubRes.ok) publishedTargets.push('Instagram Story');
      else errors.push(`IG Story publish: ${pubJson?.error?.message || pubRes.status}`);
    } else {
      errors.push(`IG Story media: ${mediaJson?.error?.message || mediaRes.status}`);
    }
  }

  if (wantIgFeed && igId) {
    const mediaRes = await fetch(`https://graph.facebook.com/v21.0/${igId}/media`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ image_url: fullImageUrl, caption, access_token: ig.access_token }),
      signal: AbortSignal.timeout(12000),
    });
    const mediaJson = await mediaRes.json().catch(() => ({}));
    if (mediaJson.id) {
      const pubRes = await fetch(`https://graph.facebook.com/v21.0/${igId}/media_publish`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ creation_id: mediaJson.id, access_token: ig.access_token }),
        signal: AbortSignal.timeout(12000),
      });
      const pubJson = await pubRes.json().catch(() => ({}));
      if (pubRes.ok) publishedTargets.push('Instagram Feed');
      else errors.push(`IG Feed publish: ${pubJson?.error?.message || pubRes.status}`);
    } else {
      errors.push(`IG Feed media: ${mediaJson?.error?.message || mediaRes.status}`);
    }
  }

  if (wantFb) {
    if (page?.id && page?.access_token) {
      const fbRes = await fetch(`https://graph.facebook.com/v21.0/${page.id}/photos`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: fullImageUrl, caption, access_token: page.access_token }),
        signal: AbortSignal.timeout(12000),
      });
      const fbJson = await fbRes.json().catch(() => ({}));
      if (fbRes.ok) publishedTargets.push('Página do Facebook');
      else errors.push(`Facebook Page: ${fbJson?.error?.message || fbRes.status}`);
    } else {
      errors.push('Nenhuma Página do Facebook encontrada para publicar.');
    }
  }

  if (!publishedTargets.length) {
    throw Error(errors.join(' | ') || 'Não foi possível publicar em nenhum canal.');
  }

  const now = Date.now();
  if (payload.id) {
    await db.prepare("UPDATE ai_creatives SET status = 'published', updated_at = ? WHERE id = ?").bind(now, payload.id).run().catch(() => {});
  }
  const day = new Date(now).toISOString().slice(0, 10);
  await db.prepare(
    "INSERT INTO marketing_campaigns(id, name, channel, medium, status, date, caption, target, created, updated) VALUES(?, ?, 'instagram', 'social', 'active', ?, ?, ?, ?, ?)"
  ).bind(
    `pub-${now}`,
    String(payload.title || 'Publicação Sala Social').slice(0, 80),
    day,
    caption.slice(0, 500),
    String(payload.productId || 'story-room'),
    now,
    now
  ).run().catch(() => {});

  const socialNote = `Publicado em: ${publishedTargets.join(', ')}${errors.length ? ` (Avisos: ${errors.join('; ')})` : ''}.`;
  await db.prepare(
    'INSERT INTO ai_logs(id, agent_id, created_at, status, title, detail, duration_ms) VALUES(?,?,?,?,?,?,?)'
  ).bind(crypto.randomUUID(), 'copywriter', now, 'ok', 'Publicação na Sala Social', socialNote, 400).run();
  await postMessage(db, 'copywriter', 'owner', 'Publicação Social', socialNote);

  return { publishedTargets, errors, socialNote };
}

export async function reviewAgentUpdate(db, id, decision = 'approved', note = '') {
  if (!db || !id) return { ok: false };
  await ensureTeam(db);
  const status = decision === 'rejected' ? 'rejected' : 'approved';
  const now = Date.now();
  await db.prepare('UPDATE ai_proposals SET status = ? WHERE id = ?').bind(status, id).run().catch(() => {});
  await db.prepare(
    'INSERT INTO ai_logs(id, agent_id, created_at, status, title, detail, duration_ms) VALUES(?,?,?,?,?,?,?)'
  ).bind(
    crypto.randomUUID(),
    'owner',
    now,
    status === 'approved' ? 'ok' : 'warning',
    `Revisão humana: ${status}`,
    String(note || `Item ${id} marcado como ${status}.`).slice(0, 300),
    1
  ).run().catch(() => {});
  return { ok: true, id, status };
}

export async function scheduleCreativePublication(db, payload = {}, scheduledAtMs = 0) {
  if (!db) throw Error('Banco indisponível');
  await ensureTeam(db);
  const when = Number(scheduledAtMs);
  if (!Number.isFinite(when) || when < Date.now() - 60000) {
    throw Error('Informe uma data/hora futura válida para o agendamento.');
  }
  const id = 'pq-' + crypto.randomUUID().replaceAll('-', '').slice(0, 12);
  const target = String(payload.target || 'instagram_story');
  const title = String(payload.title || 'Publicação agendada').slice(0, 120);
  const creativeId = String(payload.id || '').slice(0, 80);
  await db.prepare(
    "INSERT INTO ai_publish_queue(id, created_at, scheduled_at, creative_id, title, target, payload_json, status, result_note) VALUES(?,?,?,?,?,?,?,'scheduled','')"
  ).bind(id, Date.now(), when, creativeId, title, target, JSON.stringify(payload)).run();
  return { id, title, target, scheduledAt: when };
}

export async function cancelScheduledPublication(db, id) {
  if (!db || !id) return false;
  await ensureTeam(db);
  const r = await db.prepare("DELETE FROM ai_publish_queue WHERE id = ? AND status = 'scheduled'").bind(id).run();
  return Boolean(r.meta.changes);
}

export async function processPublishQueue(env) {
  const db = env.TRAFFIC_DB;
  if (!db) return 0;
  await ensureTeam(db);
  const now = Date.now();
  const due = await db
    .prepare("SELECT * FROM ai_publish_queue WHERE status = 'scheduled' AND scheduled_at <= ? ORDER BY scheduled_at ASC LIMIT 2")
    .bind(now)
    .all();
  let processed = 0;
  for (const row of due.results || []) {
    try {
      const payload = JSON.parse(row.payload_json || '{}');
      const res = await publishCreativeToSocial(env, payload, env.SITE_URL || 'https://meccartplace.pages.dev');
      await db.prepare("UPDATE ai_publish_queue SET status = 'published', result_note = ? WHERE id = ?")
        .bind(String(res.socialNote || 'Publicado automaticamente').slice(0, 240), row.id).run();
    } catch (err) {
      await db.prepare("UPDATE ai_publish_queue SET status = 'error', result_note = ? WHERE id = ?")
        .bind(String(err?.message || 'Falha no agendamento').slice(0, 240), row.id).run();
    }
    processed++;
  }
  return processed;
}

export async function syncCreativeClickLearning(db) {
  if (!db) return 0;
  await ensureTeam(db);
  const minStart = Math.floor(Date.now() / 60000) - 10080;
  const topClicks = await db
    .prepare("SELECT target, SUM(total) AS clicks FROM traffic WHERE event = 'click' AND minute >= ? AND target != '' GROUP BY target HAVING clicks >= 3 ORDER BY clicks DESC LIMIT 5")
    .bind(minStart)
    .all()
    .catch(() => ({ results: [] }));
  let added = 0;
  for (const row of topClicks.results || []) {
    const cr = await db
      .prepare("SELECT id, title, story_headline, reel_script_json FROM ai_creatives WHERE (product_id = ? OR campaign_id = ?) AND status IN ('approved','published') ORDER BY updated_at DESC LIMIT 1")
      .bind(row.target, row.target)
      .first()
      .catch(() => null);
    if (!cr) continue;
    const exists = await db
      .prepare("SELECT id FROM ai_creative_benchmarks WHERE source = 'internal' AND title = ? LIMIT 1")
      .bind(cr.title)
      .first()
      .catch(() => null);
    if (exists?.id) continue;
    const rs = JSON.parse(cr.reel_script_json || '{}');
    await addCreativeBenchmark(db, {
      source: 'internal',
      title: cr.title,
      durationSeconds: rs.durationSeconds || 15,
      triggerType: rs.triggerType || 'custo_beneficio',
      winningHook: rs.triggerHook || cr.story_headline,
      notes: `Auto-aprendido com ${row.clicks} cliques reais na vitrine.`,
      score: Math.min(100, 20 + Number(row.clicks || 0)),
    });
    added++;
  }
  return added;
}

function slugify(txt) {
  return String(txt || 'guia')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64) || 'guia-ofertas';
}

export async function generateSeoGuide(env, productId = '') {
  const db = env.TRAFFIC_DB;
  if (!db) throw Error('Banco indisponível');
  await ensureTeam(db);
  const site = await readSite(db);
  const visible = site.products.filter((p) => p.visible);
  if (!visible.length) throw Error('Nenhum produto visível para gerar guia comparativo.');

  const main = visible.find((p) => p.id === productId) || visible[0];
  const peers = visible.filter((p) => p.id !== main.id && p.category === main.category).slice(0, 2);
  const group = [main, ...peers];
  if (group.length < 2) {
    for (const p of visible) {
      if (!group.some((x) => x.id === p.id)) group.push(p);
      if (group.length >= 3) break;
    }
  }

  let out = null;
  if (env.GEMINI_API_KEY) {
    try {
      out = await askGemini(
        env.GEMINI_API_KEY,
        'Você é a Beatriz (SEO) + Lívia (Curadoria) da MECCARTPLACE. Gere um guia comparativo e review SEO em português do Brasil para os produtos informados, sem inventar preços não fornecidos. Retorne JSON: {"title": string max 90, "summary": string max 220, "highlights": [string], "faq": [{"q": string, "a": string}]}.',
        JSON.stringify({ products: group.map((p) => ({ name: p.name, category: p.category, price: p.price || '', description: p.description })) })
      );
    } catch {}
  }

  const title = String(out?.title || `Guia Comparativo: ${main.name}${group[1] ? ` vs ${group[1].name}` : ''}`).slice(0, 110);
  const summary = String(out?.summary || `Análise objetiva de custo-benefício, diferenciais e links verificados para ${group.map((x) => x.name).join(', ')}.`).slice(0, 260);
  const highlights = Array.isArray(out?.highlights) && out.highlights.length
    ? out.highlights.slice(0, 5)
    : group.map((x) => `${x.name}: ${x.description || x.category}`);
  const faq = Array.isArray(out?.faq) && out.faq.length
    ? out.faq.slice(0, 4)
    : [
        { q: `Vale a pena escolher ${main.name}?`, a: `${main.name} se destaca na categoria ${main.category} pela curadoria e verificação de oferta na MECCARTPLACE.` },
        { q: 'Os links da vitrine são verificados?', a: 'Sim, monitoramos disponibilidade e preços com divulgação transparente de afiliado.' },
      ];

  const rowsHtml = group.map((x) => `<tr><td><strong>${x.name}</strong></td><td>${x.category}</td><td>${x.price || 'Consultar na oferta'}</td><td><a href="/?mc_campaign=seo-guia#prod-${encodeURIComponent(x.id)}">Ver na vitrine ↗</a></td></tr>`).join('');
  const bodyHtml = `<section><h2>Destaques da Curadoria</h2><ul>${highlights.map((h) => `<li>${String(h)}</li>`).join('')}</ul></section><section><h2>Tabela Comparativa</h2><table><thead><tr><th>Produto</th><th>Categoria</th><th>Preço</th><th>Oferta</th></tr></thead><tbody>${rowsHtml}</tbody></table></section>`;

  const slug = slugify(title);
  const id = 'sg-' + crypto.randomUUID().replaceAll('-', '').slice(0, 12);
  const now = Date.now();
  await db.prepare(
    'INSERT INTO seo_guides(id, slug, title, summary, body_html, product_ids_json, faq_json, updated_at) VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(slug) DO UPDATE SET title=excluded.title, summary=excluded.summary, body_html=excluded.body_html, product_ids_json=excluded.product_ids_json, faq_json=excluded.faq_json, updated_at=excluded.updated_at'
  ).bind(id, slug, title, summary, bodyHtml, JSON.stringify(group.map((x) => x.id)), JSON.stringify(faq), now).run();

  return { id, slug, title };
}

export async function loadEpcMetrics(db) {
  if (!db) return { totalClicks: 0, totalIncomeCents: 0, overallEpcCents: 0, channels: [] };
  const minStart = Math.floor(Date.now() / 60000) - 43200; // 30 days
  const [clickRow, finRow, campRows] = await Promise.all([
    db.prepare("SELECT SUM(total) AS clicks FROM traffic WHERE event = 'click' AND minute >= ?").bind(minStart).first().catch(() => ({ clicks: 0 })),
    db.prepare("SELECT SUM(amount) AS total FROM finance_entries WHERE kind = 'income' AND status != 'cancelled'").first().catch(() => ({ total: 0 })),
    db.prepare("SELECT m.campaign, SUM(m.total) AS clicks, c.channel FROM marketing_metrics m LEFT JOIN marketing_campaigns c ON c.id = m.campaign WHERE m.event = 'click' GROUP BY m.campaign ORDER BY clicks DESC LIMIT 12").all().catch(() => ({ results: [] })),
  ]);
  const totalClicks = Number(clickRow?.clicks || 0);
  const totalIncomeCents = Number(finRow?.total || 0);
  const overallEpcCents = totalClicks > 0 ? Math.round(totalIncomeCents / totalClicks) : 0;
  const byChannel = new Map();
  for (const r of campRows.results || []) {
    const ch = r.channel || 'instagram';
    byChannel.set(ch, (byChannel.get(ch) || 0) + Number(r.clicks || 0));
  }
  const channels = [...byChannel.entries()].map(([channel, clicks]) => ({
    channel,
    clicks,
    estEpcCents: totalClicks > 0 ? overallEpcCents : 0,
  }));
  return { totalClicks, totalIncomeCents, overallEpcCents, channels };
}
