import { readSite } from './site.js';
import { accessToken, previewOrigin } from './meli-oauth.js';
import { campaignHistoryEnabled, publicExactHistoryBasis } from './campaign-offer-history.js';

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

// Public marketplace identifiers independently checked with the official affiliate
// link builder and the seller's offer. This binding affects review quotes only.
const previewAsad = Object.freeze({
  productId:'lattafa-asad', link:'https://meli.la/1Q7336B',
  catalogId:'MLB51189130', itemId:'MLB5702886239', sellerId:3834297197,
});
export function previewReviewListing(product) {
  return product?.id===previewAsad.productId&&product.link===previewAsad.link?previewAsad:null;
}

function reviewListing(env,product){
  const verified=env.MELI_OAUTH_ORIGIN===previewOrigin&&previewReviewListing(product);
  if(verified)return verified;
  const catalog=JSON.parse(env.MELI_AFFILIATE_OFFERS||'{}');
  const config=Object.hasOwn(catalog,product.id)?catalog[product.id]:null;
  const matches=Array.isArray(config?.offers)?config.offers.filter(o=>o?.link===product.link&&approvedLink(o.link)&&/^MLB\d+$/.test(o.itemId)):[];
  const ids=[...new Set(matches.map(o=>o.itemId))];
  return ids.length===1&&/^MLB\d+$/.test(config?.catalogId)?{itemId:ids[0],catalogId:config.catalogId}:null;
}

// A single live check, on the exact listing mapped to this affiliate link.
export async function checkReviewListing(env, product, { descriptions=false }={}){
  const config=reviewListing(env,product);
  if(!config)return {state:'unmapped'};
  const id=config.itemId,deadline=AbortSignal.timeout(9000),token=await accessToken(env,{refresh:false});
  const item=await readMarketplace('/items/'+id,token,deadline);
  if(!item||item.id!==id||item.catalog_product_id!==config.catalogId||item.status!=='active'||item.condition!=='new'||
    !Number.isFinite(item.available_quantity)||item.available_quantity<=0||!Number.isSafeInteger(item.seller_id)||item.seller_id<=0||
    typeof item.title!=='string'||!item.title.trim()||
    (config.sellerId&&item.seller_id!==config.sellerId))return {state:'unavailable'};
  const [sale,seller,description]=await Promise.all([
    readMarketplace('/items/'+id+'/sale_price?context=channel_marketplace',token,deadline),
    readMarketplace('/users/'+item.seller_id,token,deadline),
    descriptions?readMarketplace('/items/'+id+'/description',token,deadline):null,
  ]);
  const rating=seller?.seller_reputation?.level_id;
  const label=String(sale?.amount??'');
  if(sale?.currency_id!=='BRL'||!/^\d{1,6}(?:\.\d{1,2})?$/.test(label)||!(sale.amount>0)||
    Number(seller?.id)!==item.seller_id||!['5_green','4_light_green','3_yellow'].includes(rating))
    return {state:'unavailable'};
  // A price limited to a promotion, customer, or period is not treated as a general public amount.
  const policy=sale.conditions||{};
  if(policy.eligible===false||sale.metadata?.promotion_id||sale.metadata?.promotion_type||
    ['start_time','end_time','eligible_customer_type'].some(key=>policy[key])||
    (Array.isArray(policy.context_restrictions)&&policy.context_restrictions.some(x=>x!=='channel_marketplace')))
    return {state:'unavailable'};
  const auditBasis=campaignHistoryEnabled(env)?publicExactHistoryBasis(item,sale):null;
  return {state:'verified',amount:Math.round(Number(label)*100),itemId:id,catalogId:config.catalogId,
    ...(auditBasis?{auditBasis}:{}),
    seller:item.seller_id,title:item.title.trim().slice(0,180),description:String(description?.plain_text||'').trim().slice(0,4096),
    listing:'https://produto.mercadolivre.com.br/MLB-'+id.slice(3)};
}

export async function scanOffers(env, links = new Map()) {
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

  const products = (await readSite(env.TRAFFIC_DB)).products.filter(p=>p.visible).map(p=>{ links.set(p.id,p.link); return p.id; });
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
      candidates.push({ price: sale.amount, link: offer.link, rating });
    }
    const best = candidates.sort((a, b) =>
      a.price - b.price || b.rating.localeCompare(a.rating)
    )[0];
    if (best) results.push([product, { price: best.price, link: best.link }]);
  }
  return Object.fromEntries(results);
}
