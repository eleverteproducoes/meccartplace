import { readSite } from '../lib/site.js';
import { campaignId } from '../assets/marketing-model.js';

function esc(v) {
  return String(v || '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

export async function onRequestGet({ env }) {
  const db = env.TRAFFIC_DB;
  let site = { fields: {}, products: [] };
  let creatives = [];
  if (db) {
    try {
      site = await readSite(db);
    } catch {}
    try {
      const rows = await db
        .prepare("SELECT c.product_id, c.campaign_id, c.image_url FROM ai_creatives c JOIN ai_creative_approvals a ON a.creative_id = c.id AND a.version = c.updated_at JOIN marketing_campaigns m ON m.id = c.campaign_id AND m.status = 'active' AND m.target = c.product_id WHERE c.status = 'published' ORDER BY c.updated_at DESC LIMIT 6")
        .all();
      creatives = rows.results || [];
    } catch {}
  }

  const visible = (site.products || []).filter((p) => p.visible);
  const cards = [];
  const seen = new Set();

  for (const c of creatives) {
    const prod = visible.find((p) => p.id === c.product_id);
    if (!prod || seen.has(prod.id) || !campaignId(c.campaign_id)) continue;
    seen.add(prod.id);
    cards.push({
      title: prod.name,
      subtitle: prod.category || 'Oferta em destaque',
      img: c.image_url || prod.image || '',
      href: `/?mc_campaign=${encodeURIComponent(c.campaign_id)}#${encodeURIComponent(prod.id)}`,
      badge: 'Story / Reel',
    });
  }

  for (const prod of visible) {
    if (cards.length >= 6) break;
    if (seen.has(prod.id)) continue;
    seen.add(prod.id);
    cards.push({
      title: prod.name,
      subtitle: prod.category || 'Ver na vitrine',
      img: prod.image || '',
      href: `/#${encodeURIComponent(prod.id)}`,
      badge: 'Vitrine',
    });
  }

  const brandName = esc(site.fields?.brandName || 'MECCARTPLACE');
  const wa = String(site.fields?.whatsapp || '').replace(/\D/g, '');
  const waHref = wa ? `https://wa.me/${wa}?text=${encodeURIComponent('Olá! Quero receber as ofertas VIP da MECCARTPLACE.')}` : '';

  const html = `<!doctype html><html lang="pt-BR"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${brandName} · Links &amp; Ofertas</title>
<link rel="icon" href="/assets/favicon.svg">
<style>
*{box-sizing:border-box}
body{margin:0;min-height:100vh;background:#0e1015;color:#f8fafc;font:15px/1.45 system-ui,-apple-system,sans-serif;display:flex;justify-content:center;padding:28px 16px 48px}
.wrap{width:100%;max-width:440px;display:flex;flex-direction:column;gap:14px}
.hero{text-align:center;padding:12px 8px}
.mark{width:56px;height:56px;border-radius:16px;background:#d6b66b;color:#171719;font-weight:800;font-size:26px;display:grid;place-items:center;margin:0 auto 10px}
.hero h1{margin:0;font-size:22px;letter-spacing:-.02em}
.hero p{margin:6px 0 0;color:#94a3b8;font-size:13px}
.card{display:flex;align-items:center;gap:12px;padding:10px 12px;border-radius:16px;background:#171a22;border:1px solid #272c38;color:inherit;text-decoration:none;transition:transform .14s ease,border-color .14s ease}
.card:hover{transform:translateY(-2px);border-color:#d6b66b}
.card img{width:62px;height:62px;border-radius:12px;object-fit:cover;background:#111;flex:none}
.card .info{min-width:0;flex:1}
.card .tag{display:inline-block;font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:.06em;color:#d6b66b;margin-bottom:2px}
.card strong{display:block;font-size:14px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.card small{color:#10b981;font-weight:600;font-size:12.5px}
.cta{display:block;text-align:center;padding:13px 16px;border-radius:14px;background:#d6b66b;color:#171719;font-weight:700;text-decoration:none;margin-top:6px}
.cta-vip{display:block;text-align:center;padding:12px 16px;border-radius:14px;background:#10b981;color:#fff;font-weight:700;text-decoration:none}
.foot{text-align:center;color:#64748b;font-size:11.5px;margin-top:8px}
</style></head><body><main class="wrap">
<header class="hero">
  <div class="mark">M</div>
  <h1>${brandName}</h1>
  <p>Ofertas dos nossos Stories &amp; Reels</p>
</header>
${cards.map((c) => `<a class="card" href="${c.href}">${c.img ? `<img src="${esc(c.img)}" alt="${esc(c.title)}">` : ''}<div class="info"><span class="tag">${esc(c.badge)}</span><strong>${esc(c.title)}</strong><small>${esc(c.subtitle)}</small></div><span>↗</span></a>`).join('')}
${waHref ? `<a class="cta-vip" href="${waHref}" target="_blank" rel="noopener noreferrer">Pedir ofertas pelo WhatsApp</a>` : ''}
<a class="cta" href="/">Abrir Vitrine Completa ↗</a>
<p class="foot">Divulgação de links de afiliado · ${brandName}</p>
</main></body></html>`;

  return new Response(html, { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; img-src 'self' https://images.unsplash.com https://http2.mlstatic.com https://http2.mlstatic.com.br; base-uri 'none'; frame-ancestors 'none'; form-action 'none'" } });
}
