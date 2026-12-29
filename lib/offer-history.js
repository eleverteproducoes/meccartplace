import { MAX_CENTS } from '../assets/finance-model.js';
import { readSite } from './site.js';

export const OFFER_SOURCES = ['magalu', 'facebook', 'mercadolivre', 'manual'];
export const OFFER_SOURCE_LABELS = {
  magalu: 'Magalu',
  facebook: 'Facebook / Meta',
  mercadolivre: 'Mercado Livre',
  manual: 'Conferência manual',
  official: 'Monitor oficial',
};

export async function offerProduct(db, id) {
  const site = await readSite(db);
  return site.products.find(product => product.id === id && product.visible);
}

export async function ensureOfferHistory(db) {
  await db.batch([
    db.prepare('CREATE TABLE IF NOT EXISTS offer_price_history (product_id TEXT NOT NULL, affiliate_link TEXT NOT NULL, observation_id TEXT NOT NULL, amount INTEGER NOT NULL, checked_at INTEGER NOT NULL, PRIMARY KEY(product_id, affiliate_link, observation_id))'),
    db.prepare("CREATE TABLE IF NOT EXISTS offer_price_sources (observation_id TEXT PRIMARY KEY, source TEXT NOT NULL DEFAULT 'manual', reference_url TEXT NOT NULL DEFAULT '', note TEXT NOT NULL DEFAULT '', updated_at INTEGER NOT NULL DEFAULT 0)"),
    db.prepare('CREATE INDEX IF NOT EXISTS offer_history_period ON offer_price_history(product_id,affiliate_link,checked_at DESC)'),
  ]);
}

export async function recentManualPrices(db, since, {readOnly=false}={}) {
  if(!readOnly)await ensureOfferHistory(db);
  const { results } = await db.prepare(
    `SELECT h.product_id, h.affiliate_link, h.amount, h.checked_at,
            COALESCE(s.source, 'manual') AS source,
            COALESCE(s.reference_url, '') AS reference_url,
            COALESCE(s.note, '') AS note
     FROM offer_price_history h
     LEFT JOIN offer_price_sources s ON s.observation_id = h.observation_id
     WHERE h.checked_at >= ?
     ORDER BY h.checked_at DESC`
  ).bind(since).all();
  return results;
}

export async function priceHistory(db, product) {
  await ensureOfferHistory(db);
  const { results } = await db.prepare(
    `SELECT h.amount, h.checked_at,
            COALESCE(s.source, 'manual') AS source,
            COALESCE(s.reference_url, '') AS reference_url,
            COALESCE(s.note, '') AS note
     FROM offer_price_history h
     LEFT JOIN offer_price_sources s ON s.observation_id = h.observation_id
     WHERE h.product_id = ? AND h.affiliate_link = ?
     ORDER BY h.checked_at DESC, h.observation_id DESC
     LIMIT 10`
  ).bind(product.id, product.link).all();
  return results;
}

export async function comparePricesBySource(db, product, since = Date.now() - 7 * 86400000) {
  await ensureOfferHistory(db);
  const { results } = await db.prepare(
    `SELECT h.amount, h.checked_at,
            COALESCE(s.source, 'manual') AS source,
            COALESCE(s.reference_url, '') AS reference_url,
            COALESCE(s.note, '') AS note
     FROM offer_price_history h
     LEFT JOIN offer_price_sources s ON s.observation_id = h.observation_id
     WHERE h.product_id = ? AND h.affiliate_link = ? AND h.checked_at >= ?
       AND (COALESCE(s.note,'')<>'browser-manual' OR s.reference_url=h.affiliate_link)
     ORDER BY h.checked_at DESC, h.observation_id DESC`
  ).bind(product.id, product.link, since).all();

  const bySource = new Map();
  for (const row of results) {
    const src = OFFER_SOURCES.includes(row.source) ? row.source : 'manual';
    if (!bySource.has(src)) {
      bySource.set(src, {
        source: src,
        label: OFFER_SOURCE_LABELS[src] || src,
        amount: row.amount,
        checkedAt: row.checked_at,
        referenceUrl: row.reference_url || '',
        note: row.note || '',
      });
    }
  }
  const entries = [...bySource.values()].sort((a, b) => a.amount - b.amount);
  const best = entries[0] || null;
  const highest = entries.length ? entries[entries.length - 1] : null;
  const spreadCents = entries.length >= 2 && best && highest ? highest.amount - best.amount : 0;
  return {
    sources: entries,
    bestSource: best ? best.source : '',
    bestAmount: best ? best.amount : 0,
    spreadCents,
  };
}

export async function recordPrice(db, product, { id, amount, source = 'manual', referenceUrl = '', note = '' }) {
  if (typeof id !== 'string' || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(id)
    || !Number.isSafeInteger(amount) || amount < 1 || amount > MAX_CENTS) return false;
  const cleanSource = OFFER_SOURCES.includes(source) ? source : 'manual';
  const cleanUrl = typeof referenceUrl === 'string' ? referenceUrl.trim().slice(0, 500) : '';
  if (cleanUrl && !/^https:\/\/[^\s]+$/i.test(cleanUrl)) return false;
  const cleanNote = typeof note === 'string' ? note.trim().slice(0, 160) : '';
  const now = Date.now();
  await ensureOfferHistory(db);
  await db.batch([
    db.prepare('INSERT OR IGNORE INTO offer_price_history(product_id,affiliate_link,observation_id,amount,checked_at) VALUES(?,?,?,?,?)').bind(product.id, product.link, id, amount, now),
    db.prepare('INSERT OR IGNORE INTO offer_price_sources(observation_id,source,reference_url,note,updated_at) VALUES(?,?,?,?,?)').bind(id, cleanSource, cleanUrl, cleanNote, now),

  ]);
  return true;
}
