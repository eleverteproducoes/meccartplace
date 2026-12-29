import { readSite } from './site.js';
import { productIdentitySnapshot,sellerListing,readCatalogProof } from './official-price-identity.js';
import { accessToken } from './meli-oauth.js';

async function readMarketplace(path, token, deadline) {
  try {
    const response = await fetch('https://api.mercadolibre.com' + path, {
      headers: { Accept: 'application/json', Authorization: 'Bearer ' + token },
      redirect: 'error',
      signal: AbortSignal.any([deadline, AbortSignal.timeout(4000)]),
    });
    if (response.status === 404) return null;
    if (!response.ok) throw new Error('MELI_API_HTTP_' + response.status);
    const data = await response.json();
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('MELI_API_INVALID_RESPONSE');
    return data;
  } catch (error) {
    if (/^MELI_API_(?:HTTP_\d{3}|INVALID_RESPONSE)$/.test(error?.message || '')) throw error;
    throw new Error('MELI_API_UNAVAILABLE');
  }
}

function approvedLink(value) {
  if (typeof value !== 'string') return false;
  try {
    const url = new URL(value);
    return url.origin === 'https://meli.la' && /^\/[A-Za-z0-9]+$/.test(url.pathname)
      && !url.username && !url.password && !url.search && !url.hash;
  } catch {
    return false;
  }
}

export async function approvedGallery(env, product) {
  const catalog = JSON.parse(env.MELI_AFFILIATE_OFFERS || '{}');
  const config = catalog?.[product.id];
  if (!/^MLB\d+$/.test(config?.catalogId) || !Array.isArray(config.offers)) return null;
  const offer = config.offers.find(item => item?.link === product.link && approvedLink(item.link) && /^MLB\d+$/.test(item.itemId));
  if (!offer) return null;
  const token = await accessToken(env, {refresh:false});
  const item = await readMarketplace('/items/' + offer.itemId, token, AbortSignal.timeout(8000));
  if (item?.id !== offer.itemId || item.catalog_product_id !== config.catalogId || item.status !== 'active') return null;
  const urls = (Array.isArray(item.pictures) ? item.pictures : []).map(picture => picture?.secure_url)
    .filter(url => typeof url === 'string' && /^https:\/\/http2\.mlstatic\.com(?:\.br)?\/[A-Za-z0-9._/-]+$/.test(url));
  return [...new Set(urls)].slice(0, 8);
}

export async function scanOffers(env, links = new Map(),{includeIdentity=false}={}) {
  if (!env.MELI_AFFILIATE_OFFERS) {
    throw new Error('Integração Mercado Livre não configurada');
  }

  let catalog;
  try {
    catalog = JSON.parse(env.MELI_AFFILIATE_OFFERS);
  } catch {
    throw new Error('Configuração de ofertas inválida');
  }
  if (!catalog || typeof catalog !== 'object' || Array.isArray(catalog)) {
    throw new Error('Configuração de ofertas inválida');
  }

  const site=await readSite(env.TRAFFIC_DB),visible=site.products.filter(p=>p.visible);
  const products=visible.map(p=>{links.set(p.id,p.link);return p.id;});
  const observedProofs=new Map();
  if(includeIdentity)for(const p of visible)observedProofs.set(p.id,await readCatalogProof(env.TRAFFIC_DB,p));
  const configuredProducts = products.filter(product => Object.hasOwn(catalog, product));
  const candidatesByProduct = new Map();
  for (const product of configuredProducts) {
    const config = catalog[product];
    if (!/^MLB\d+$/.test(config?.catalogId) || !Array.isArray(config.offers) || !config.offers.length
      || config.offers.length > 4
      || !config.offers.every(offer => /^MLB\d+$/.test(offer?.itemId) && approvedLink(offer.link))) {
      throw new Error('Configuração de ofertas inválida');
    }
    candidatesByProduct.set(product, config);
  }
  if (!candidatesByProduct.size) throw new Error('Configuração de ofertas inválida');

  const token = await accessToken(env);
  const deadline = AbortSignal.timeout(75000);
  const sellerRequests = new Map();

  const results = [];
  for (const [product, config] of candidatesByProduct) {
    const candidates = [];
    for (const offer of config.offers) {
      const item = await readMarketplace('/items/' + offer.itemId, token, deadline);
      if (!item || item.id !== offer.itemId || item.catalog_product_id !== config.catalogId
        || item.status !== 'active' || item.condition !== 'new'
        || !Number.isFinite(item.available_quantity) || item.available_quantity <= 0
        || !Number.isSafeInteger(item.seller_id) || item.seller_id <= 0) continue;
      if (!sellerRequests.has(item.seller_id)) {
        sellerRequests.set(item.seller_id, await readMarketplace('/users/' + item.seller_id, token, deadline));
      }
      const rating = sellerRequests.get(item.seller_id)?.seller_reputation?.level_id;
      if (!['5_green', '4_light_green', '3_yellow'].includes(rating)) continue;
      const sale = await readMarketplace('/items/' + offer.itemId + '/sale_price?context=channel_marketplace', token, deadline);
      if (!sale || sale.currency_id !== 'BRL' || !Number.isFinite(sale.amount) || sale.amount <= 0) continue;
      const p=visible.find(x=>x.id===product),proof=observedProofs.get(product);
      // A listing-wide sale_price does not identify a selected variant. Keep
      // explicit multi-variant listings as raw evidence only in Preview.
      const ambiguousVariation=item.variations!=null&&(!Array.isArray(item.variations)||item.variations.length>1);
      const identity=includeIdentity?{ambiguousVariation,itemId:item.id,catalogId:item.catalog_product_id,sellerId:item.seller_id,listing:sellerListing(item.id),
        productSnapshot:productIdentitySnapshot(p),siteRevision:site.revision,proofVerifiedAt:proof?.verified_at??null,proofListing:proof?.listing??null}:undefined;
      candidates.push({ price: sale.amount, link: offer.link, rating,identity });
    }
    const best = candidates.sort((a, b) =>
      a.price - b.price || b.rating.localeCompare(a.rating)
    )[0];
    if (best) results.push([product, { price: best.price, link: best.link,...(includeIdentity?{identity:best.identity}:{}) }]);
  }
  return Object.fromEntries(results);
}
