import { readSite, validSite } from './site.js';
import { cleanSite, ensureAudit } from './security.js';
import { mediaExists, ensureMedia, isWebp, MAX_BYTES, MEDIA_LIMIT, MEDIA_PATH } from './media.js';
import { collect } from './intelligence.js';
import { ensureMarketing } from './marketing.js';
import { approvedGallery } from './offers.js';
import { searchPublicGallery } from './public-gallery.js';
import { decisionMemory, ensureDecisionMemory, measureDecisionMemory, recentDecisionEvidence } from './decision-memory.js';
import { today } from '../assets/finance-model.js';

export const AGENT_DEFS = [
  {
    id:'ceo',
    name:'CEO',
    role:'Revisão executiva do Conselho',
    description:'Analisa decisões antigas e novas, registra riscos e indica próximos passos.',
    interval:5,
  },
  {
    id: 'researcher',
    name: 'Pesquisadora',
    role: 'Curadoria e tendências',
    description: 'Analisa cliques, categorias e lacunas do catálogo para sugerir novos produtos e melhorias.',
    interval: 360,
  },
  {
    id: 'copywriter',
    name: 'Redatora & Social',
    role: 'Marketing e ofertas',
    description: 'Cria campanhas e distribui as ofertas e fotos aprovadas para Marketing e redes conectadas.',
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
const COUNCIL_VOTERS = ['researcher', 'producthunter', 'priceintel', 'analyst', 'publisher'];
const CONSENSUS_REQUIRED = 3;
const UNANIMOUS_REQUIRED = COUNCIL_VOTERS.length;
const isPhotoProposal = kind => kind === 'update_image' || kind === 'add_gallery_images';
export async function ensureTeam(db) {
  if (!db) throw Error('Banco indisponível');
  await ensureDecisionMemory(db);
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
    db.prepare('CREATE TABLE IF NOT EXISTS ai_gallery_searches (product_id TEXT PRIMARY KEY, affiliate_link TEXT NOT NULL, checked_at INTEGER NOT NULL)'),
    db.prepare('CREATE TABLE IF NOT EXISTS ai_ceo_reviews (proposal_id TEXT PRIMARY KEY, decision_status TEXT NOT NULL, reviewed_at INTEGER NOT NULL, verdict TEXT NOT NULL, summary TEXT NOT NULL, recommendation TEXT NOT NULL)'),
    db.prepare('CREATE TABLE IF NOT EXISTS ai_agent_leases (id TEXT PRIMARY KEY, owner TEXT NOT NULL, expires INTEGER NOT NULL)'),
    ...AGENT_DEFS.map((a) =>
      db
        .prepare('INSERT OR IGNORE INTO ai_agents(id, name, role, description, enabled, interval_minutes) VALUES(?,?,?,?,1,?)')
        .bind(a.id, a.name, a.role, a.description, a.interval)
    ),
  ]);
  const { results: columns } = await db.prepare('PRAGMA table_info(ai_logs)').all();
  if (!columns.some(column => column.name === 'duration_ms')) {
    try {
      await db.prepare('ALTER TABLE ai_logs ADD COLUMN duration_ms INTEGER NOT NULL DEFAULT 0').run();
    } catch (error) {
      if (!/duplicate column name/i.test(String(error))) throw error;
    }
  }
}

export async function teamStatus(db) {
  await ensureTeam(db);
  const [agents, logs, proposals, messages] = await Promise.all([
    db.prepare('SELECT * FROM ai_agents ORDER BY rowid').all(),
    db.prepare('SELECT id, agent_id, created_at, status, title, detail, duration_ms FROM ai_logs ORDER BY created_at DESC LIMIT 60').all(),
    db.prepare('SELECT p.*, r.verdict AS ceo_verdict, r.summary AS ceo_summary, r.recommendation AS ceo_recommendation FROM ai_proposals p LEFT JOIN ai_ceo_reviews r ON r.proposal_id=p.id AND r.decision_status=p.status ORDER BY p.created_at DESC LIMIT 12').all(),
    db.prepare('SELECT * FROM ai_messages ORDER BY created_at DESC LIMIT 24').all(),
  ]);
  const memories=await decisionMemory(db,proposals.results.filter(p=>p.status==='applied').map(p=>p.id));
  return {
    agents: agents.results,
    logs: logs.results,
    proposals: proposals.results.map((p) => ({
      ...p,
      payload: JSON.parse(p.payload_json || '{}'),
      votes: JSON.parse(p.votes_json || '{}'),
      memory: memories.get(p.id) || null,
    })),
    messages: messages.results,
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

async function downloadAndStoreMedia(db, rawUrl, name, {strict=false}={}) {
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
      ...(strict?{redirect:'error'}:{}),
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
      signal: AbortSignal.timeout(8000),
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

async function inspectOffers(products) {
  const results = [];
  for (let start = 0; start < products.length; start += 3) {
    const group = products.slice(start, start + 3);
    results.push(...await Promise.all(group.map(async product => ({
      product,
      info: await inspectProductOffer(product.link),
    }))));
  }
  return results;
}

async function distributePhoto(env, product, imageUrl, revision, publish = false) {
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

  let socialNote = 'Campanha planejada salva em Marketing para revisão.';
  if (publish) try {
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

async function recordCouncilVote(db, propId, voterId, vote) {
  for (let attempt = 0; attempt < COUNCIL_VOTERS.length; attempt++) {
    const row = await db.prepare('SELECT * FROM ai_proposals WHERE id=?').bind(propId).first();
    if (!row || row.status !== 'voting') return;
    const votes = JSON.parse(row.votes_json || '{}');
    if (votes[voterId]) return;
    votes[voterId] = vote;
    const all = Object.values(votes);
    const count = all.filter(v => v.approve).length;
    const rejected = all.length-count;
    const photo = isPhotoProposal(row.kind);
    const required = photo ? UNANIMOUS_REQUIRED : CONSENSUS_REQUIRED;
    const status = rejected >= (photo ? 1 : CONSENSUS_REQUIRED) ? 'rejected' : count >= required ? 'approved' : 'voting';
    const detail = `Conselho: ${count}/${required} votos favoráveis · ${rejected} contrários.`;
    const update = await db.prepare("UPDATE ai_proposals SET votes_json=?, status=?, detail=? WHERE id=? AND status='voting' AND votes_json=?")
      .bind(JSON.stringify(votes),status,detail,propId,row.votes_json).run();
    if (update.meta.changes) {
      await postMessage(db,voterId,row.author_id || 'siteeditor',photo ? 'Conselho Unânime de Fotos' : 'Votação de Catálogo',
        `${vote.approve ? 'Aprovo' : 'Não aprovo'} "${row.title}": ${vote.reason}`,propId);
      return;
    }
  }
}

async function requestCouncilVote(env, row, voterId) {
  const def = AGENT_DEFS.find(agent => agent.id === voterId);
  const photo = isPhotoProposal(row.kind);
  const decision = await askGemini(env.GEMINI_API_KEY,
    `Você é ${def.name} (${def.role}) no ${photo ? 'Conselho Unânime de Fotos' : 'Conselho de Catálogo'} da MECCARTPLACE. Avalie a proposta do ponto de vista da sua função. Retorne JSON: {"approve": boolean, "reason": string curta}.`,
    JSON.stringify({kind:row.kind,title:row.title,payload:JSON.parse(row.payload_json || '{}')}));
  if (typeof decision?.approve !== 'boolean') throw Error('Voto inválido');
  return {approve:decision.approve,reason:String(decision.reason || '').slice(0,140),at:Date.now()};
}

async function conveneCouncilAndApply(env, propId) {
  const db = env.TRAFFIC_DB;
  let prop = await db.prepare('SELECT * FROM ai_proposals WHERE id=?').bind(propId).first();
  if (env.GEMINI_API_KEY && prop?.status === 'voting') {
    const votes = JSON.parse(prop.votes_json || '{}');
    const pending = COUNCIL_VOTERS.filter(id => !votes[id]);
    for (let offset = 0; offset < pending.length && prop.status === 'voting'; offset += 3) {
      const group = pending.slice(offset,offset+3);
      const decisions = await Promise.allSettled(group.map(id => requestCouncilVote(env,prop,id)));
      for (const [index, decision] of decisions.entries()) {
        if (decision.status === 'fulfilled') await recordCouncilVote(db,propId,group[index],decision.value);
      }
      prop = await db.prepare('SELECT * FROM ai_proposals WHERE id=?').bind(propId).first();
    }
  }
  const applied = await applyApprovedProposals(db,env,propId);
  prop = await db.prepare('SELECT status, detail FROM ai_proposals WHERE id=?').bind(propId).first();
  return { applied, status:prop?.status || 'voting', detail:prop?.detail || '' };
}

async function applyApprovedProposals(db, env = null, propId = null) {
  const { results } = await db.prepare("SELECT * FROM ai_proposals WHERE status = 'approved' AND kind IN ('update_image','add_gallery_images','create_product') AND (? IS NULL OR id=?) ORDER BY created_at ASC LIMIT 3").bind(propId,propId).all();
  let appliedCount = 0;
  for (const row of results) {
    const site = await readSite(db);
    const payload = JSON.parse(row.payload_json || '{}');
    let nextSite = null;

    if (row.kind === 'update_image' && payload.imageUrl) {
      const field = payload.target === 'banner' || payload.target === 'featuredImage' ? payload.target : null;
      const product = site.products.find(p => p.id === payload.productId && p.visible);
      const currentImage = field ? site.fields[field] : product?.image;
      if (currentImage === payload.imageUrl) {
        await db.prepare("UPDATE ai_proposals SET status='unchanged', detail=? WHERE id=? AND status='approved'")
          .bind('A imagem já está em uso. Nenhuma nova versão foi gerada.',row.id).run();
        continue;
      }
      if (field) {
        nextSite = { ...site, fields: { ...site.fields, [field]: payload.imageUrl } };
      } else if (product) {
        nextSite = {
          ...site,
          products: site.products.map(p => p.id === product.id ? { ...p, image: payload.imageUrl } : p),
        };
      }
    } else if (row.kind === 'add_gallery_images' && Array.isArray(payload.imageUrls)) {
      const product = site.products.find(p=>p.id===payload.productId && p.visible && p.link===payload.sourceLink);
      if (product && payload.imageUrls.every(url=>typeof url==='string' && (MEDIA_PATH.test(url)||/^https:\/\/http2\.mlstatic\.com(?:\.br)?\/[A-Za-z0-9._/-]+$/.test(url)))) {
        const previous = product.images || [];
        const additions = [...new Set(payload.imageUrls)].filter(url=>url!==product.image && !previous.includes(url)).slice(0,6-previous.length);
        if (!additions.length) {
          await db.prepare("UPDATE ai_proposals SET status='unchanged', detail=? WHERE id=? AND status='approved'")
            .bind('A galeria já contém as fotos ou atingiu o limite. Nenhuma versão foi gerada.',row.id).run();
          continue;
        }
        nextSite = {...site,products:site.products.map(p=>p.id===product.id ? {...p,images:[...previous,...additions]} : p)};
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
    const [res] = await db.batch([
      db.prepare("INSERT OR IGNORE INTO site_versions (revision, content) SELECT ?, ? WHERE COALESCE((SELECT MAX(revision) FROM site_versions), 0) = ? AND EXISTS (SELECT 1 FROM ai_proposals WHERE id=? AND status='approved')")
        .bind(site.revision + 1, JSON.stringify({fields,products}), site.revision, row.id),
      db.prepare("UPDATE ai_proposals SET status='applied', detail=? WHERE id=? AND status='approved' AND changes()=1")
        .bind(`Publicada na Versão ${site.revision + 1} após consenso do time.`,row.id),
    ]);
    if (res.meta.changes) {
      appliedCount++;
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

async function reviewCouncil(env) {
  const db=env.TRAFFIC_DB;
  await measureDecisionMemory(db);
  const {results}=await db.prepare(
    `SELECT p.id,p.kind,p.title,p.status,p.detail,p.votes_json FROM ai_proposals p
     LEFT JOIN ai_ceo_reviews r ON r.proposal_id=p.id AND r.decision_status=p.status
     LEFT JOIN ai_decision_observations m ON m.proposal_id=p.id
     WHERE (r.proposal_id IS NULL OR r.reviewed_at<m.measured_at)
       AND (p.status IN ('applied','rejected','unchanged') OR (p.kind='council_decision' AND p.status='approved'))
     ORDER BY p.created_at,p.id LIMIT 8`
  ).all();
  if(!results.length)return {status:'ok',title:'Pareceres do CEO em dia',detail:'Nenhuma decisão concluída aguarda análise.'};
  const [measurements,history]=await Promise.all([
    decisionMemory(db,results.filter(row=>row.status==='applied').map(row=>row.id)),
    recentDecisionEvidence(db),
  ]);
  const out=await askGemini(env.GEMINI_API_KEY,
    'Você é o CEO revisor do Conselho. Avalie cada decisão de acordo com as evidências e com a memória de decisões anteriores. Separe votos, publicação e resultados observados. A métrica é cliques no produto por 100 visualizações da vitrine, não vendas nem pessoas únicas. Pouco tráfego, janelas incompletas ou revisões sobrepostas não permitem recomendar a repetição com base em desempenho. Associação não prova causalidade. Retorne JSON {"reviews":[{"id":string,"verdict":"aligned"|"attention","summary":string,"recommendation":string}]} com uma entrada por id.',
    JSON.stringify({decisions:results.map(({votes_json,...row})=>({...row,votes:JSON.parse(votes_json||'{}'),measurement:measurements.get(row.id)||null})),history}));
  const entries=Array.isArray(out?.reviews)?out.reviews:[];
  const now=Date.now();
  const statements=[];
  for(const row of results){
    const item=entries.find(r=>r?.id===row.id);
    if(!item || !['aligned','attention'].includes(item.verdict) || typeof item.summary!=='string' || !item.summary.trim() || typeof item.recommendation!=='string' || !item.recommendation.trim())continue;
    statements.push(db.prepare(
      `INSERT INTO ai_ceo_reviews(proposal_id,decision_status,reviewed_at,verdict,summary,recommendation)
       SELECT ?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM ai_proposals WHERE id=? AND status=?)
       ON CONFLICT(proposal_id) DO UPDATE SET decision_status=excluded.decision_status,reviewed_at=excluded.reviewed_at,
       verdict=excluded.verdict,summary=excluded.summary,recommendation=excluded.recommendation
       WHERE ai_ceo_reviews.decision_status<>excluded.decision_status
          OR ai_ceo_reviews.reviewed_at<(SELECT measured_at FROM ai_decision_observations WHERE proposal_id=excluded.proposal_id)`
    ).bind(row.id,row.status,now,item.verdict,item.summary.trim().slice(0,600),item.recommendation.trim().slice(0,600),row.id,row.status));
  }
  const saved=statements.length?(await db.batch(statements)).filter(r=>r.meta.changes).length:0;
  return {status:saved===results.length?'ok':'warning',title:`${saved} parecer(es) do CEO registrado(s)`,detail:saved===results.length?'Decisões analisadas. Os próximos itens serão revisados na próxima rodada.':'Itens sem parecer válido continuam na fila.'};
}

async function researchGallery(env,site) {
  const db=env.TRAFFIC_DB;
  const candidates=site.products.filter(p=>p.visible&&(p.images||[]).length<6);
  if(!candidates.length)return {status:'ok',title:'Galerias completas',detail:'Nenhum produto visível tem espaço para fotos adicionais.'};
  const [history, pending]=await Promise.all([
    db.prepare("SELECT product_id,affiliate_link,checked_at FROM ai_gallery_searches").all(),
    db.prepare("SELECT id FROM ai_proposals WHERE kind='add_gallery_images' AND status IN ('voting','approved') LIMIT 1").first(),
  ]);
  if(pending)return {status:'warning',title:'Galeria em análise',detail:'A proposta anterior está com o Conselho.'};
  const recent=new Map(history.results.map(row=>[row.product_id,row]));
  const due=candidates.filter(product=>{
    const last=recent.get(product.id);
    return !last || last.affiliate_link!==product.link || Date.now()-last.checked_at>=21600000;
  });
  if(!due.length)return {status:'ok',title:'Pesquisa de fotos em dia',detail:'Os produtos elegíveis já foram consultados nas últimas seis horas.'};
  let matched=0;
  for(const product of due.slice(0,2)){
    const started=Date.now();
    const acquired=await db.prepare(
      `INSERT INTO ai_gallery_searches(product_id,affiliate_link,checked_at) VALUES(?,?,?)
       ON CONFLICT(product_id) DO UPDATE SET affiliate_link=excluded.affiliate_link,checked_at=excluded.checked_at
       WHERE ai_gallery_searches.affiliate_link<>excluded.affiliate_link OR ai_gallery_searches.checked_at <= ?`
    ).bind(product.id,product.link,started,started-21600000).run();
    if(!acquired.meta.changes)continue;
    let urls=await searchPublicGallery(product);
    if(!urls.length){
      try{urls=await approvedGallery(env,product)||[]}
      catch(error){if(!/^OAUTH_|^MELI_API_HTTP_(401|403|429)$/.test(error?.message||''))throw error}
    }
    if(!urls.length)continue;
    matched++;
    const known=new Set([product.image,...(product.images||[])]);
    const imageUrls=[];
    for(const url of urls){
      if(known.has(url))continue;
      const saved=await downloadAndStoreMedia(db,url,product.name,{strict:true});
      const image=saved?.stored?saved.path:url;
      if(known.has(image))continue;
      known.add(image);imageUrls.push(image);
      if(imageUrls.length>=Math.min(3,6-(product.images||[]).length))break;
    }
    if(!imageUrls.length)continue;
    const propId='prop-'+crypto.randomUUID().replaceAll('-','').slice(0,16);
    const title=('Fotos adicionais · '+product.name).slice(0,120);
    await db.prepare("INSERT INTO ai_proposals(id,created_at,author_id,kind,title,payload_json,status,detail) VALUES(?,?,'producthunter','add_gallery_images',?,?,'voting',?)")
      .bind(propId,Date.now(),title,JSON.stringify({productId:product.id,sourceLink:product.link,imageUrls}),'Fotos do mesmo anúncio, aguardando 5 votos.').run();
    const council=await conveneCouncilAndApply(env,propId);
    return {status:council.status==='applied'?'ok':'warning',title,detail:council.detail};
  }
  return matched
    ? {status:'ok',title:'Nenhuma foto adicional inédita',detail:'Os anúncios verificados não retornaram novas fotos compatíveis.'}
    : {status:'warning',title:'Nenhum anúncio confirmado para a galeria',detail:'Os links consultados não expuseram dados suficientes para confirmar as fotos do produto.'};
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

  if(id==='ceo')return reviewCouncil(env);
  const needsMetrics = ['researcher', 'analyst', 'partnerhunter'].includes(id);
  const [site, snapshot] = await Promise.all([
    id === 'analyst' ? null : readSite(db),
    needsMetrics ? collect(env) : null,
  ]);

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
    return {
      status: 'ok',
      title: 'Campanha criada automaticamente',
      detail: `Rascunho planejado para "${target.name}" salvo em Marketing (${String(out.campaignName || '').slice(0, 60)}).`,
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
    const candidates = site.products.filter(p => p.visible && !p.image.startsWith('/media/'));
    if (!candidates.length) {
      return researchGallery(env,site);
    }
    const pendingCount = (await db.prepare("SELECT COUNT(*) AS total FROM ai_proposals WHERE status = 'voting' AND kind IN ('update_image','add_gallery_images','create_product')").first())?.total || 0;
    if (pendingCount) {
      return {status:'warning',title:'Conselho com propostas pendentes',detail:'A fila atual será analisada antes de criar outra proposta de foto.'};
    }
    const last = await db.prepare("SELECT detail FROM ai_logs WHERE agent_id='producthunter' AND title='Pesquisa de fotos' ORDER BY created_at DESC LIMIT 1").first();
    const index = last ? candidates.findIndex(p=>last.detail.startsWith(p.id+' · ')) : -1;
    const candidateProd = candidates[(index+1)%candidates.length];
    const ogImage = await fetchProductOgImage(candidateProd.link);

    let chosenUrl = '';
    let chosenProdId = candidateProd.id;
    let title = '';
    let note = '';

    if (ogImage) {
      const saved = await downloadAndStoreMedia(db, ogImage, candidateProd.name);
      if (saved?.stored) {
        chosenUrl = saved.path;
        title = `Foto real baixada para ${candidateProd.name}`.slice(0, 120);
        note = `Baixei a foto oficial do produto "${candidateProd.name}" para a biblioteca (${saved.path}) e enviei ao Conselho Unânime.`;
      }
    }

    if (!chosenUrl) {
      const [mediaList,recentRecs] = await Promise.all([
        listLibraryMedia(db),
        db.prepare("SELECT from_agent, message FROM ai_messages WHERE to_agent = 'producthunter' ORDER BY created_at DESC LIMIT 3").all(),
      ]);
      const out = await askGemini(
        env.GEMINI_API_KEY,
        'Você é o Caio (Product Hunter) da MECCARTPLACE. Leia as recomendações recentes dos colegas, os produtos do catálogo e as imagens da biblioteca (mediaList). Escolha um produto que precise de foto melhor e informe um path da mediaList ou uma URL pública válida do Unsplash (https://images.unsplash.com/photo-...) para download e otimização em WebP. Retorne JSON: {"proposePhoto": boolean, "productId": string, "imageUrl": string, "title": string curta, "note": string clara max 300 chars}.',
        JSON.stringify({
          colleagueMessages: recentRecs.results,
          mediaList,
          products: site.products.map((p) => ({ id: p.id, name: p.name, category: p.category, image: p.image, visible: p.visible })),
        })
      );
      note = String(out.note || `Analisei ${site.products.filter((p) => p.visible).length} produtos e alinhei oportunidades com a Sofia.`).slice(0, 500);
      if (out.proposePhoto && out.productId && out.imageUrl) {
        chosenProdId = out.productId;
        title = String(out.title || 'Atualização de foto pesquisada por Caio').slice(0, 120);
        if (mediaList.some((m) => m.path === out.imageUrl)) {
          chosenUrl = out.imageUrl;
        } else if (/^https:\/\/(images\.unsplash\.com|http2\.mlstatic\.com|http2\.mlstatic\.com\.br)\//i.test(out.imageUrl)) {
          const prodName = site.products.find((p) => p.id === chosenProdId)?.name || 'Produto';
          const saved = await downloadAndStoreMedia(db, out.imageUrl, prodName);
          if (saved?.stored) chosenUrl = saved.path;
        }
      }
    }

    const selected = candidates.find(p => p.id === chosenProdId);
    if (selected && chosenUrl && chosenUrl !== selected.image && chosenUrl.startsWith('/media/')) {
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
      title: 'Pesquisa de fotos',
      detail: candidateProd.id+' · '+note,
    };
  }

  if (id === 'priceintel') {
    const visible = site.products.filter((p) => p.visible).slice(0, 4);
    const checks = [];
    let unavailable = 0;
    for (const { product: prod, info } of await inspectOffers(visible)) {
      if (info.ok) {
        if (!info.available) unavailable++;
        checks.push(`${prod.name}: ${info.available ? (info.price ? 'R$ ' + info.price : 'disponível') : 'indisponível'}`);
      }
    }
    const detail = checks.length
      ? `Links verificados (${checks.length}): ${checks.join(' · ')}.`
      : 'A fonte consultada não retornou preço ou disponibilidade verificável.';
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
      status: unavailable || checks.length < visible.length || !visible.length ? 'warning' : 'ok',
      title: checks.length ? `${checks.length}/${visible.length} ofertas conferidas` : 'Nenhuma oferta verificada',
      detail: detail.slice(0, 800),
    };
  }

  if (id === 'siteeditor') {
    if (!validSite(site) || !(await mediaExists(db, site))) {
      return { status: 'warning', title: 'Edição adiada', detail: 'O catálogo atual possui campos ou mídias inválidas.' };
    }

    const pending = await db.prepare("SELECT id FROM ai_proposals WHERE status='voting' AND kind IN ('update_image','add_gallery_images','create_product') ORDER BY created_at ASC LIMIT 1").first();
    if (pending) {
      const council = await conveneCouncilAndApply(env,pending.id);
      return {status:council.status === 'voting' ? 'warning' : 'ok',title:'Votação pendente revisada',detail:council.detail};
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

async function executeAndLog(env, id, source, now) {
  const db = env.TRAFFIC_DB;
  let result;
  try {
    result = await executeAgent(env, id);
  } catch (err) {
    result = {
      status: 'error',
      title: 'Falha na execução',
      detail: String(err?.message || 'Erro inesperado ao consultar a IA.').slice(0, 300),
    };
  }
  const summary = `${result.title} (${source === 'scheduled' ? 'automático' : 'manual'})`;
  await db.batch([
    db.prepare('UPDATE ai_agents SET last_run = ?, status = ?, last_summary = ? WHERE id = ?').bind(now, result.status, summary, id),
    db.prepare('INSERT INTO ai_logs(id, agent_id, created_at, status, title, detail, duration_ms) VALUES(?,?,?,?,?,?,?)').bind(crypto.randomUUID(), id, now, result.status, result.title, result.detail, Math.max(1, Date.now() - now)),
    db.prepare('DELETE FROM ai_logs WHERE id NOT IN (SELECT id FROM ai_logs ORDER BY created_at DESC LIMIT 80)'),
  ]);
  return result;
}

async function runReadyAgent(env, id, source) {
  const db = env.TRAFFIC_DB;
  const now = Date.now();
  const owner = crypto.randomUUID();
  const lease = await db.prepare(
    `INSERT INTO ai_agent_leases(id,owner,expires) VALUES(?,?,?)
     ON CONFLICT(id) DO UPDATE SET owner=excluded.owner, expires=excluded.expires
     WHERE ai_agent_leases.expires<=?`
  ).bind(id, owner, now + 900000, now).run();
  if (!lease.meta.changes) return { status: 'busy', title: 'Agente já em execução' };
  try {
    if (source === 'scheduled') {
      const row = await db.prepare('SELECT enabled, last_run, interval_minutes FROM ai_agents WHERE id=?').bind(id).first();
      if (!row?.enabled || (row.last_run && now-row.last_run < row.interval_minutes*60000))
        return { status: 'skipped', title: 'Agente fora da janela de execução' };
    }
    return await executeAndLog(env,id,source,now);
  } finally {
    await db.prepare('DELETE FROM ai_agent_leases WHERE id=? AND owner=?').bind(id,owner).run();
  }
}

export async function runAgent(env, id, source = 'manual') {
  if (!AGENT_DEFS.some(agent => agent.id === id)) return null;
  await ensureTeam(env.TRAFFIC_DB);
  return runReadyAgent(env,id,source);
}

export async function runTeamRound(env, source = 'manual') {
  const db = env.TRAFFIC_DB;
  await ensureTeam(db);
  const {results} = await db.prepare('SELECT id, last_run, interval_minutes FROM ai_agents WHERE enabled=1').all();
  const now = Date.now();
  const eligible = new Set(results.filter(row => source === 'manual' || !row.last_run || now-row.last_run >= row.interval_minutes*60000).map(row => row.id));
  const outcomes = [];
  async function run(id) {
    if (!eligible.has(id)) return;
    try {
      outcomes.push({id,...await runReadyAgent(env,id,source)});
    } catch {
      outcomes.push({id,status:'error',title:'Falha ao registrar a execução'});
    }
  }
  const partners = run('partnerhunter');
  const prices = run('priceintel');
  const photos = run('researcher').then(() => run('producthunter'));
  await Promise.all([prices,photos]);
  await run('siteeditor');
  await Promise.all([run('publisher'),run('copywriter'),partners]);
  await Promise.all([run('analyst'),run('ceo')]);
  return outcomes;
}

export async function tickTeam(env) {
  return runTeamRound(env,'scheduled');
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

  if (id === 'producthunter' && task === 'research_gallery') {
    if(!env.GEMINI_API_KEY)return {status:'blocked',title:'Conselho sem credencial de IA',detail:'A revisão das fotos depende da configuração do Conselho.'};
    return researchGallery(env,site);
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
      if (!saved?.stored || saved.path === prod.image) continue;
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
    let checked = 0;
    for (const { product: prod, info } of await inspectOffers(visible)) {
      if (info.ok) {
        if (!info.available) unavailable++;
        checked++;
        lines.push(`${prod.name}: ${info.available ? (info.price ? 'R$ ' + info.price : 'ativo') : 'indisponível'}`);
      } else {
        lines.push(`${prod.name}: sem resposta`);
      }
    }
    const detail = lines.join(' · ') || 'Nenhum produto visível.';
    await postMessage(db, 'priceintel', 'siteeditor', 'Auditoria Completa de Links', detail);
    const res = {
      status: unavailable || checked < visible.length || !visible.length ? 'warning' : 'ok',
      title: `${checked}/${visible.length} links conferidos${unavailable ? ' · '+unavailable+' com alerta' : ''}`,
      detail: detail.slice(0, 800),
    };
    await db.prepare('INSERT INTO ai_logs(id, agent_id, created_at, status, title, detail, duration_ms) VALUES(?,?,?,?,?,?,?)')
      .bind(crypto.randomUUID(), id, Date.now(), res.status, res.title, res.detail, Math.max(1, Date.now() - startedAt)).run();
    return res;
  }

  if (id === 'siteeditor' && task === 'convene_council') {
    const pending = await db.prepare("SELECT id FROM ai_proposals WHERE status = 'voting' AND kind IN ('update_image','add_gallery_images','create_product') ORDER BY created_at ASC LIMIT 3").all();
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
    await distributePhoto(env, target, target.image, site.revision, true);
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
