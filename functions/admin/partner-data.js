import { REVIEW_PREVIEW } from '../../lib/review-dedupe.js';
const options=request=>({dedupe:!!request&&new URL(request.url).origin===REVIEW_PREVIEW});
import { evaluateBestsellersNow } from '../../lib/ai-team.js';
import {
  listBestsellers,
  listPlatforms,
  saveBestsellerEvaluation,
  updateBestsellerStatus,
  upsertPlatform,
} from '../../lib/partner-ecosystem.js';

const headers = { 'Cache-Control': 'no-store' };
const fail = (error, status) => Response.json({ error }, { status, headers });

async function payload(db,request) {
  const [platforms, bestsellers, msgs] = await Promise.all([
    listPlatforms(db),
    listBestsellers(db,options(request)),
    db.prepare(
      "SELECT id, created_at, from_agent, to_agent, topic, message FROM ai_messages WHERE from_agent IN ('partnerhunter','researcher') OR to_agent IN ('partnerhunter','researcher') ORDER BY created_at DESC LIMIT 12"
    ).all().catch(() => ({ results: [] })),
  ]);
  return { platforms, bestsellers, messages: msgs.results || [] };
}

export async function onRequestGet({ env,request }) {
  if (!env.TRAFFIC_DB) return fail('Banco indisponível.', 503);
  try {
    return Response.json(await payload(env.TRAFFIC_DB,request), { headers });
  } catch {
    return fail('Não foi possível carregar o ecossistema de plataformas.', 503);
  }
}

export async function onRequestPost({ request, env }) {
  if (request.headers.get('Origin') !== new URL(request.url).origin ||
      request.headers.get('Content-Type') !== 'application/json') {
    return fail('Origem ou formato inválido.', 403);
  }
  if (!env.TRAFFIC_DB) return fail('Banco indisponível.', 503);
  const body = await request.json().catch(() => null);
  if (!body || typeof body.action !== 'string') return fail('Ação inválida.', 400);

  try {
    if (body.action === 'save_platform') {
      const res = await upsertPlatform(env.TRAFFIC_DB, body);
      if (!res.ok) return fail(res.error || 'Falha ao salvar plataforma.', 400);
    } else if (body.action === 'save_bestseller') {
      const res = await saveBestsellerEvaluation(env.TRAFFIC_DB, body);
      if (!res.ok) return fail(res.error || 'Falha ao salvar avaliação.', 400);
    } else if (body.action === 'update_bestseller_status') {
      const res = await updateBestsellerStatus(env.TRAFFIC_DB, body.id, body.stock_readiness, body.status);
      if (!res.ok) return fail(res.error || 'Falha ao atualizar status.', 400);
    } else if (body.action === 'evaluate_ai') {
      const res = await evaluateBestsellersNow(env,options(request));
      if (!res.ok) return fail(res.reason || 'GEMINI_API_KEY ausente no ambiente.', 400);
      return Response.json({ ...await payload(env.TRAFFIC_DB,request), evaluated: res.saved }, { headers });
    } else {
      return fail('Ação desconhecida.', 400);
    }
    return Response.json(await payload(env.TRAFFIC_DB,request), { headers });
  } catch {
    return fail('Erro ao processar solicitação.', 500);
  }
}
