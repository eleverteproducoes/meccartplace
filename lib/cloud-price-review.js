import { MAX_CENTS } from '../assets/finance-model.js';

const DAY = 86400000;
const WEEK = 7 * DAY;
const PROVIDERS = new Set(['mercadolivre', 'magalu', 'meta']);

export async function ensureCloudPriceReview(db) {
  await db.prepare(`CREATE TABLE IF NOT EXISTS offer_cloud_comparisons (
    product_id TEXT NOT NULL, affiliate_link TEXT NOT NULL, product_name TEXT NOT NULL,
    reference_url TEXT NOT NULL, provider TEXT NOT NULL, checked_at INTEGER NOT NULL,
    amount INTEGER NOT NULL, gtin TEXT NOT NULL DEFAULT '', payment TEXT NOT NULL DEFAULT '',
    PRIMARY KEY (product_id, affiliate_link, reference_url, checked_at))`).run();
}

export function comparisonIdentity(product, offer) {
  const gtin = String(product.gtin || product.gtin14 || product.gtin13 || product.gtin12 || product.gtin8 || '');
  const valid = /^(?:\d{8}|\d{12,14})$/.test(gtin) && !/^0+$/.test(gtin)
    && [...gtin].reverse().reduce((sum, d, i) => sum + Number(d) * (i % 2 ? 3 : 1), 0) % 10 === 0;
  const specs = [offer.priceSpecification].flat().filter(Boolean);
  const spec = specs.length === 1 ? specs[0] : null;
  // Do not infer a payment condition from allowed methods, the headline or the price.
  const allowed = new Map([['pix','Pix'],['boleto','Boleto']]);
  const method = String(spec?.paymentMethod || '').toLowerCase();
  const payment = spec && spec.priceCurrency === 'BRL' && Number(spec.price) === Number(offer.price)
    && !spec.eligibleQuantity && !spec.eligibleTransactionVolume && !spec.eligibleCustomerType
    && !spec.billingDuration && !spec.billingIncrement && !spec.priceType
    ? allowed.get(method) || '' : '';
  return { gtin: valid ? gtin.padStart(14, '0') : '', payment };
}

export async function recordCloudComparison(db, product, url, provider, observation, checkedAt) {
  await db.prepare(`INSERT OR IGNORE INTO offer_cloud_comparisons
    (product_id,affiliate_link,product_name,reference_url,provider,checked_at,amount,gtin,payment)
    VALUES(?,?,?,?,?,?,?,?,?)`).bind(product.id, product.link, product.name, url, provider, checkedAt,
      observation.amount, observation.gtin || '', observation.payment || '').run();
}

function evidence(row) {
  return { amount:row.amount, checkedAt:row.checked_at, referenceUrl:row.reference_url, provider:row.provider, payment:row.payment || '' };
}

export function evaluateCloudPrices(rows, now) {
  const valid = rows.filter(r => PROVIDERS.has(r.provider) && Number.isSafeInteger(r.amount) && r.amount > 0 && r.amount <= MAX_CENTS
    && r.checked_at >= now-WEEK && r.checked_at <= now && /^https:\/\/[^\s]+$/i.test(r.reference_url))
    .sort((a,b) => b.checked_at-a.checked_at || a.reference_url.localeCompare(b.reference_url));
  const current = [...new Map(valid.filter(r => ['available','changed'].includes(r.last_result)
    && r.last_checked === r.checked_at && r.checked_at >= now-DAY)
    .map(r => [r.reference_url,r])).values()];
  const groups = new Map();
  for (const r of current) {
    if (!r.gtin || !['Pix','Boleto'].includes(r.payment)) continue;
    const key = r.gtin + '|' + r.payment;
    const group = groups.get(key) || new Map();
    const previous = group.get(r.provider);
    if (!previous || r.amount < previous.amount) group.set(r.provider,r);
    groups.set(key,group);
  }
  const comparable = [...groups.values()].filter(g => g.size >= 2);
  const confirmedGtins = new Set(current.map(row => row.gtin).filter(Boolean));
  if (comparable.length === 1 && confirmedGtins.size === 1) {
    const offers = [...comparable[0].values()].sort((a,b) => a.amount-b.amount || a.provider.localeCompare(b.provider));
    const best = offers[0];
    return { status:'cross_store', reason: offers[0].amount === offers[1].amount
      ? 'Empate no menor preço entre as fontes verificadas, na mesma variante e forma de pagamento. Sem frete.'
      : 'Menor preço entre as fontes verificadas, na mesma variante e forma de pagamento. Sem frete.',
      current:evidence(best), offers:offers.map(evidence) };
  }
  for (const r of current) {
    const previous = valid.find(p => p.reference_url === r.reference_url && p.checked_at < r.checked_at
      && p.gtin === r.gtin && p.payment === r.payment);
    if (previous) return { status:'history_only',
      reason:'Comparação dos preços anunciados no mesmo link. Não determina a melhor loja nem inclui frete.' + (!r.payment ? ' A forma de pagamento não foi confirmada.' : ''),
      current:evidence(r), previous:evidence(previous), deltaCents:r.amount-previous.amount };
  }
  return { status:'insufficient', reason:current.length
    ? 'Faltam ofertas recentes de lojas distintas com variante e pagamento iguais, ou uma segunda observação do mesmo link.'
    : 'Nenhuma cotação agendada válida nas últimas 24 horas.', current:current[0] ? evidence(current[0]) : null };
}

export async function cloudPriceReview(db, product, now) {
  const history = await db.prepare(`SELECT q.*, c.result AS last_result,c.checked_at AS last_checked
    FROM offer_cloud_comparisons q LEFT JOIN offer_reference_checks c
      ON c.product_id=q.product_id AND c.reference_url=q.reference_url
    WHERE q.product_id=? AND q.affiliate_link=? AND q.product_name=? AND q.checked_at BETWEEN ? AND ?
    ORDER BY q.checked_at DESC LIMIT 120`).bind(product.id,product.link,product.name,now-WEEK,now).all();
  return evaluateCloudPrices(history.results || [], now);
}
