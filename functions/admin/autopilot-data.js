import { humanPublicationRequired } from '../../lib/human-publication-policy.js';
import { readStoreAutopilot, updateStoreAutopilot } from '../../lib/store-autopilot.js';

const respond = (body, status = 200) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });

export async function onRequestPost({ env, request }) {
  if (request.headers.get('Origin') !== new URL(request.url).origin || request.headers.get('Content-Type') !== 'application/json')
    return respond({ error: 'Origem ou formato inválido.' }, 403);
  const raw = await request.text().catch(() => '');
  if (!raw || raw.length > 1800) return respond({ error: 'Dados inválidos.' }, 400);
  let input;
  try { input = JSON.parse(raw); } catch { return respond({ error: 'Dados inválidos.' }, 400); }
  try {
    const requireHuman = humanPublicationRequired(env, request);
    const result = await updateStoreAutopilot(env.TRAFFIC_DB, input, { requireHuman });
    if (result === 'human_required') return respond({ error: 'Aprovação automática desativada: decisões exigem aprovação humana.' }, 409);
    if (result === 'invalid') return respond({ error: 'Confira os campos da configuração.' }, 400);
    if (result === 'stale') return respond({ error: 'A configuração mudou. Atualize o painel e tente novamente.' }, 409);
    return respond({ autopilot: await readStoreAutopilot(env.TRAFFIC_DB, { requireHuman }) });
  } catch {
    return respond({ error: 'Não foi possível atualizar o piloto automático.' }, 503);
  }
}
