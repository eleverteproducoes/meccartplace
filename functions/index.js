import { automaticVitrine, vitrinePreviewOrigin } from '../lib/automatic-publication.js';
import { applyBrand, brandNonce, brandHeaders } from '../lib/brand-render.js';
import { reorderMain } from '../lib/page-layout.js';
import { readSite } from '../lib/site.js';
import { publishedDetailPath,publishedImagePath } from '../assets/published-catalog.js';
import { brandValues } from '../assets/brand-model.js';

function escape(value) {
  return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
}

export async function onRequestGet({ env, request }) {
  const page = await env.ASSETS.fetch(new URL("/", request.url).href);
  if (!page.ok) return page;
  const site = await readSite(env.TRAFFIC_DB);
  const promoted = vitrinePreviewOrigin(request.url)
    ? await automaticVitrine(env.TRAFFIC_DB,{site,details:true}).catch(()=>[]) : [];
  const topIds = new Set();
  try {
    if (env.TRAFFIC_DB) {
      const since = Math.floor(Date.now() / 60000) - 10079;
      const topRows = await env.TRAFFIC_DB
        .prepare("SELECT event, SUM(total) AS total FROM traffic WHERE event != 'view' AND minute >= ? GROUP BY event ORDER BY total DESC LIMIT 2")
        .bind(since)
        .all();
      for (const r of topRows.results) {
        if (Number(r.total) > 0) topIds.add(r.event);
      }
    }
  } catch {}
  const nonce=brandNonce();
  const headers=brandHeaders(new Headers(page.headers),nonce);
  headers.set('Cache-Control', 'no-store');
  for (const name of ['ETag', 'Last-Modified', 'Content-Length']) headers.delete(name);
  const response = new Response(reorderMain(await page.text(), site.fields.sectionOrder), { headers });

  const fields = site.fields;
  const bannerStyle = brandValues(fields).brandBanner;
  const banner = new URL(fields.banner, request.url);
  const responsiveHero = {
    element(element) {
      element.setAttribute('src', fields.banner);
      if (banner.origin !== 'https://images.unsplash.com') return;
      const candidates = [480, 800, 1100].map(width => {
        const candidate = new URL(banner);
        candidate.searchParams.set('w', String(width));
        return candidate.href + ' ' + width + 'w';
      });
      element.setAttribute('srcset', candidates.join(', '));
      element.setAttribute('sizes', bannerStyle === 'wide' ? '(max-width: 1320px) 90vw, 1188px' : '(max-width: 760px) 85vw, (max-width: 1320px) 43vw, 560px');
    },
  };
  const products = site.products.filter(product => product.visible);
  const categories = new Map();
  for (const product of products) {
    if (!categories.has(product.category)) categories.set(product.category, product);
  }
  const cards = products.map(item => {
    const path=publishedDetailPath(item.link);const detailsHtml=path?'<a class="product-detail-link" href="'+path+'">Conhecer o produto →</a>':'';
    const gallery = [item.image, ...(Array.isArray(item.images) ? item.images : [])].filter((v, idx, arr) => v && arr.indexOf(v) === idx);
    const thumbs = gallery.length > 1
      ? `<div class="product-thumbs" role="group" aria-label="Fotos de ${escape(item.name)}">${gallery.map((src, idx) => `<button type="button" class="product-thumb${idx === 0 ? ' is-active' : ''}" data-src="${escape(src)}" aria-label="Foto ${idx + 1} de ${escape(item.name)}"><img loading="lazy" src="${escape(src)}" alt=""></button>`).join('')}</div>`
      : '';
    return `<article class="product-card" id="${item.id}" data-product="${item.id}" data-category="${escape(item.category)}">
    <div class="product-image">${topIds.has(item.id) ? '<span class="product-badge">Mais clicado</span>' : ''}<img loading="lazy" src="${escape(item.image)}" alt="${escape((publishedImagePath(item.image)?'Ilustração gerada por IA: ':'')+item.name)}">${publishedImagePath(item.image) ? '<span class="image-note">Ilustração por IA</span>' : item.image.startsWith('https://images.unsplash.com/') ? '<span class="image-note">Imagem ilustrativa</span>' : ''}${thumbs}</div>
    <div class="product-info"><span class="product-category">${escape(item.category)}</span>
    <h3>${escape(item.name)}</h3><p>${escape(item.description)}</p>
    <p class="offer-detail" aria-live="polite" hidden></p><p class="offer-proof" hidden></p>
    <details class="radar-box">
      <summary>Radar de compra</summary>
      <div class="radar-data">Consultando preços…</div>
    </details>
    <details class="buy-verdict" data-kind="pending">
      <summary><span>Veredito</span><strong>Em análise</strong></summary>
      <p class="verdict-reason">Ainda não há dados confirmados suficientes para orientar a compra deste anúncio.</p>
      <p class="verdict-meta" hidden></p>
      <details><summary>Como avaliamos</summary>
        <p>Consideramos preço (30%), vendedor (25%), avaliações do produto (20%), entrega (15%) e garantia e suporte (10%). A comissão não entra na nota.</p>
        <p>Exigimos preço de menos de 24 horas, 7 dias anteriores com registros nos últimos 30 dias e 10 avaliações. Abaixo de 60 pontos, de 80% de reputação ou de 3 estrelas, orientamos evitar. A partir de 75 pontos, sem bloqueios e sem superar a média de preço, orientamos comprar. Nos demais casos com dados completos, orientamos esperar.</p>
        <p>A entrega considera uma cotação de referência. Confirme o vendedor, o preço e o frete para seu CEP antes de comprar.</p>
      </details>
    </details>
    ${detailsHtml}
    <a class="product-button" href="${escape(item.link)}" target="_blank" rel="noopener sponsored" aria-label="Ver oferta: ${escape(item.name)} (abre em nova aba)">VER OFERTA ↗</a></div>
  </article>`;}).join('');
  const options = [...categories.keys()].map(name => `<option value="${escape(name)}">${escape(name)}</option>`).join('');
  const links = [...categories].map(([name, item]) => `<a class="category" href="#${item.id}" data-filter="${escape(name)}">
    <img loading="lazy" src="${escape(item.image)}" alt=""><span class="category-name">${escape(name)} ↗</span></a>`).join('');
  const html = content => ({ element(element) { element.setInnerContent(content, { html: true }); } });
  const text = content => ({ element(element) { element.setInnerContent(content); } });
  const attribute = (name, value) => ({ element(element) { element.setAttribute(name, value); } });
  const sections = new Set(fields.sections.split(','));
  const visibility = name => ({ element(element) { if (!sections.has(name)) element.remove(); } });
  return applyBrand(new HTMLRewriter(),fields,nonce)
    .on('body', attribute('data-site-revision', String(site.revision)))
    .on('title', text(fields.seoTitle))
    .on('meta[name="description"]', attribute('content', fields.seoDescription))
    .on('meta[property="og:title"]', attribute('content', fields.seoTitle))
    .on('meta[property="og:description"]', attribute('content', fields.seoDescription))
    .on('meta[property="og:image"]', attribute('content', new URL(fields.banner, 'https://meccartplace.pages.dev/').href))
    .on('.hero-actions .primary-btn', text(fields.heroButton + ' ↗'))
    .on('#destaques', {element(element){
      if(!sections.has('featured')){element.remove();return;}
      if(promoted.length)element.prepend('<div class="featured-inner" id="editorial-aprovado"><h2>Escolhas da MECCARTPLACE</h2>'+promoted.map(item=>
        '<article class="featured-text"><h3>'+escape(item.title)+'</h3>'+
        item.caption.split(/\n\s*\n/u).filter(Boolean).map(part=>'<p>'+escape(part)+'</p>').join('')+
        '<a class="product-button" data-editorial-campaign="'+escape(item.campaignId)+'" data-editorial-product="'+escape(item.productId)+'" href="'+escape(item.url)+'" target="_blank" rel="noopener sponsored">Ver anúncio conferido ↗</a></article>'
      ).join('')+'</div>',{html:true});
    }})
    .on('#como-funciona', visibility('how'))
    .on('#sobre', visibility('about'))
    .on('a[href="#destaques"]', visibility('featured'))
    .on('a[href="#como-funciona"]', visibility('how'))
    .on('a[href="#sobre"]', visibility('about'))
    .on('.hero h1', html(escape(fields.headline) + ' <span>' + escape(fields.accent) + '</span>'))
    .on('.hero-copy', text(fields.intro))
    .on('.hero-visual', { element(element) { if (bannerStyle === 'text') element.remove(); } })
    .on('.hero-photo img', responsiveHero)
    .on('#categorias h2', text(fields.catalogTitle))
    .on('.featured-text h2', text(fields.featuredTitle))
    .on('.featured-text p', text(fields.featuredText))
    .on('.featured-image img', attribute('src', fields.featuredImage))
    .on('.brand-message-inner p', text(fields.about))
    .on('.footer-copy', text(fields.footer))
    .on('a[href^="mailto:"]', attribute('href', 'mailto:' + fields.email))
    .on('#novidades', html(cards || '<p>Novos produtos em breve.</p>'))
    .on('#catalog-category', html('<option value="">Todas as categorias</option>' + options))
    .on('nav.categories', { element(element) { if (!sections.has('categories')) element.remove(); else element.setInnerContent(links, { html: true }); } })
    .transform(response);
}

