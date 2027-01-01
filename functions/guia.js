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
<link rel="icon" href="/assets/favicon.svg"><link rel="stylesheet" href="/assets/storefront.css"><link rel="stylesheet" href="/assets/editorial-guide.css">
${jsonLd}
</head><body class="editorial-guide guide-index"><a class="skip-link" href="#conteudo">Pular para o conteúdo</a><header><div class="header-main">
 <a class="logo" href="${esc(internal('/#inicio'))}" aria-label="MECCARTPLACE"><img src="/assets/logo.svg" alt="MECCARTPLACE"></a>
 <a class="header-search" href="${esc(internal('/#catalog-busca'))}" aria-label="Buscar produtos">Buscar</a>
 <button class="menu-toggle" id="menuToggle" type="button" aria-label="Abrir menu" aria-controls="mainNav" aria-expanded="false">☰</button>
 <nav class="nav" id="mainNav" aria-label="Navegação principal"><a href="${esc(internal('/#inicio'))}">Início</a><a href="${esc(internal('/#categorias'))}">Categorias</a><a href="${esc(internal('/#destaques'))}">Destaques</a><a href="${esc(internal('/guia'))}" aria-current="page">Guias</a><a href="${esc(internal('/#como-funciona'))}">Como funciona</a><a href="${esc(internal('/#sobre'))}">Sobre nós</a></nav>
 <a class="header-cta" href="${esc(internal('/#novidades'))}">BUSCAR PRODUTOS</a>
 </div></header><main class="guide-wrap" id="conteudo"><nav class="page-breadcrumb" aria-label="Caminho de navegação"><a href="${esc(internal('/'))}">Início</a><span aria-hidden="true">›</span>${slug ? `<a href="${esc(internal('/guia'))}">Guias</a><span aria-hidden="true">›</span><span aria-current="page">${guide ? esc(guide.title) : 'Guia não encontrado'}</span>` : '<span aria-current="page">Guias</span>'}</nav>
${guide ? `<article class="card"><h1>${esc(guide.title)}</h1><p style="color:#5c5c63">${esc(guide.summary)}</p>${sanitizeHtml(guide.body_html)}${faqHtml}</article>` : '<div class="card"><h1>Guias Comparativos MECCARTPLACE</h1><p>' + (slug ? 'Este guia não foi encontrado.' : 'Conheça o guia em destaque abaixo.') + '</p></div>'}
${productLinks.length?`<section><h2>Ofertas dos produtos citados</h2><p>Publicidade: podemos receber comissão. Confira preço, estoque e frete na loja.</p><div class="list">${productLinks.map(p=>`<div class="guide-product-offer"><h3>${esc(p.name)}</h3><a class="guide-product-cta" data-traffic-product="${esc(p.id)}" href="${esc(p.link)}" target="_blank" rel="sponsored nofollow noopener">Conferir preço e estoque na loja ↗</a></div>`).join('')}</div></section>`:''}
${!slug ? `<section><h2>Guia em destaque</h2><a class="mini" href="${esc(internal('/guia?slug='+redmiGuide.slug))}"><strong>${esc(redmiGuide.title)}</strong><p style="color:#5c5c63">${esc(redmiGuide.summary)}</p></a></section>` : ''}
${allGuides.length ? `<section><h2>Outros Guias</h2><div class="list">${allGuides.map((g) => `<a class="mini" href="${esc(internal('/guia?slug='+encodeURIComponent(g.slug)))}"><strong>${esc(g.title)}</strong><p style="margin:6px 0 0;color:#5c5c63;font-size:13px">${esc(g.summary)}</p></a>`).join('')}</div></section>` : ''}
</main><nav class="mobile-catalog-nav" aria-label="Atalhos da vitrine">
 <a href="${esc(internal('/#novidades'))}">Ofertas</a>
 <a href="${esc(internal('/guia'))}" aria-current="page">Guias</a>
 <a href="${esc(internal('/#catalog-salvos'))}">Salvos</a>
 </nav><footer><div class="footer-inner">
 <div><a class="logo" href="${esc(internal('/#inicio'))}" aria-label="MECCARTPLACE"><img src="/assets/logo.svg" alt="MECCARTPLACE"></a><p class="footer-copy">Um universo de produtos e descobertas. Explore, compare e encontre novas possibilidades.</p></div>
 <div class="footer-links">
 <div class="footer-column"><strong>EXPLORE</strong><a href="${esc(internal('/#inicio'))}">Início</a><a href="${esc(internal('/#categorias'))}">Categorias</a><a href="${esc(internal('/#destaques'))}">Destaques</a><a href="${esc(internal('/guia'))}">Guias editoriais</a><a href="${esc(internal('/produto/samsung-windfree'))}">Samsung WindFree</a><a href="${esc(internal('/produto/redmi-buds-6-play'))}">Redmi Buds 6 Play</a><a href="${esc(internal('/produto/apple-usbc-20w'))}">Carregador Apple 20 W</a></div>
 <div class="footer-column"><strong>MECCARTPLACE</strong><a href="${esc(internal('/#sobre'))}">Sobre nós</a><a href="${esc(internal('/#como-funciona'))}">Como funciona</a><a href="/privacidade">Privacidade</a><a href="/termos">Termos de uso</a><a href="mailto:eleverteproducoes@gmail.com">Contato</a></div>
 </div></div><div class="footer-bottom"><span>© 2027 MECCARTPLACE. Todos os direitos reservados.</span><span>Alguns links poderão gerar comissões de afiliados, sem custo adicional para você.</span></div></footer><script src="/assets/menu.js" defer nonce="${nonce}"></script><script src="/assets/traffic.js" type="module" nonce="${nonce}"></script></body></html>`;

  return new Response(html, { status: slug && !guide ? 404 : 200, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Content-Security-Policy': "default-src 'none'; style-src 'self' 'unsafe-inline'; script-src 'nonce-"+nonce+"' 'strict-dynamic'; connect-src 'self'; img-src 'self' https://images.unsplash.com https://http2.mlstatic.com https://http2.mlstatic.com.br; base-uri 'none'; frame-ancestors 'none'; form-action 'none'" } });
}
