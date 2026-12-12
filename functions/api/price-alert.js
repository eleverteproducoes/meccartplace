import { readSite } from '../../lib/site.js';

export async function onRequestPost({ request, env }) {
  const origin = new URL(request.url).origin;
  if (request.headers.get('Origin') !== origin) {
    return Response.json({ error: 'Origem inválida.' }, { status: 403 });
  }
  if (!env.TRAFFIC_DB) {
    return Response.json({ error: 'Serviço indisponível.' }, { status: 503 });
  }
  const body = await request.json().catch(() => null);
  const productId = String(body?.productId || '').trim().slice(0, 80);
  const contact = String(body?.contact || '').trim().slice(0, 120);
  const targetPrice = String(body?.targetPrice || '').trim().slice(0, 30);

  if (!productId || contact.length < 5) {
    return Response.json({ error: 'Informe um e-mail ou WhatsApp válido.' }, { status: 400 });
  }

  const site = await readSite(env.TRAFFIC_DB);
  const product = site.products.find((p) => p.id === productId && p.visible);
  if (!product) {
    return Response.json({ error: 'Produto não encontrado.' }, { status: 404 });
  }

  await env.TRAFFIC_DB.prepare(
    "CREATE TABLE IF NOT EXISTS price_alerts (id TEXT PRIMARY KEY, created_at INTEGER NOT NULL, product_id TEXT NOT NULL, product_name TEXT NOT NULL, contact TEXT NOT NULL, target_price TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT 'active')"
  ).run();

  const id = 'pa-' + crypto.randomUUID().replaceAll('-', '').slice(0, 12);
  await env.TRAFFIC_DB.prepare(
    "INSERT INTO price_alerts(id, created_at, product_id, product_name, contact, target_price, status) VALUES(?,?,?,?,?,?,'active')"
  ).bind(id, Date.now(), product.id, product.name.slice(0, 120), contact, targetPrice).run();

  return Response.json({ ok: true, id, message: `Alerta ativado para ${product.name}!` });
}
