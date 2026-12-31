import { publicOrigin } from '../lib/editorial/public-domain.js';
import { redmiGuide, renderRedmiGuide } from '../lib/editorial/redmi-guide.js';
import { readSite } from '../lib/site.js';
import { internalTrafficHref, supportedAffiliateUrl, trafficContext } from '../assets/traffic-source.js';
function sanitizeHtml(html) {
  return String(html || '')
    .replace(/<\s*script\b[^>]*>[\s\S]*?<\/\s*script\s*>/gi, '')
    .replace(/\son[a-z]+\s*=\s*(['"]).*?\1/gi, '')
    .replace(/javascript:/gi, '');
}

function esc(v) {
  return String(v || '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

export async function onRequestGet({ env, request }) {
  const slug = new URL(request.url).searchParams.get('slug') || '';
  const nonce=crypto.randomUUID().replaceAll('-','');
  if (slug === redmiGuide.slug) return renderRedmiGuide(request, nonce);
  const db = env.TRAFFIC_DB;
  const context=trafficContext(request.url);
  const internal=href=>internalTrafficHref(href,request.url,context);
  let guide = null;
  let allGuides = [];

  if (db) {
    try {
      await db.prepare(
        "CREATE TABLE IF NOT EXISTS seo_guides (id TEXT PRIMARY KEY, slug TEXT UNIQUE NOT NULL, title TEXT NOT NULL, summary TEXT NOT NULL, body_html TEXT NOT NULL, product_ids_json TEXT NOT NULL DEFAULT '[]', faq_json TEXT NOT NULL DEFAULT '[]', updated_at INTEGER NOT NULL)"
      ).run();
      if (slug) {
        guide = await db.prepare('SELECT * FROM seo_guides WHERE slug = ? LIMIT 1').bind(slug).first();
      }
      const rows = await db.prepare('SELECT id, slug, title, summary, updated_at FROM seo_guides ORDER BY updated_at DESC LIMIT 20').all();
      allGuides = rows.results || [];
      if (!guide && !slug && allGuides[0]) {
        guide = await db.prepare('SELECT * FROM seo_guides WHERE slug = ? LIMIT 1').bind(allGuides[0].slug).first();
      }
    } catch {}
  }

  // Only products explicitly referenced by the saved guide, still visible in the
  // catalog, are offered here. Keep the exact affiliate URL and never guess one.
  let productLinks=[];
  if(guide&&db){
    try{
      const ids=JSON.parse(guide.product_ids_json||'[]');
      const site=await readSite(db);
      if(Array.isArray(ids))productLinks=site.products.filter(p=>p.visible&&ids.includes(p.id)&&supportedAffiliateUrl(p.link));
    }catch{}
  }
  const canonical=new URL('/guia',publicOrigin);
  if(slug&&guide)canonical.searchParams.set('slug',slug);
  let faqHtml = '';
  let jsonLd = '';
  if (guide) {
    let faq = [];
    try { faq = JSON.parse(guide.faq_json || '[]'); } catch {}
    faq = Array.isArray(faq) ? faq.filter(f => typeof f?.q === 'string' && typeof f.a === 'string') : [];
    if (faq.length) {
      faqHtml = `<section><h2>Perguntas Frequentes</h2>${faq.map((f) => `<details open><summary><strong>${esc(f.q)}</strong></summary><p>${esc(f.a)}</p></details>`).join('')}</section>`;
      jsonLd = `<script type="application/ld+json" nonce="${nonce}">${JSON.stringify({
        '@context': 'https://schema.org',
        '@type': 'FAQPage',
        '@id': canonical.href+'#faq',
        mainEntity: faq.map((f) => ({
          '@type': 'Question',
          name: f.q,
          acceptedAnswer: { '@type': 'Answer', text: f.a },
        })),
      }).replace(/</g, '\\u003c')}</script>`;
    }
  }

  const html = `<!doctype html><html lang="pt-BR"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${guide ? esc(guide.title) : 'Guias & Comparativos'} | MECCARTPLACE</title>
<meta name="description" content="${guide ? esc(guide.summary) : 'Guias comparativos e reviews de ofertas verificadas MECCARTPLACE.'}">
${!slug||guide?`<link rel="canonical" href="${esc(canonical.href)}"><meta property="og:url" content="${esc(canonical.href)}">`:''}
<link rel="icon" href="/assets/favicon.svg">
${jsonLd}
<style>
*{box-sizing:border-box}
body{margin:0;background:#0e1015;color:#f8fafc;font:16px/1.6 system-ui,-apple-system,sans-serif;padding:28px 16px 56px}
.wrap{max-width:860px;margin:0 auto}
header{display:flex;justify-content:space-between;align-items:center;gap:12px;margin-bottom:24px;flex-wrap:wrap}
.btn{display:inline-block;padding:10px 16px;border-radius:10px;background:#d6b66b;color:#171719;font-weight:700;text-decoration:none;font-size:14px}
.card{background:#171a22;border:1px solid #272c38;border-radius:18px;padding:24px;margin-bottom:20px}
h1{margin:0 0 8px;font-size:clamp(24px,4vw,34px);line-height:1.15}
h2{margin:24px 0 10px;font-size:20px;color:#d6b66b}
table{width:100%;border-collapse:collapse;margin-top:12px}
th,td{padding:10px 8px;border-bottom:1px solid #272c38;text-align:left}
a{color:#d6b66b}
details{background:#12141b;border:1px solid #272c38;border-radius:10px;padding:12px 14px;margin-bottom:8px}
.list{display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:12px}
.mini{background:#171a22;border:1px solid #272c38;border-radius:12px;padding:14px;text-decoration:none;color:inherit;display:block}
.mini:hover{border-color:#d6b66b}
</style></head><body><main class="wrap">
<header>
  <a href="${esc(internal('/'))}" style="font-weight:800;font-size:18px;text-decoration:none;color:#f8fafc">MECCARTPLACE · Guias</a>
  <a class="btn" href="${esc(internal('/'))}">Abrir Vitrine ↗</a>
</header>
${guide ? `<article class="card"><h1>${esc(guide.title)}</h1><p style="color:#94a3b8">${esc(guide.summary)}</p>${sanitizeHtml(guide.body_html)}${faqHtml}</article>` : '<div class="card"><h1>Guias Comparativos MECCARTPLACE</h1><p>' + (slug ? 'Este guia não foi encontrado.' : 'Conheça o guia em destaque abaixo.') + '</p></div>'}
${productLinks.length?`<section><h2>Ofertas dos produtos citados</h2><p>Publicidade: podemos receber comissão. Confira preço, estoque e frete na loja.</p><div class="list">${productLinks.map(p=>`<a class="mini" data-traffic-product="${esc(p.id)}" href="${esc(p.link)}" target="_blank" rel="sponsored nofollow noopener">${esc(p.name)} · Ver oferta ↗</a>`).join('')}</div></section>`:''}
${!slug ? `<section><h2>Guia em destaque</h2><a class="mini" href="${esc(internal('/guia?slug='+redmiGuide.slug))}"><strong>${esc(redmiGuide.title)}</strong><p>${esc(redmiGuide.summary)}</p></a></section>` : ''}
${allGuides.length ? `<section><h2>Outros Guias</h2><div class="list">${allGuides.map((g) => `<a class="mini" href="${esc(internal('/guia?slug='+encodeURIComponent(g.slug)))}"><strong>${esc(g.title)}</strong><p style="margin:6px 0 0;color:#94a3b8;font-size:13px">${esc(g.summary)}</p></a>`).join('')}</div></section>` : ''}
</main><script src="/assets/traffic.js" type="module" nonce="${nonce}"></script></body></html>`;

  return new Response(html, { status: slug && !guide ? 404 : 200, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-"+nonce+"' 'strict-dynamic'; connect-src 'self'; img-src 'self' https://images.unsplash.com https://http2.mlstatic.com https://http2.mlstatic.com.br; base-uri 'none'; frame-ancestors 'none'; form-action 'none'" } });
}
