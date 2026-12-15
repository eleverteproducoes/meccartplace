import { directOfferUrl, dueFallback } from './offer-fallback.js';
import { MAX_CENTS } from '../assets/finance-model.js';
import { ensureOfferHistory } from './offer-history.js';
import { ensureMarketing } from './marketing.js';
import { comparisonIdentity, ensureCloudPriceReview, recordCloudComparison } from './cloud-price-review.js';
import { readStoreAutopilot } from './store-autopilot.js';

const period = 6 * 3600000;
const allowedHosts = new Set([
  'meli.la', 'mercadolivre.com.br', 'www.mercadolivre.com.br', 'produto.mercadolivre.com.br',
  'magazinevoce.com.br', 'www.magazinevoce.com.br', 'magazineluiza.com.br', 'www.magazineluiza.com.br',
  'divulgador.magalu.com', 'facebook.com', 'www.facebook.com', 'm.facebook.com', 'instagram.com', 'www.instagram.com',
]);

function publicUrl(value) {
  const url = URL.parse(value);
  return url && url.protocol === 'https:' && !url.username && !url.password && !url.port && allowedHosts.has(url.hostname) ? url : null;
}

function provider(host) {
  if (/mercadolivre\.com\.br$/.test(host) || host === 'meli.la') return 'mercadolivre';
  if (/magazineluiza\.com\.br$|magazinevoce\.com\.br$|^divulgador\.magalu\.com$/.test(host)) return 'magalu';
  return 'meta';
}

function structuredProducts(html) {
  const products = [];
  for (const match of html.matchAll(/<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    let node;
    try { node = JSON.parse(match[1]); } catch { continue; }
    const nodes = Array.isArray(node) ? node : Array.isArray(node?.['@graph']) ? node['@graph'] : [node];
    for (const item of nodes) if ([item?.['@type']].flat().includes('Product')) products.push(item);
  }
  return products;
}

async function boundedHtml(response) {
  const reader = response.body?.getReader();
  if (!reader) return '';
  const decoder = new TextDecoder();
  let chunks = '';
  let bytes = 0;
  try {
    while (bytes <= 512000) {
      const { done, value } = await reader.read();
      if (done) return chunks + decoder.decode();
      bytes += value.byteLength;
      if (bytes <= 512000) chunks += decoder.decode(value, { stream:true });
    }
    return chunks;
  } finally { await reader.cancel().catch(() => {}); }
}

const oneDay = 86400000;

async function saveCloudPrice(db, product, referenceUrl, amount, now) {
  const source = provider(new URL(referenceUrl).hostname);
  const normalizedSource = source === 'meta' ? 'facebook' : source;
  const previous = await db.prepare(`SELECT h.amount,h.checked_at FROM offer_price_history h
    JOIN offer_price_sources s USING(observation_id)
    WHERE h.product_id=? AND h.affiliate_link=? AND s.reference_url=?
    ORDER BY h.checked_at DESC,h.observation_id DESC LIMIT 1`)
    .bind(product.id, product.link, referenceUrl).first();
  const minimumAge = previous?.amount === amount ? oneDay : 0;
  if (previous && now - previous.checked_at < minimumAge) return false;
  const id = crypto.randomUUID();
  const note = 'Coleta automática do Worker Cloudflare';
  const result = await db.batch([
    db.prepare('INSERT OR IGNORE INTO offer_price_history(product_id,affiliate_link,observation_id,amount,checked_at) VALUES(?,?,?,?,?)')
      .bind(product.id, product.link, id, amount, now),
    db.prepare('INSERT OR IGNORE INTO offer_price_sources(observation_id,source,reference_url,note,updated_at) VALUES(?,?,?,?,?)')
      .bind(id, normalizedSource, referenceUrl, note, now),
  ]);
  return Boolean(result[0]?.meta?.changes);
}

const comparable = value => String(value || '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

export async function inspectReference(ref, name, {directOnly=false}={}) {
  let url = publicUrl(ref);
  if (!url || (directOnly&&!directOfferUrl(url.href))) return { result:'unsupported' };
  const source = provider(url.hostname);
  const signal = AbortSignal.timeout(6500);
  try {
    for (let hop = 0; hop < 4; hop++) {
      const response = await fetch(url, { redirect:'manual', signal, headers:{ Accept:'text/html' } });
      if ([301,302,303,307,308].includes(response.status)) {
        const location = response.headers.get('Location');
        await response.body?.cancel().catch(() => {});
        url = location && publicUrl(new URL(location, url));
        if (!url || (directOnly&&!directOfferUrl(url.href)) || provider(url.hostname) !== source) return { result:'unsupported' };
        continue;
      }
      if ([404,410].includes(response.status)) {
        await response.body?.cancel().catch(() => {});
        return { result:'gone' };
      }
      if (!response.ok || !response.headers.get('Content-Type')?.includes('text/html')) {
        await response.body?.cancel().catch(() => {});
        return { result:'unknown' };
      }
      const products = structuredProducts(await boundedHtml(response));
      const matching = products.filter(item => comparable(item.name) && comparable(item.name) === comparable(name));
      if (matching.length !== 1) return { result:'unknown' };
      const listing = matching[0];
      const offers = [listing.offers].flat().filter(item => item?.['@type'] === 'Offer' && item.priceCurrency === 'BRL');
      if (offers.length !== 1) return { result:'unknown' };
      const offer = offers[0];
      const availability = String(offer.availability || '').split(/[\/#]/).at(-1);
      if (['OutOfStock','SoldOut','Discontinued'].includes(availability)) return { result:'unavailable' };
      const raw = String(offer.price || '');
      const amount = /^\d{1,7}(?:\.\d{1,2})?$/.test(raw) ? Math.round(Number(raw) * 100) : 0;
      if (availability !== 'InStock' || amount < 1 || amount > MAX_CENTS) return { result:'unknown' };
      return { result:'available', amount, ...comparisonIdentity(listing, offer), description:cleanListingDescription(listing.description) };
    }
  } catch {}
  return { result:'unknown' };
}

export function cleanListingDescription(text) {
  if (typeof text !== 'string') return '';
  const clean = text.trim().replace(/\s+/g, ' ');
  if (clean.length < 40 || /[<>]|https?:|www\.|&(?:#|[a-z]+;)|R\$|\d\s*%|[\w.+-]+@[\w.-]+|\b(?:cupom|desconto|esgotado|estoque|frete|garantia|parcelas|compre|vendas|mais vendido)\b/i.test(clean)) return '';
  return clean.length <= 500 ? clean : clean.slice(0, 497).replace(/\s+\S*$/, '') + '…';
}

export async function ensureReferenceAudit(db) {
  await ensureOfferHistory(db);
  await db.prepare(`CREATE TABLE IF NOT EXISTS offer_reference_checks (
    product_id TEXT NOT NULL, reference_url TEXT NOT NULL, observation_id TEXT NOT NULL,
    checked_at INTEGER NOT NULL, result TEXT NOT NULL, amount INTEGER NOT NULL,
    streak INTEGER NOT NULL, description TEXT NOT NULL DEFAULT '', PRIMARY KEY(product_id,reference_url))`).run();
}

export async function auditOfferReferences(db, site, now = Date.now(), {fallback=false}={}) {
  await Promise.all([ensureReferenceAudit(db), ensureMarketing(db), readStoreAutopilot(db), ensureCloudPriceReview(db)]);
  const { results: references } = await db.prepare(`WITH latest AS (
    SELECT h.*,s.reference_url,ROW_NUMBER() OVER (
      PARTITION BY h.product_id,h.affiliate_link,s.reference_url ORDER BY h.checked_at DESC,h.observation_id DESC
    ) AS position FROM offer_price_history h JOIN offer_price_sources s USING(observation_id)
    WHERE s.reference_url<>''
  )
  SELECT l.*,c.checked_at AS last_check FROM latest l
  LEFT JOIN offer_reference_checks c ON c.product_id=l.product_id AND c.reference_url=l.reference_url
  WHERE l.position=1 AND NOT EXISTS (
    SELECT 1 FROM offer_reference_checks fresh WHERE fresh.product_id=l.product_id AND fresh.reference_url=l.reference_url
      AND fresh.checked_at>?
  ) ORDER BY COALESCE(c.checked_at,0), l.checked_at DESC,l.observation_id`).bind(now - period).all();
  const visible = new Map(site.products.filter(p => p.visible).map(p => [p.id, p]));
  const candidates = references.filter(row => visible.get(row.product_id)?.link === row.affiliate_link).slice(0, 3);
  let paused = 0;
  let uncertain = 0;
  let collected = 0;
  for (const row of candidates) {
    const product = visible.get(row.product_id);
    const observation = await inspectReference(row.reference_url, product.name);
    if (['unknown','unsupported'].includes(observation.result)) uncertain++;
    const amount = observation.amount || 0;
    const result = observation.result === 'available' && amount !== row.amount ? 'changed' : observation.result;
    if (observation.result === 'available' && row.reference_url !== product.link) {
      collected += Number(await saveCloudPrice(db, product, row.reference_url, amount, now));
    }
    await db.prepare(`INSERT INTO offer_reference_checks(product_id,reference_url,observation_id,checked_at,result,amount,streak,description)
      VALUES(?,?,?,?,?,?,1,?) ON CONFLICT(product_id,reference_url) DO UPDATE SET
      streak=CASE WHEN offer_reference_checks.observation_id=excluded.observation_id
        AND offer_reference_checks.result=excluded.result AND offer_reference_checks.amount=excluded.amount
        THEN offer_reference_checks.streak+1 ELSE 1 END,
      observation_id=excluded.observation_id,checked_at=excluded.checked_at,result=excluded.result,
      amount=excluded.amount,description=excluded.description
      WHERE offer_reference_checks.observation_id<>excluded.observation_id OR offer_reference_checks.checked_at<=?`)
      .bind(product.id,row.reference_url,row.observation_id,now,result,amount,observation.description || '',now-period).run();
    if (observation.result === 'available') {
      await recordCloudComparison(db, product, row.reference_url, provider(new URL(row.reference_url).hostname), observation, now);
    }
    if (row.reference_url !== product.link || !['gone','unavailable','changed'].includes(result)) continue;
    const guard = `
      AND EXISTS (SELECT 1 FROM store_autopilot_settings WHERE id=1 AND emergency_stop=0 AND auto_pause_broken_offers=1)
      AND COALESCE((SELECT MAX(revision) FROM site_versions),0)=?
      AND EXISTS (SELECT 1 FROM offer_reference_checks WHERE product_id=? AND reference_url=? AND observation_id=?
        AND checked_at=? AND streak>=2)
      AND (SELECT observation_id FROM offer_price_history WHERE product_id=? AND affiliate_link=?
        ORDER BY checked_at DESC, observation_id DESC LIMIT 1)=?`;
    const bindings = [site.revision,product.id,product.link,row.observation_id,now,product.id,product.link,row.observation_id];
    const [campaigns, creatives] = await db.batch([
      db.prepare(`UPDATE marketing_campaigns SET status='paused',updated=?,version=version+1
        WHERE target=? AND status IN ('planned','active') ${guard}`).bind(now,product.id,...bindings),
      db.prepare(`UPDATE ai_creatives SET status='paused_offer'
        WHERE product_id=? AND status IN ('pending_review','approved','published') ${guard}`).bind(product.id,...bindings),
      db.prepare(`UPDATE ai_publish_queue SET status='held',result_note='Oferta precisa de nova conferência.'
        WHERE status IN ('held','scheduled') AND creative_id IN (
          SELECT id FROM ai_creatives WHERE product_id=? AND status='paused_offer' UNION ALL
          SELECT id FROM ai_proposals WHERE kind='social_creative' AND json_valid(payload_json)
            AND json_extract(payload_json,'$.productId')=?)
        ${guard}`).bind(product.id,product.id,...bindings),
    ]);
    paused += campaigns.meta.changes + creatives.meta.changes;
  }
  const budget = Math.max(0,3-candidates.length);
  const checked = new Set(candidates.map(row=>JSON.stringify([row.product_id,row.reference_url])));
  let fallbackChecked=0;
  if(fallback)for(const row of await dueFallback(db,now,period,budget)){
    if(fallbackChecked>=budget)break;
    const product=visible.get(row.product_id), url=directOfferUrl(row.url);
    if(!product||product.link!==row.affiliate_link||!url||url.provider!==row.provider||checked.has(JSON.stringify([product.id,url.url])))continue;
    const claim=await db.prepare(`UPDATE offer_fallback_sources SET last_checked=?,last_result='checking'
      WHERE product_id=? AND affiliate_link=? AND url=? AND enabled=1 AND last_checked<=?
      AND NOT EXISTS(SELECT 1 FROM offer_reference_checks WHERE product_id=? AND reference_url=? AND checked_at>?)`)
      .bind(now,product.id,product.link,url.url,now-period,product.id,url.url,now-period).run();
    if(!claim.meta.changes)continue;
    fallbackChecked++;
    const observation=await inspectReference(url.url,product.name,{directOnly:true}),amount=observation.amount||0;
    if(['unknown','unsupported'].includes(observation.result))uncertain++;
    const id='fallback-'+now;
    const writes=[db.prepare(`INSERT INTO offer_reference_checks(product_id,reference_url,observation_id,checked_at,result,amount,streak,description)
      SELECT ?,?,?,?,?,?,1,'' WHERE EXISTS(SELECT 1 FROM offer_fallback_sources WHERE product_id=? AND affiliate_link=? AND url=? AND enabled=1 AND last_checked=?)
      ON CONFLICT(product_id,reference_url) DO UPDATE SET observation_id=excluded.observation_id,checked_at=excluded.checked_at,
       result=excluded.result,amount=excluded.amount,streak=1,description='' WHERE offer_reference_checks.checked_at<excluded.checked_at`)
      .bind(product.id,url.url,id,now,observation.result,amount,product.id,product.link,url.url,now),
      db.prepare(`UPDATE offer_fallback_sources SET last_result=? WHERE product_id=? AND affiliate_link=? AND url=? AND enabled=1 AND last_checked=?`)
      .bind(observation.result,product.id,product.link,url.url,now)];
    if(observation.result==='available')writes.push(db.prepare(`INSERT OR IGNORE INTO offer_cloud_comparisons
      (product_id,affiliate_link,product_name,reference_url,provider,checked_at,amount,gtin,payment)
      SELECT ?,?,?,?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM offer_reference_checks WHERE product_id=? AND reference_url=? AND observation_id=? AND result='available')`)
      .bind(product.id,product.link,product.name,url.url,url.provider,now,amount,observation.gtin||'',observation.payment||'',product.id,url.url,id));
    const outcome=await db.batch(writes);
    if(outcome[2]?.meta?.changes)collected++;
  }
  return {checked:candidates.length+fallbackChecked,uncertain,paused,collected};
}

export async function listingDescription(db, product, now) {
  if (String(product.description || '').trim().length >= 45) return '';
  await ensureReferenceAudit(db);
  const row = await db.prepare(`SELECT description FROM offer_reference_checks
    WHERE product_id=? AND reference_url=? AND checked_at>=? AND checked_at<=? AND result IN ('available','changed')`)
    .bind(product.id, product.link, now-period, now).first();
  return cleanListingDescription(row?.description);
}

export async function inspectProductNow(db, product, now = Date.now()) {
  await ensureReferenceAudit(db);
  const { results: refRows } = await db.prepare(`SELECT DISTINCT s.reference_url
    FROM offer_price_history h JOIN offer_price_sources s USING(observation_id)
    WHERE h.product_id=? AND s.reference_url<>'' ORDER BY h.checked_at DESC LIMIT 3`)
    .bind(product.id).all().catch(() => ({ results: [] }));
  const urls = [...new Set([product.link, ...(refRows || []).map(r => r.reference_url)].filter(Boolean))].slice(0, 3);
  const results = [];
  for (const refUrl of urls) {
    const observation = await inspectReference(refUrl, product.name);
    const amount = observation.amount || 0;
    let saved = false;
    if (observation.result === 'available' && amount > 0) {
      saved = await saveCloudPrice(db, product, refUrl, amount, now);
    }
    const obsId = 'manual-' + now;
    await db.prepare(`INSERT INTO offer_reference_checks(product_id,reference_url,observation_id,checked_at,result,amount,streak,description)
      VALUES(?,?,?,?,?,?,1,?) ON CONFLICT(product_id,reference_url) DO UPDATE SET
      streak=CASE WHEN offer_reference_checks.result=excluded.result AND offer_reference_checks.amount=excluded.amount
        THEN offer_reference_checks.streak+1 ELSE 1 END,
      observation_id=excluded.observation_id,checked_at=excluded.checked_at,result=excluded.result,
      amount=excluded.amount,description=excluded.description`)
      .bind(product.id, refUrl, obsId, now, observation.result, amount, observation.description || '').run();
    results.push({ url: refUrl, result: observation.result, amount, saved });
  }
  return { productId: product.id, checked: results.length, results };
}

// Only authoritative observations with the same seller, exact listing,
// variant and payment terms are admissible; public reference/Windows/feed
// history does not record all of these and must not be passed as proof.
export function exactOfferLowest30Days(offer, observations, now=Date.now()){
  const id=['partner','listingUrl','sellerKey','variantKey','paymentKey','productId'];
  const current=offer?.price;
  if(!offer||id.some(k=>typeof offer[k]!=='string'||!offer[k])||!Array.isArray(observations)||observations.length>2000||
    current?.source!=='official'||current.currency!=='BRL'||!Number.isSafeInteger(current.amount)||
    current.amount<1||!Number.isSafeInteger(current.checkedAt)||current.checkedAt>now||current.checkedAt<=now-10*60000)return false;
  // Timestamps are normalized to Brasilia calendar dates (UTC-03), with
  // one or more observations per day in the preceding 30 completed days.
  const date=ms=>Math.floor((ms-3*3600000)/oneDay);
  const currentDay=date(current.checkedAt), days=new Set();
  for(const row of observations){
    if(!row||row.source!=='official'||row.currency!==current.currency||
      !Number.isSafeInteger(row.checkedAt)||row.checkedAt>now||id.some(k=>row[k]!==offer[k]))continue;
    const day=date(row.checkedAt);
    if(day<currentDay-30||day>currentDay)continue;
    if(row.checkedAt>current.checkedAt||!Number.isSafeInteger(row.amount)||row.amount<1||row.amount<current.amount)return false;
    if(day<currentDay)days.add(day);
  }
  return days.size===30;
}
