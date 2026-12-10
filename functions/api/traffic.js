import { readSite } from '../../lib/site.js';
export async function onRequestPost({ request, env }) {
  if (!env.TRAFFIC_DB) return new Response(null, { status: 204 });
  const url = new URL(request.url);
  const length = Number(request.headers.get('Content-Length'));
  if (request.headers.get('Origin') !== url.origin
    || request.headers.get('Sec-Fetch-Site') !== 'same-origin'
    || !Number.isInteger(length) || length < 1 || length > 32) {
    return new Response(null, { status: 400 });
  }
  const event = await request.text();
  if (event !== 'view') {
    const site = await readSite(env.TRAFFIC_DB);
    if (!site.products.some(item => item.id === event && item.visible)) return new Response(null, { status: 400 });
  }

  const minute = Math.floor(Date.now() / 60000);
  try {
    await env.TRAFFIC_DB.prepare(
      'INSERT INTO traffic (minute, event, total) VALUES (?, ?, 1) ' +
      'ON CONFLICT(minute, event) DO UPDATE SET total = total + 1'
    ).bind(minute, event).run();
  } catch {
    return new Response(null, { status: 503 });
  }
  return new Response(null, { status: 204 });
}
