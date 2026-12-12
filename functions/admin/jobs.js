import { jobStatus, setRule, runJob, validRule, jobs } from '../../lib/jobs.js';
import { automationHealth } from '../../lib/ai-team.js';

const fail = (error, status) => Response.json({ error }, { status });

export async function onRequestGet({ env }) {
  try {
    const [statusData, health] = await Promise.all([
      jobStatus(env.TRAFFIC_DB),
      automationHealth(env.TRAFFIC_DB).catch(() => null),
    ]);
    return Response.json({
      ...statusData,
      automationHealth: health,
      offersConfigured: !!(env.MELI_AFFILIATE_OFFERS && (env.MELI_ACCESS_TOKEN || (env.MELI_CLIENT_ID && env.MELI_CLIENT_SECRET && env.MELI_TOKEN_KEY))),
    });
  } catch {
    return fail('Central indisponível.', 503);
  }
}

export async function onRequestPost({ env, request }) {
  if (request.headers.get('Origin') !== new URL(request.url).origin || request.headers.get('Content-Type') !== 'application/json') return fail('Origem inválida.', 403);
  const length = Number(request.headers.get('Content-Length'));
  if (!length || length > 2048) return fail('Solicitação inválida.', 400);
  const body = await request.json().catch(() => null);
  if (!body || !Object.hasOwn(jobs, body.job)) return fail('Tarefa inválida.', 400);
  try {
    if (body.action === 'save') {
      if (!validRule(body.job, body.enabled, body.interval)) return fail('Regra inválida.', 400);
      await setRule(env.TRAFFIC_DB, body.job, body.enabled, body.interval);
    } else if (body.action === 'run') {
      if (!await runJob(env, body.job)) return fail('Tarefa em execução.', 409);
    } else return fail('Ação inválida.', 400);
    return onRequestGet({ env });
  } catch {
    return fail('Não foi possível concluir a operação.', 503);
  }
}
