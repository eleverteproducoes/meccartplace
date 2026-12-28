import { ensureOfferHistory } from './offer-history.js';
import { MAX_CENTS } from '../assets/finance-model.js';

const DAY = 86400000;
const offset = 3 * 3600000; // São Paulo, UTC-3
const dayNumber = ms => Math.floor((ms - offset) / DAY);

async function ensureMonitor(db) {
  await db.prepare(`CREATE TABLE IF NOT EXISTS offer_monitor_daily (
    product_id TEXT NOT NULL, affiliate_link TEXT NOT NULL, day INTEGER NOT NULL,
    amount INTEGER NOT NULL, low INTEGER NOT NULL, high INTEGER NOT NULL,
    checked_at INTEGER NOT NULL, reference_url TEXT NOT NULL,
    PRIMARY KEY(product_id,affiliate_link,day))`).run();
}

// Keep automated observations independent of the manual approval workflow.
export async function saveMonitorDay(db, offers, links, started, now) {
  const statements = [];
  for (const [id,offer] of Object.entries(offers)) {
    const amount = Math.round(offer.price * 100);
    if (!links.has(id) || !Number.isSafeInteger(amount) || amount < 1 || amount > MAX_CENTS) continue;
    statements.push(db.prepare(`INSERT INTO offer_monitor_daily
      (product_id,affiliate_link,day,amount,low,high,checked_at,reference_url)
      SELECT ?,?,?,?,?,?,?,? WHERE EXISTS
      (SELECT 1 FROM automation_state WHERE id=1 AND started=? AND finished=? AND status='ok')
      ON CONFLICT(product_id,affiliate_link,day) DO UPDATE SET
        amount=excluded.amount, low=min(low,excluded.low), high=max(high,excluded.high),
        checked_at=excluded.checked_at, reference_url=excluded.reference_url
      WHERE excluded.checked_at>checked_at`)
      .bind(id,links.get(id),dayNumber(now),amount,amount,amount,now,offer.link,started,now));
  }
  if (!statements.length) return;
  await ensureMonitor(db);
  await db.batch(statements);
}

export async function dailySeries(db,product,days,now=Date.now()) {
  if (![7,30,90].includes(days)) throw Error('Período inválido');
  await ensureOfferHistory(db);
  await ensureMonitor(db);
  const first = dayNumber(now)-days+1;
  const {results} = await db.prepare(`WITH observations AS (
    SELECT CAST((h.checked_at-10800000)/86400000 AS INTEGER) AS day,
      coalesce(s.source,'manual') AS source,h.amount,h.checked_at,h.observation_id
    FROM offer_price_history h LEFT JOIN offer_price_sources s USING(observation_id)
    WHERE h.product_id=? AND h.affiliate_link=? AND h.checked_at BETWEEN ? AND ?
    AND h.amount BETWEEN 1 AND ?
    AND (COALESCE(s.note,'')<>'browser-manual' OR s.reference_url=h.affiliate_link)
  ), ranked AS (
    SELECT *, row_number() OVER w AS pos,
      min(amount) OVER (PARTITION BY source,day) AS low,
      max(amount) OVER (PARTITION BY source,day) AS high
    FROM observations WINDOW w AS (PARTITION BY source,day ORDER BY checked_at DESC, observation_id DESC)
  )
  SELECT day,source,amount,checked_at,low,high FROM ranked WHERE pos=1
  UNION ALL SELECT day,'official',amount,checked_at,low,high FROM offer_monitor_daily
    WHERE product_id=? AND affiliate_link=? AND day>=? AND checked_at<=?
  ORDER BY day DESC, checked_at DESC`).bind(product.id,product.link,first*DAY+offset,now,MAX_CENTS,
    product.id,product.link,first,now).all();
  return {first,days,rows:results};
}
