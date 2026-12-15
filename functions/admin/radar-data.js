import { REVIEW_PREVIEW } from '../../lib/review-dedupe.js';
const options=request=>({dedupe:!!request&&new URL(request.url).origin===REVIEW_PREVIEW});
import { discoverOpportunities, listInternalOpportunitySignals, listOpportunityRadar, updateOpportunityStatus } from '../../lib/opportunity-radar.js';

const headers = { 'Cache-Control': 'no-store' };
const fail = (message, status = 400) => Response.json({ error: message }, { status, headers });

function publicError(error) {
  const code = error?.message || '';
  if (code === 'OAUTH_NOT_CONFIGURED') return ['Configure a integração OAuth do Mercado Livre no Preview.', 409];
  if (code === 'OAUTH_NOT_AUTHORIZED') return ['Conecte sua conta do Mercado Livre no Preview para consultar as tendências.', 409];
  if (code === 'OAUTH_REAUTHORIZE' || code === 'OAUTH_REFRESH_REQUIRED' || code === 'MELI_RECONNECT') return ['A autorização do Mercado Livre expirou ou precisa ser refeita. Reconecte a conta e tente novamente.', 409];
  if (code === 'MELI_RATE_LIMIT') return ['O Mercado Livre limitou as consultas. Aguarde alguns minutos e tente de novo.', 429];
  if (code === 'CATALOG_EMPTY') return ['Cadastre categorias nos produtos visíveis antes de pesquisar oportunidades.', 409];
  if (code === 'NO_TRENDS') return ['A fonte do Mercado Livre não retornou tendências nesta consulta.', 503];
  if (code === 'DB_UNAVAILABLE') return ['Banco do Preview indisponível.', 503];
  return ['Não foi possível consultar o Radar agora. Tente novamente mais tarde.', 503];
}

export async function onRequestGet({ env,request }) {
  if (!env.TRAFFIC_DB) return fail('Banco do Preview indisponível.', 503);
  try {
    const [items, storeSignals] = await Promise.all([
      listOpportunityRadar(env.TRAFFIC_DB,options(request)),
      listInternalOpportunitySignals(env.TRAFFIC_DB).catch(() => ({ status: 'unavailable', source: 'MECCARTPLACE', window_days: 7, observed_at: Date.now(), categories: [] })),
    ]);
    const latest = items.reduce((value, item) => Math.max(value, Number(item.last_seen) || 0), 0);
    return Response.json({ items, latest, storeSignals }, { headers });
  } catch {
    return fail('Não foi possível carregar o Radar.', 503);
  }
}

export async function onRequestPost({ request, env }) {
  if (request.headers.get('Origin') !== new URL(request.url).origin || request.headers.get('Content-Type') !== 'application/json')
    return fail('Origem ou formato inválido.', 403);
  if (!env.TRAFFIC_DB) return fail('Banco do Preview indisponível.', 503);
  const body = await request.json().catch(() => null);
  if (!body || typeof body.action !== 'string') return fail('Ação inválida.', 400);
  try {
    if (body.action === 'discover') {
      const result = await discoverOpportunities(env,options(request));
      const items = await listOpportunityRadar(env.TRAFFIC_DB,options(request));
      return Response.json({ ...result, items }, { headers });
    }
    if (body.action === 'update_status') {
      const ok = await updateOpportunityStatus(env.TRAFFIC_DB, body.listing_id, body.status);
      if (!ok) return fail('Oportunidade não encontrada ou status inválido.', 400);
      return Response.json({ items: await listOpportunityRadar(env.TRAFFIC_DB,options(request)) }, { headers });
    }
    return fail('Ação desconhecida.', 400);
  } catch (error) {
    const [message, status] = publicError(error);
    return fail(message, status);
  }
}
