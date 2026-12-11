import { readSite } from '../lib/site.js';

function escape(value) {
  return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
}

export async function onRequestGet({ env, request }) {
  const page = await env.ASSETS.fetch(new URL("/", request.url).href);
  if (!page.ok) return page;
  const site = await readSite(env.TRAFFIC_DB);
  const headers = new Headers(page.headers);
  headers.set('Cache-Control', 'no-store');
  headers.delete('ETag');
  headers.delete('Content-Length');
  headers.delete('Last-Modified');
  headers.set('Content-Security-Policy', "default-src 'self'; script-src 'self'; style-src 'self' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' https://images.unsplash.com https://http2.mlstatic.com https://http2.mlstatic.com.br data:; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'; upgrade-insecure-requests");
  const response = new Response(page.body, { headers });
  if (!site.revision) return response;

  const fields = site.fields;
  const products = site.products.filter(product => product.visible);
  const categories = new Map();
  for (const product of products) {
    if (!categories.has(product.category)) categories.set(product.category, product);
  }
  const cards = products.map(item => `<article class="product-card" id="${item.id}" data-product="${item.id}" data-category="${escape(item.category)}">
    <div class="product-image"><img loading="lazy" src="${escape(item.image)}" alt="${escape(item.name)}">${new URL(item.image).hostname === 'images.unsplash.com' ? '<span class="image-note">Imagem ilustrativa</span>' : ''}</div>
    <div class="product-info"><span class="product-category">${escape(item.category)}</span>
    <h3>${escape(item.name)}</h3><p>${escape(item.description)}</p>
    <p class="offer-detail" aria-live="polite" hidden></p>
    <a class="product-button" href="${escape(item.link)}" target="_blank" rel="noopener sponsored">VER OFERTA ↗</a></div>
  </article>`).join('');
  const options = [...categories.keys()].map(name => `<option value="${escape(name)}">${escape(name)}</option>`).join('');
  const links = [...categories].map(([name, item]) => `<a class="category" href="#${item.id}" data-filter="${escape(name)}">
    <img loading="lazy" src="${escape(item.image)}" alt=""><span class="category-name">${escape(name)} ↗</span></a>`).join('');
  const html = content => ({ element(element) { element.setInnerContent(content, { html: true }); } });
  const text = content => ({ element(element) { element.setInnerContent(content); } });
  const attribute = (name, value) => ({ element(element) { element.setAttribute(name, value); } });
  return new HTMLRewriter()
    .on('.hero h1', html(escape(fields.headline) + ' <span>' + escape(fields.accent) + '</span>'))
    .on('.hero-copy', text(fields.intro))
    .on('.hero-photo img', attribute('src', fields.banner))
    .on('#categorias h2', text(fields.catalogTitle))
    .on('.featured-text h2', text(fields.featuredTitle))
    .on('.featured-text p', text(fields.featuredText))
    .on('.featured-image img', attribute('src', fields.featuredImage))
    .on('.brand-message-inner p', text(fields.about))
    .on('.footer-copy', text(fields.footer))
    .on('a[href^="mailto:"]', attribute('href', 'mailto:' + fields.email))
    .on('#novidades', html(cards || '<p>Novos produtos em breve.</p>'))
    .on('#catalog-category', html('<option value="">Todas as categorias</option>' + options))
    .on('nav.categories', html(links))
    .transform(response);
}
