import { publicOrigin } from '../lib/editorial/public-domain.js';
import { redmiGuide } from '../lib/editorial/redmi-guide.js';
function esc(v) {
  return String(v || '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
}

export async function onRequestGet({ env, request }) {
  const origin = publicOrigin;
  const urls = [`${origin}/`, `${origin}/links`, `${origin}/guia`, `${origin}/privacidade`, `${origin}/termos`,`${origin}/produto/samsung-windfree`,`${origin}/produto/redmi-buds-6-play`,`${origin}/produto/apple-usbc-20w`];
  const editorialUrl = new URL('/guia', origin);
  editorialUrl.searchParams.set('slug', redmiGuide.slug);
  urls.push(editorialUrl.href);
  if (env.TRAFFIC_DB) {
    try {
      const rows = await env.TRAFFIC_DB.prepare('SELECT slug,updated_at FROM seo_guides ORDER BY updated_at DESC LIMIT 250').all();
      for (const r of (rows.results || [])) {
        if (r.slug && r.slug !== redmiGuide.slug) urls.push({ url:`${origin}/guia?slug=${encodeURIComponent(r.slug)}`, updatedAt:r.updated_at });
      }
    } catch {}
  }
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map(entry => {
    const url = typeof entry === 'string' ? entry : entry.url;
    const date = new Date(entry.updatedAt);
    const lastmod = Number.isFinite(date.getTime()) ? `<lastmod>${date.toISOString().slice(0, 10)}</lastmod>` : '';
    return `  <url><loc>${esc(url)}</loc>${lastmod}</url>`;
  }).join('\n')}\n</urlset>`;
  return new Response(xml, { headers: { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'public, max-age=300' } });
}
