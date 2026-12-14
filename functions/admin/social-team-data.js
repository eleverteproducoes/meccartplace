import { prepareSocialCreative, requestSocialCreative, SocialTeamError, socialTeamStatus } from '../../lib/social-team.js';

const json = (data, status = 200) => Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } });

export async function onRequestGet({ env }) {
  try { return json(await socialTeamStatus(env.TRAFFIC_DB)); }
  catch { return json({ error: 'Equipe de redes temporariamente indisponível.' }, 503); }
}

export async function onRequestPost({ env, request }) {
  if (request.headers.get('Origin') !== new URL(request.url).origin ||
      request.headers.get('Content-Type') !== 'application/json') {
    return json({ error: 'Origem ou formato inválido.' }, 403);
  }
  if (!env.TRAFFIC_DB) return json({ error: 'Banco indisponível.' }, 503);
  const body = await request.json().catch(() => null);
  try {
    if (body?.action === 'request') return json({ result: await requestSocialCreative(env.TRAFFIC_DB, body) }, 201);
    if (body?.action === 'prepare') return json({ result: await prepareSocialCreative(env, body.id) }, 201);
    return json({ error: 'Ação inválida.' }, 400);
  } catch (error) {
    if (error instanceof SocialTeamError) return json({ error: error.message }, error.status);
    return json({ error: 'Não foi possível concluir a tarefa. Confira se o produto continua visível e tente novamente.' }, 503);
  }
}
