import { applyBrand, brandNonce, brandHeaders } from '../lib/brand-render.js';
import { reorderMain } from '../lib/page-layout.js';
import { readSite } from '../lib/site.js';
import { brandValues } from '../assets/brand-model.js';

function escape(value) {
  return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
}

export async function onRequestGet({ env, request }) {
  const page = await env.ASSETS.fetch(new URL("/", request.url).href);
  if (!page.ok) return page;
  const site = await readSite(env.TRAFFIC_DB);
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
    const gallery = [item.image, ...(Array.isArray(item.images) ? item.images : [])].filter((v, idx, arr) => v && arr.indexOf(v) === idx);
    const thumbs = gallery.length > 1
      ? `<div class="product-thumbs" role="group" aria-label="Fotos de ${escape(item.name)}">${gallery.map((src, idx) => `<button type="button" class="product-thumb${idx === 0 ? ' is-active' : ''}" data-src="${escape(src)}" aria-label="Foto ${idx + 1} de ${escape(item.name)}"><img loading="lazy" src="${escape(src)}" alt=""></button>`).join('')}</div>`
      : '';
    return `<article class="product-card" id="${item.id}" data-product="${item.id}" data-category="${escape(item.category)}">
    <div class="product-image">${topIds.has(item.id) ? '<span class="product-badge">Mais clicado</span>' : ''}<img loading="lazy" src="${escape(item.image)}" alt="${escape(item.name)}">${item.image.startsWith('https://images.unsplash.com/') ? '<span class="image-note">Imagem ilustrativa</span>' : ''}${thumbs}</div>
    <div class="product-info"><span class="product-category">${escape(item.category)}</span>
    <h3>${escape(item.name)}</h3><p>${escape(item.description)}</p>
    <p class="offer-detail" aria-live="polite" hidden></p>
    <a class="product-button" href="${escape(item.link)}" target="_blank" rel="noopener sponsored" aria-label="Ver oferta no Mercado Livre: ${escape(item.name)} (abre em nova aba)">Ver oferta no Mercado Livre ↗</a></div>
  </article>`;}).join('');
  const options = [...categories.keys()].map(name => `<option value="${escape(name)}">${escape(name)}</option>`).join('');
  const links = [...categories].map(([name, item]) => `<a class="category" href="#${item.id}" data-filter="${escape(name)}">
    <img loading="lazy" src="${escape(item.image)}" alt=""><span class="category-name">${escape(name)} ↗</span></a>`).join('');
  const html = content => ({ element(element) { element.setInnerContent(content, { html: true }); } });
  const text = content => ({ element(element) { element.setInnerContent(content); } });
  const attribute = (name, value) => ({ element(element) { element.setAttribute(name, value); } });
  const sections = new Set(fields.sections.split(','));
  const visibility = name => ({ element(element) { if (!sections.has(name)) element.remove(); } });
  const rewriter=applyBrand(new HTMLRewriter(),fields,nonce);
  if(new URL(request.url).hostname==='feature-control-theme.meccartplace.pages.dev'){
    rewriter.on('#categorias .affiliate-disclosure',{
      element(element){
        element.after(
          '<p class="affiliate-disclosure"><a class="catalog-button" href="https://www.magazinevoce.com.br/magazinemeccartplace/" target="_blank" rel="noopener sponsored" aria-label="Visitar nossa vitrine parceira (abre em nova aba)">Visitar nossa vitrine parceira <span aria-hidden="true">↗</span></a></p>',
          {html:true}
        );
      },
    });
  }
  return rewriter
    .on('body', attribute('data-site-revision', String(site.revision)))
    .on('title', text(fields.seoTitle))
    .on('meta[name="description"]', attribute('content', fields.seoDescription))
    .on('meta[property="og:title"]', attribute('content', fields.seoTitle))
    .on('meta[property="og:description"]', attribute('content', fields.seoDescription))
    .on('meta[property="og:image"]', attribute('content', new URL(fields.banner, 'https://meccartplace.pages.dev/').href))
    .on('.hero-actions .primary-btn', text(fields.heroButton + ' ↗'))
    .on('#destaques', visibility('featured'))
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
