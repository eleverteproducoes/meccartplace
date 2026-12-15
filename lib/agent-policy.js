import { sameProductIds } from './product-identity.js';
import { MAX_CENTS, today } from '../assets/finance-model.js';
import { recentManualPrices } from './offer-history.js';
import { ensureMarketing } from './marketing.js';

export const eventAgents = new Set(['producthunter', 'siteeditor', 'publisher', 'copywriter', 'ceo']);
const minimumIntervals = { researcher: 360, analyst: 1440, partnerhunter: 10080 };

export function dueForInterval(agent, now) {
  const minutes = Math.max(agent.interval_minutes, minimumIntervals[agent.id] || 1);
  return !agent.last_run || now - agent.last_run >= minutes * 60000;
}

export function officialSnapshot(state, now = Date.now()) {
  const finished = state?.finished;
  if (!state?.enabled || !['ok', 'running'].includes(state.status) || !Number.isSafeInteger(finished)
    || finished <= 0 || finished > now || now - finished >= 3600000) return {};
  try { return JSON.parse(state.offers) || {}; } catch { return {}; }
}

export async function verifiedOffers(db, site, now = Date.now(), monitor) {
  const [manual, state, audit] = await Promise.all([
    recentManualPrices(db, now - 86400000),
    monitor ?? db.prepare("SELECT offers,finished,enabled,status FROM automation_state WHERE id=1").first(),
    db.prepare(`SELECT c.product_id,c.reference_url,c.checked_at FROM offer_reference_checks c
      JOIN store_autopilot_settings s ON s.id=1 AND s.auto_pause_broken_offers=1
      WHERE c.result IN ('gone','unavailable','changed') AND c.streak>=2 AND c.checked_at BETWEEN ? AND ?`)
      .bind(now - 86400000, now).all().catch(() => ({ results:[] })),
  ]);
  const official = officialSnapshot(state, now);
  const valid = amount => Number.isSafeInteger(amount) && amount > 0 && amount <= MAX_CENTS;
  const verified = [];
  const disputed = new Map(audit.results.map(row => [row.product_id + '|' + row.reference_url, row.checked_at]));
  for (const product of site.products) {
    if (!product.visible) continue;
    const blockedAt = disputed.get(product.id + '|' + product.link) || 0;
    const listed = official?.[product.id];
    const amount = Math.round(Number(listed?.price) * 100);
    if (listed?.link === product.link && valid(amount) && state.finished > blockedAt) {
      verified.push({ product, amount, checkedAt: state.finished, source: 'official' }); continue;
    }
    const check = manual.find(row => row.product_id === product.id && row.affiliate_link === product.link
      && (row.reference_url === product.link || (row.source === 'manual' && !row.reference_url))
      && row.checked_at > blockedAt && row.checked_at <= now && valid(row.amount));
    if (check) verified.push({ product, amount: check.amount, checkedAt: check.checked_at, source: check.source || 'manual' });
  }
  return verified;
}

export async function recentProductDemand(db, now = Date.now()) {
  const minute = Math.floor(now / 60000);
  try {
    const { results } = await db.prepare(`SELECT event,SUM(total) AS clicks FROM traffic
   WHERE minute BETWEEN ? AND ? AND event<>'view' GROUP BY event`).bind(minute - 10079, minute).all();
    return new Map(results.map(row => [row.event, row.clicks]));
  } catch { return null; }
}

const activityKinds="'campaign_draft','organic_editorial'";
const opens=['awaiting_review','voting','executive_review','reviewed','approved'];
export function offerNoveltyGuard(productIds,offer,now){
 return {sql:`AND NOT EXISTS(SELECT 1 FROM marketing_campaigns WHERE channel='instagram' AND medium='social'
  AND status IN ('planned','active','paused') AND target IN (SELECT value FROM json_each(?)))
 AND NOT EXISTS(SELECT 1 FROM ai_proposals WHERE kind IN (${activityKinds})
  AND json_valid(payload_json) AND json_extract(payload_json,'$.productId') IN (SELECT value FROM json_each(?)) AND
  (status IN (${opens.map(x=>"'"+x+"'").join(',')}) OR (kind='campaign_draft' AND
   (created_at>? OR (json_extract(payload_json,'$.link')=? AND json_extract(payload_json,'$.amount')=?)))))`,
  args:[JSON.stringify(productIds),JSON.stringify(productIds),now-7*86400000,offer.product.link,offer.amount]};
}
export async function campaignOffer(db, site, now = Date.now(), {dedupe=false}={}) {
  const day = today(new Date(now));
  await ensureMarketing(db);
  const [existing, verified, queued, demand] = await Promise.all([
    db.prepare("SELECT target FROM marketing_campaigns WHERE date=? AND channel='instagram' AND medium='social'").bind(day).all(),
    verifiedOffers(db, site, now),
    db.prepare("SELECT id FROM ai_proposals WHERE kind='campaign_draft' AND id LIKE ?").bind('ig-draft-' + day + '-%').all(),
    recentProductDemand(db, now),
  ]);
  const already = new Set(existing.results.map(row => row.target));
  const pending = new Set(queued.results.map(row => row.id));
  const eligible = verified.filter(offer => !already.has(offer.product.id) && !pending.has('ig-draft-' + day + '-' + offer.product.id));
  const clicks = offer => demand?.get(offer.product.id) || 0;
  eligible.sort((a, b) => clicks(b) - clicks(a) || Number(b.source === 'official') - Number(a.source === 'official'));
  if(dedupe){
   for(const next of eligible){
    const ids=sameProductIds(site.products,next.product);
    const guard=offerNoveltyGuard(ids,next,now);
    if(await db.prepare('SELECT 1 WHERE 1=1 '+guard.sql).bind(...guard.args).first())return {...next,day};
   }
   return null;
  }
  const next = eligible[0];
  return next ? { ...next, day } : null;
}

export async function photoWork(db, site, agent, now) {
  const pending = await db.prepare("SELECT id FROM ai_proposals WHERE status='voting' AND kind IN ('update_image','add_gallery_images','create_product') LIMIT 1").first();
  if (pending) return false;
  const products = site.products.filter(p => p.visible && (!p.image.startsWith('/media/') || (p.images || []).length < 6));
  const { results } = await db.prepare('SELECT product_id,affiliate_link,checked_at FROM ai_gallery_searches').all();
  const recent = new Map(results.map(row => [row.product_id, row]));
  return products.some(product => {
    if (!product.image.startsWith('/media/')) return !agent.last_run || now - agent.last_run >= 900000;
    const last = recent.get(product.id);
    return !last || last.affiliate_link !== product.link || now - last.checked_at >= 21600000;
  });
}
