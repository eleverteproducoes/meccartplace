import { createCreativeDemand, enqueueCreativeRequest, ensureTeam } from './ai-team.js';
import { readSite } from './site.js';
import { today } from '../assets/finance-model.js';

export const socialRoles = {
  researcher: ['Pautas e tendências', 'Transforma sinais da vitrine em pautas para Stories e Reels.', '/admin/recomendacoes', 'Ver recomendações'],
  copywriter: ['Responsável pela marca', 'Maya cuida do tom de voz, da coerência entre canais e do calendário. Prepara criativos e respostas para revisão.', '/admin/criativos', 'Abrir Estúdio da Maya'],
  producthunter: ['Produto e imagem', 'Encaminha produtos e fotos para a produção de mídia.', '/admin/editor#midias', 'Abrir biblioteca de imagens'],
  priceintel: ['Preços e ofertas', 'Confere as condições que podem ser citadas na mídia.', '/admin/ofertas', 'Ver ofertas conferidas'],
  analyst: ['Resultados e experimentos', 'Acompanha métricas das campanhas e propõe variações.', '/admin/marketing#desempenho', 'Ver desempenho'],
  siteeditor: ['Destino do anúncio', 'Confere a página da vitrine para a qual a campanha direciona.', '/admin/editor#catalogo', 'Abrir catálogo'],
  publisher: ['Revisão editorial final', 'Helena confere o tom, as informações e o material antes da entrega para envio manual.', '/admin/publicacao', 'Abrir Sala de Publicação'],
  partnerhunter: ['Canais e parceiros', 'Acompanha as plataformas e os perfis utilizados nas campanhas.', '/admin/parceiros', 'Ver plataformas'],
  ceo: ['Supervisão', 'Acompanha a fila de entregas e encaminha decisões ao Conselho.', '/admin/sala#chat-form', 'Abrir Conselho'],
};
const channels = new Set(['instagram', 'facebook']);
const formats = new Set(['story', 'reel', 'both']);
const dayMs = 86400000;
const lockTime = 5 * 60000;

export class SocialTeamError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

export async function socialTeamStatus(db, now = Date.now()) {
  await ensureTeam(db);
  const site = await readSite(db);
  const [people, requests, activity, replies] = await Promise.all([
    db.prepare('SELECT id, enabled, status FROM ai_agents ORDER BY rowid').all(),
    db.prepare(`SELECT r.id,r.product_id,r.channel,r.format,r.status,r.reason,r.hypothesis,r.updated_at,r.creative_id,
      (SELECT group_concat(DISTINCT agent_id) FROM ai_creative_request_items WHERE request_id=r.id) AS contributors
      FROM ai_creative_requests r WHERE channel IN ('instagram','facebook')
      ORDER BY updated_at DESC,id DESC LIMIT 30`).all(),
    db.prepare('SELECT agent_id,created_at FROM ai_creative_request_items WHERE created_at BETWEEN ? AND ?')
      .bind(now - 7 * dayMs, now).all(),
    db.prepare(`SELECT id,author_id,title,status,created_at FROM ai_proposals
      WHERE kind='social_reply' AND author_id='copywriter' ORDER BY created_at DESC,id DESC LIMIT 12`).all(),
  ]);
  const days = Array.from({ length: 7 }, (_, index) => today(new Date(now - (6 - index) * dayMs)));
  const totals = new Map();
  for (const row of activity.results) {
    const key = row.agent_id + ':' + today(new Date(row.created_at));
    totals.set(key, (totals.get(key) || 0) + 1);
  }
  const products = new Map(site.products.map(product => [product.id, product.name]));
  return {
    roles: socialRoles,
    agents: people.results.filter(agent => Object.hasOwn(socialRoles, agent.id)).map(agent => ({
      ...agent, activity: days.map(date => ({ date, total: totals.get(agent.id + ':' + date) || 0 })),
    })),
    products: site.products.filter(product => product.visible).map(({ id, name }) => ({ id, name })),
    requests: requests.results.map(request => ({
      id: request.id, product: products.get(request.product_id) || 'Produto removido', channel: request.channel, format: request.format,
      status: request.status === 'preparing' && now - request.updated_at >= lockTime ? 'open' : request.status,
      reason: request.hypothesis || request.reason, updated: request.updated_at, creativeId: request.creative_id,
      contributors: request.contributors ? request.contributors.split(',') : [],
    })),
    replies: replies.results,
  };
}

export async function requestSocialCreative(db, input) {
  const evidence = typeof input.brief === 'string' ? input.brief.trim() : '';
  if (!Object.hasOwn(socialRoles, input.agent) || typeof input.product !== 'string' || input.product.length > 64 ||
      !channels.has(input.channel) || !formats.has(input.format) || !evidence || evidence.length > 200) {
    throw new SocialTeamError('Selecione agente, produto, canal e formato. Informe um briefing de até 200 caracteres.');
  }
  await ensureTeam(db);
  const agent = await db.prepare('SELECT enabled FROM ai_agents WHERE id=?').bind(input.agent).first();
  if (!agent?.enabled) throw new SocialTeamError('O agente está pausado. Confira a rotina no Ecossistema.', 409);
  const identity = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify([input.format, evidence])));
  const variant = [...new Uint8Array(identity).slice(0, 16)].map(byte => byte.toString(16).padStart(2, '0')).join('');
  const result = await enqueueCreativeRequest(db, {
    productId: input.product, requesterId: input.agent, channel: input.channel, format: input.format,
    evidence, reason: 'Briefing do painel de redes', goal: 'editorial',
    hypothesis: evidence, abVariant: variant,
  });
  if (!result) throw new SocialTeamError('O produto precisa estar visível na vitrine.', 409);
  return result;
}

export async function prepareSocialCreative(env, id) {
  if (typeof id !== 'string' || !/^req-[a-f0-9]{16}$/.test(id)) throw new SocialTeamError('Briefing inválido.');
  const db = env.TRAFFIC_DB;
  await ensureTeam(db);
  const maya = await db.prepare("SELECT enabled FROM ai_agents WHERE id='copywriter'").first();
  if (!maya?.enabled) throw new SocialTeamError('A Maya está pausada. Confira a rotina no Ecossistema.', 409);
  const now = Date.now();
  const request = await db.prepare(`UPDATE ai_creative_requests SET status='preparing',updated_at=?
    WHERE id=? AND channel IN ('instagram','facebook') AND format IN ('story','reel','both') AND
    (status='open' OR (status='preparing' AND updated_at<=?)) RETURNING *`).bind(now, id, now - lockTime).first();
  if (!request) throw new SocialTeamError('O briefing já foi preparado, está em execução ou saiu da fila.', 409);
  try {
    return await createCreativeDemand(env, {
      requesterId: 'copywriter', productId: request.product_id, hypothesis: request.hypothesis,
      marketingGoal: request.goal, durationSeconds: request.format === 'story' ? 7 : 15,
      triggerType: 'curiosidade',
    }, { request });
  } finally {
    await db.prepare("UPDATE ai_creative_requests SET status='open' WHERE id=? AND status='preparing' AND updated_at=?")
      .bind(id, now).run().catch(() => {});
  }
}
