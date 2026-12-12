import { MAX_CENTS } from '../assets/finance-model.js';
import { readSite } from './site.js';

export async function offerProduct(db, id) {
 const site=await readSite(db);
 return site.products.find(product=>product.id===id&&product.visible);
}

async function ensureHistory(db) {
 await db.prepare('CREATE TABLE IF NOT EXISTS offer_price_history (product_id TEXT NOT NULL, affiliate_link TEXT NOT NULL, observation_id TEXT NOT NULL, amount INTEGER NOT NULL, checked_at INTEGER NOT NULL, PRIMARY KEY(product_id, affiliate_link, observation_id))').run();
}

export async function priceHistory(db, product) {
 await ensureHistory(db);
 const {results}=await db.prepare('SELECT amount, checked_at FROM offer_price_history WHERE product_id=? AND affiliate_link=? ORDER BY checked_at DESC, observation_id DESC LIMIT 10').bind(product.id,product.link).all();
 return results;
}

export async function recordPrice(db, product, {id, amount}) {
 if(typeof id!=='string'||!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(id)
   ||!Number.isSafeInteger(amount)||amount<1||amount>MAX_CENTS)return false;
 await ensureHistory(db);
 await db.batch([
  db.prepare('INSERT OR IGNORE INTO offer_price_history(product_id,affiliate_link,observation_id,amount,checked_at) VALUES(?,?,?,?,?)').bind(product.id,product.link,id,amount,Date.now()),
  db.prepare('DELETE FROM offer_price_history WHERE rowid IN (SELECT rowid FROM offer_price_history WHERE product_id=? ORDER BY checked_at DESC, observation_id DESC LIMIT -1 OFFSET 30)').bind(product.id),
 ]);
 return true;
}

export async function recentManualPrices(db, limit = 20) {
  await ensureHistory(db);
  const { results } = await db
    .prepare('SELECT product_id, affiliate_link, amount, checked_at FROM offer_price_history ORDER BY checked_at DESC LIMIT ?')
    .bind(Math.min(100, Math.max(1, Number(limit) || 20)))
    .all();
  return results || [];
}
