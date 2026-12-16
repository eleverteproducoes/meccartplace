import { automaticPricesEnabled, PRICE_CONTROL_PREVIEW, setAutomaticPrices } from '../../lib/automatic-price-control.js';

const reply = (data, status = 200) => Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } });
const preview = request => new URL(request.url).origin === PRICE_CONTROL_PREVIEW;

export async function onRequestGet({ request, env }) {
  if (!preview(request)) return reply({ error: 'Disponível somente no Preview.' }, 404);
  try { return reply({ enabled: await automaticPricesEnabled(env.TRAFFIC_DB) }); }
  catch { return reply({ error: 'Não foi possível consultar a configuração.' }, 503); }
}

export async function onRequestPost({ request, env }) {
  if (!preview(request)) return reply({ error: 'Disponível somente no Preview.' }, 404);
  if (request.headers.get('Origin') !== PRICE_CONTROL_PREVIEW ||
      request.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase() !== 'application/json') {
    return reply({ error: 'Origem inválida.' }, 403);
  }
  const raw = await request.text().catch(() => '');
  if (!raw || raw.length > 256) return reply({ error: 'Configuração inválida.' }, 400);
  let data;
  try { data = JSON.parse(raw); } catch { return reply({ error: 'Configuração inválida.' }, 400); }
  if (typeof data?.enabled !== 'boolean' || Object.keys(data).length !== 1) return reply({ error: 'Configuração inválida.' }, 400);
  try {
    await setAutomaticPrices(env.TRAFFIC_DB, data.enabled);
    return reply({ enabled: await automaticPricesEnabled(env.TRAFFIC_DB) });
  } catch { return reply({ error: 'Não foi possível confirmar a configuração.' }, 503); }
}
