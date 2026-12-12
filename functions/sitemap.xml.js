function esc(v) {
  return String(v || '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
}

export async function onRequestGet({ env, request }) {
  const origin = new URL(request.url).origin;
  const urls = [`${origin}/`, `${origin}/links`, `${origin}/guia`, `${origin}/privacidade`, `${origin}/termos`];
  if (env.TRAFFIC_DB) {
    try {
      const rows = await env.TRAFFIC_DB.prepare('SELECT slug FROM seo_guides ORDER BY updated_at DESC LIMIT 50').all();
      for (const r of (rows.results || [])) {
        if (r.slug) urls.push(`${origin}/guia?slug=${encodeURIComponent(r.slug)}`);
      }
    } catch {}
  }
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map(u => `  <url><loc>${esc(u)}</loc></url>`).join('\n')}\n</urlset>`;
  return new Response(xml, { headers: { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'public, max-age=300' } });
}
