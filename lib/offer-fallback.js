export const FALLBACK_AFTER = Date.parse('2026-12-14T11:05:00Z');
export const PREVIEW_ORIGIN = 'https://feature-control-theme.meccartplace.pages.dev';
export function directOfferUrl(value){
 if(typeof value!=='string'||value.length>400)return null;
 let u;try{u=new URL(value);}catch{return null;}
 if(u.protocol!=='https:'||u.username||u.password||u.port||u.search||u.hash)return null;
 const h=u.hostname,p=u.pathname;
 if(h==='produto.mercadolivre.com.br'&&/^\/MLB-\d+(?:-[\w-]+)?\/?$/i.test(p))return {url:u.href,provider:'mercadolivre'};
 if(['www.mercadolivre.com.br','mercadolivre.com.br'].includes(h)&&/^\/(?:[\w-]+\/)?p\/MLB\d+\/?$/i.test(p))return {url:u.href,provider:'mercadolivre'};
 if(['www.magazineluiza.com.br','magazineluiza.com.br','www.magazinevoce.com.br','magazinevoce.com.br'].includes(h)&&/^\/(?:[\w-]+\/)+p\/[a-z0-9]+(?:\/[a-z0-9-]+){0,2}\/?$/i.test(p))return {url:u.href,provider:'magalu'};
 return null;
}
export async function ensureFallback(db){
 await db.prepare(`CREATE TABLE IF NOT EXISTS offer_fallback_sources(product_id TEXT NOT NULL,affiliate_link TEXT NOT NULL,url TEXT NOT NULL,
  provider TEXT NOT NULL,enabled INTEGER NOT NULL,created_at INTEGER NOT NULL,last_checked INTEGER NOT NULL DEFAULT 0,
  last_result TEXT NOT NULL DEFAULT '',PRIMARY KEY(product_id,affiliate_link,url))`).run();
}
export async function fallbackRegistry(db){
 await ensureFallback(db);
 return (await db.prepare(`SELECT product_id AS productId,affiliate_link AS affiliateLink,url,provider,enabled,last_checked AS lastChecked,
  last_result AS lastResult FROM offer_fallback_sources ORDER BY created_at DESC LIMIT 100`).all()).results;
}
export async function setFallback(db,product,source,enabled,now=Date.now()){
 await ensureFallback(db);
 if(enabled){
  const result=await db.prepare(`INSERT INTO offer_fallback_sources(product_id,affiliate_link,url,provider,enabled,created_at)
   SELECT ?,?,?,?,1,? WHERE EXISTS(SELECT 1 FROM offer_fallback_sources WHERE product_id=? AND affiliate_link=? AND url=?)
    OR ((SELECT COUNT(*) FROM offer_fallback_sources WHERE product_id=? AND affiliate_link=? AND enabled=1)<2
     AND (SELECT COUNT(*) FROM offer_fallback_sources)<100)
   ON CONFLICT(product_id,affiliate_link,url) DO UPDATE SET enabled=1 WHERE enabled=1 OR
    (SELECT COUNT(*) FROM offer_fallback_sources WHERE product_id=? AND affiliate_link=? AND enabled=1)<2`)
   .bind(product.id,product.link,source.url,source.provider,now,product.id,product.link,source.url,product.id,product.link,product.id,product.link).run();
  return Boolean(result.meta.changes);
 }
 const [r]=await db.batch([
  db.prepare('UPDATE offer_fallback_sources SET enabled=0 WHERE product_id=? AND affiliate_link=? AND url=?').bind(product.id,product.link,source.url),
  db.prepare(`UPDATE offer_reference_checks SET result='unsupported' WHERE product_id=? AND reference_url=? AND observation_id LIKE 'fallback-%'
   AND EXISTS(SELECT 1 FROM offer_fallback_sources WHERE product_id=? AND affiliate_link=? AND url=? AND enabled=0)`)
   .bind(product.id,source.url,product.id,product.link,source.url),
 ]);
 return Boolean(r.meta.changes);
}
export async function dueFallback(db,now,period,remaining){
 if(remaining<=0||now<FALLBACK_AFTER)return [];
 await ensureFallback(db);
 return (await db.prepare(`SELECT product_id,affiliate_link,url,provider FROM offer_fallback_sources WHERE enabled=1 AND last_checked<=?
 ORDER BY last_checked,created_at LIMIT 100`).bind(now-period).all()).results;
}
