import { ensureCampaignPace, paceError, PACE_PREVIEW } from '../../lib/campaign-pace.js';
import { requestCreative } from '../../lib/social-creative.js';
import { createLattafaAsadPilot, experiments, saveExperiment } from '../../lib/experiments.js';
import { productId } from '../../assets/marketing-model.js';

const json = (value, status = 200) => Response.json(value, { status, headers: { 'Cache-Control': 'no-store' } });

export async function onRequestGet({ env }) {
  try {
    const db = env.TRAFFIC_DB;
    const rows = await experiments(db);
    const { results } = await db.prepare('SELECT id, name, channel, target FROM marketing_campaigns ORDER BY name, id').all();
    return json({ rows, campaigns: results.filter(c => productId(c.target)), today: new Date().toISOString().slice(0, 10) });
  } catch {
    return json({ error: 'Caderno indisponível.' }, 503);
  }
}

export async function onRequestPost(context) {
  const { request, env } = context;
  if (request.headers.get('Origin') !== new URL(request.url).origin || request.headers.get('Content-Type') !== 'application/json')
    return json({ error: 'Origem ou formato inválido.' }, 403);
  const size = Number(request.headers.get('Content-Length'));
  if (!Number.isInteger(size) || size < 1 || size > 4000) return json({ error: 'Solicitação inválida.' }, 400);
  const body = await request.json().catch(() => null);
  if (!body) return json({ error: 'Dados ausentes.' }, 400);
  try {
    if (body.action === 'create_ab_pilot') {
      if(new URL(request.url).origin===PACE_PREVIEW)await ensureCampaignPace(env.TRAFFIC_DB);
      await createLattafaAsadPilot(env.TRAFFIC_DB);
      return onRequestGet(context);
    }
    if (!await saveExperiment(env.TRAFFIC_DB, body))
      return json({ error: 'Confira a campanha, as datas e o limite de 100 testes. Testes da mesma campanha não podem se sobrepor. Antes do fim do período, só é possível encerrar como dados insuficientes.' }, 409);
    if (body.action === 'close' && ['repeat', 'adjust'].includes(body.decision)) {
      const row = await env.TRAFFIC_DB.prepare('SELECT campaign_id FROM marketing_experiments WHERE id=?').bind(body.id).first();
      if (row) await requestCreative(env.TRAFFIC_DB, { campaignId: row.campaign_id, requester: 'experiment', reference: body.id }).catch(() => {});
    }
    return onRequestGet(context);
  } catch(error) {
    const paced=paceError(error);
    return json({ error: paced||'Não foi possível registrar o teste.' }, paced?409:503);
  }
}
