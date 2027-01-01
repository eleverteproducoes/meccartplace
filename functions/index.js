import { publicAssetUrl } from '../lib/editorial/public-domain.js';
import { automaticVitrine, vitrinePreviewOrigin } from '../lib/automatic-publication.js';
import { applyBrand, brandNonce, brandHeaders } from '../lib/brand-render.js';
import { reorderMain } from '../lib/page-layout.js';
import { readSite } from '../lib/site.js';
import { initialSite } from '../lib/defaults.js';
import { publishedProducts,publishedDetailPath,publishedImagePath } from '../assets/published-catalog.js';
import { brandValues } from '../assets/brand-model.js';
import { editorialCardPhoto } from '../lib/editorial/storefront-photos.js';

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
  // Replace only known legacy decorative images; keep explicit Studio banners.
  const legacyBanner = banner.origin === 'https://images.unsplash.com' &&
    ['/photo-1541643600914-78b084683601','/photo-1490481651871-ab68de25d43d'].includes(banner.pathname);
  const responsiveHero = {
    element(element) {
      if (legacyBanner) {
        element.setAttribute('src','/assets/hero-technology.svg');
        element.setAttribute('alt','Arte editorial abstrata de tecnologia');
        return;
      }
      element.setAttribute('src', fields.banner);
      element.setAttribute('alt','Imagem editorial da MECCARTPLACE');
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
  // Presentation-only prioritisation; published visibility and relative order of
  // every other product remain unchanged. No editorial promotion or DB write.
  const knownProduct = item => publishedProducts.find(p => p.link === item.link && p.image === item.image);
  const redmiIndex = products.findIndex(item => knownProduct(item)?.slug === 'redmi-buds-6-play');
  if (redmiIndex > 0) products.unshift(products.splice(redmiIndex, 1)[0]);
  const facts = {
    'redmi-buds-6-play': ['Bluetooth 5.4 para conexão sem fio','Até 36 h com recargas no estojo, segundo a Xiaomi'],
    'apple-usbc-20w': ['Conexão USB-C de 20 W','Para aparelhos compatíveis; cabo vendido separadamente'],
    'samsung-windfree': ['12.000 BTU, tecnologia Inverter','Modo WindFree e Wi-Fi; 220 V, somente frio'],
  };
  const categories = new Map();
  for (const product of products) {
    if (!categories.has(product.category)) categories.set(product.category, product);
  }
  const cards = products.map(item => {
    const path=publishedDetailPath(item.link);const detailsHtml=path?'<a class="product-detail-link product-secondary-link" href="'+path+'">'+(path==='/produto/apple-usbc-20w'?'Ver análise e compatibilidade':'Ver análise e ficha técnica')+' →</a>':'';
    const official=editorialCardPhoto(item);
    const known=knownProduct(item), benefits=known&&facts[known.slug];
    const benefitsHtml=benefits?`<ul class="product-benefits" aria-label="Características do produto">${benefits.map(fact=>`<li>${escape(fact)}</li>`).join('')}</ul>`+(item.description!==known.description?`<p>${escape(item.description)}</p>`:''):`<p>${escape(item.description)}</p>`;
    const gallery = [official?.src || item.image, ...(Array.isArray(item.images) ? item.images : [])].filter((v, idx, arr) => v && arr.indexOf(v) === idx);
    const thumbs = gallery.length > 1
      ? `<div class="product-thumbs" role="group" aria-label="Fotos de ${escape(item.name)}">${gallery.map((src, idx) => `<button type="button" class="product-thumb${idx === 0 ? ' is-active' : ''}" data-src="${escape(src)}" aria-pressed="${idx === 0}" aria-label="Foto ${idx + 1} de ${escape(item.name)}"><img loading="lazy" src="${escape(src)}" alt=""></button>`).join('')}</div>`
      : '';
    return `<article class="product-card" id="${item.id}" data-product="${item.id}" data-category="${escape(item.category)}">
    <div class="product-image">${topIds.has(item.id) ? '<span class="product-badge">Mais clicado</span>' : ''}<img loading="${known?.slug === 'redmi-buds-6-play' ? 'eager' : 'lazy'}" src="${escape(official?.src || item.image)}" alt="${escape(official?.alt || ((publishedImagePath(item.image)?'Ilustração gerada por IA: ':'')+item.name))}"${official?' data-editorial-fallback="'+escape(item.image)+'" data-fallback-alt="'+escape('Ilustração gerada por IA: '+item.name)+'"':''}>${official ? '<span class="image-note">'+escape(official.credit)+'</span>' : publishedImagePath(item.image) ? '<span class="image-note">Ilustração por IA</span>' : item.image.startsWith('https://images.unsplash.com/') ? '<span class="image-note">Imagem ilustrativa</span>' : ''}${thumbs}</div>
    <div class="product-info"><span class="product-category">${escape(item.category)}</span>
    <h3>${escape(item.name)}</h3>${benefitsHtml}
    <p class="offer-detail" aria-live="polite" hidden></p><p class="offer-proof" hidden></p><p class="quote-unavailable">Preço a confirmar na loja.</p>
    <details class="buy-verdict" data-kind="pending">
      <summary><span>Veredito</span><strong>Dados insuficientes</strong></summary>
      <p class="verdict-reason">Sem evidência suficiente para recomendar a compra.</p>
      <p class="verdict-meta" hidden></p>
    </details>
    <a class="product-button" href="${escape(item.link)}" target="_blank" rel="noopener sponsored" aria-label="Ver oferta: ${escape(item.name)} (abre em nova aba)">VER OFERTA ↗</a>
    <p class="card-disclosure">Link de afiliado: podemos receber comissão, sem custo adicional para você.</p>
    ${detailsHtml}
    <details class="product-secondary">
      <summary>Alertas e radar</summary>
      <div class="product-secondary-actions">
        <details class="radar-box">
      <summary>Radar de compra</summary>
      <div class="radar-data">Preço e histórico ainda não confirmados.</div>
        </details>
      </div>
    </details></div>
  </article>`;}).join('');
  const options = [...categories.keys()].map(name => `<option value="${escape(name)}">${escape(name)}</option>`).join('');
  const links = '<a class="category" href="#novidades" data-filter="" role="button" aria-pressed="true"><span class="category-name">Todas</span></a>' + [...categories].map(([name, item]) => `<a class="category" href="#${item.id}" data-filter="${escape(name)}" role="button" aria-pressed="false"><span class="category-name">${escape(name)}</span></a>`).join('');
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
    .on('meta[property="og:image"]', attribute('content', publicAssetUrl(fields.banner)))
    .on('.hero-actions .primary-btn', { element(element) {
      const defaultLabel=fields.heroButton === 'EXPLORAR CATEGORIAS';
      element.setInnerContent((defaultLabel ? 'VER PRODUTOS' : fields.heroButton) + ' ↗');
      element.setAttribute('href', defaultLabel ? '#novidades' : '#categorias');
    } })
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
    .on('.hero h1', html(fields.headline===initialSite.fields.headline && fields.accent===initialSite.fields.accent ? 'Descubra boas <span>escolhas.</span>' : escape(fields.headline) + ' <span>' + escape(fields.accent) + '</span>'))
    .on('.hero-copy', text(fields.intro===initialSite.fields.intro ? 'Explore nossa seleção. Preço, frete e compra são confirmados na loja parceira.' : fields.intro))
    .on('.hero-visual', { element(element) { if (bannerStyle === 'text') element.remove(); } })
    .on('.hero-photo img', responsiveHero)
    .on('#categorias > .catalog-heading h2', text(fields.catalogTitle))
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

