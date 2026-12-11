import { readSite } from './site.js';
import { accessToken } from './meli-oauth.js';

async function readMarketplace(path, token) {
  const response = await fetch('https://api.mercadolibre.com' + path, {
    headers: { Authorization: 'Bearer ' + token },
    signal: AbortSignal.timeout(4000),
  });
  if (!response.ok) throw new Error('Falha ao consultar o Mercado Livre');
  return response.json();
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

export async function scanOffers(env) {
  if (!env.MELI_AFFILIATE_OFFERS) {
    throw new Error('Integração Mercado Livre não configurada');
  }

  const token = await accessToken(env);
  let catalog;
  try {
    catalog = JSON.parse(env.MELI_AFFILIATE_OFFERS);
  } catch {
    throw new Error('Configuração de ofertas inválida');
  }
  const products = (await readSite(env.TRAFFIC_DB)).products.filter(p=>p.visible).map(p=>p.id);
  const sellerRequests = new Map();

  const results = await Promise.all(products.map(async product => {
    const config = catalog?.[product];
    if (!/^MLB\d+$/.test(config?.catalogId) || !Array.isArray(config.offers)) return;
    // Only rank announcements with an approved affiliate link and an exact catalog match.
    const candidates = await Promise.all(config.offers.slice(0, 4).map(async offer => {
      if (!/^MLB\d+$/.test(offer?.itemId) || !approvedLink(offer.link)) return;
      try {
        const item = await readMarketplace('/items/' + offer.itemId, token);
        if (item.id !== offer.itemId || item.catalog_product_id !== config.catalogId
          || item.status !== 'active' || item.condition !== 'new' || item.currency_id !== 'BRL'
          || !(item.available_quantity > 0) || !Number.isFinite(item.price) || item.price <= 0
          || !Number.isSafeInteger(item.seller_id) || item.seller_id <= 0) return;
        if (!sellerRequests.has(item.seller_id)) {
          sellerRequests.set(item.seller_id, readMarketplace('/users/' + item.seller_id, token));
        }
        const { seller_reputation: reputation } = await sellerRequests.get(item.seller_id);
        if (!['5_green', '4_light_green'].includes(reputation?.level_id)) return;
        return { price: item.price, link: offer.link, rating: reputation.level_id };
      } catch {
        return;
      }
    }));
    const best = candidates.filter(Boolean).sort((a, b) =>
      a.price - b.price || b.rating.localeCompare(a.rating)
    )[0];
    if (best) return [product, { price: best.price, link: best.link }];
  }));

  const offers = Object.fromEntries(results.filter(Boolean));
  return offers;
}
