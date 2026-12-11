import { AGENT_DEFS, runAgent, setAgent, teamStatus } from '../../lib/ai-team.js';

export async function onRequestGet({ env }) {
  if (!env.TRAFFIC_DB) return Response.json({ error: 'Banco indisponível.' }, { status: 503 });
  const data = await teamStatus(env.TRAFFIC_DB);
  return Response.json({ configured: Boolean(env.GEMINI_API_KEY), ...data });
}

export async function onRequestPost({ request, env }) {
  if (request.headers.get('Origin') !== new URL(request.url).origin ||
      request.headers.get('Content-Type') !== 'application/json') {
    return Response.json({ error: 'Origem ou formato inválido.' }, { status: 403 });
  }
  if (!env.TRAFFIC_DB) return Response.json({ error: 'Banco indisponível.' }, { status: 503 });
  const body = await request.json().catch(() => null);
  if (!body || typeof body.action !== 'string') {
    return Response.json({ error: 'Ação inválida.' }, { status: 400 });
  }
  if (body.action === 'toggle') {
    const ok = await setAgent(env.TRAFFIC_DB, body.id, Boolean(body.enabled), Number(body.interval));
    if (!ok) return Response.json({ error: 'Configuração inválida.' }, { status: 400 });
    return Response.json({ configured: Boolean(env.GEMINI_API_KEY), ...(await teamStatus(env.TRAFFIC_DB)) });
  }
  if (body.action === 'run') {
    const ids = body.id === 'all' ? AGENT_DEFS.map((a) => a.id) : [body.id];
    for (const id of ids) {
      await runAgent(env, id, 'manual');
    }
    return Response.json({ configured: Boolean(env.GEMINI_API_KEY), ...(await teamStatus(env.TRAFFIC_DB)) });
  }
  return Response.json({ error: 'Ação desconhecida.' }, { status: 400 });
}
