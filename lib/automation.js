import { saveMonitorDay } from './price-series.js';
import { scanOffers } from './offers.js';
import { humanPublicationRequired } from './human-publication-policy.js';
import { ensureErp, priceStatements } from './erp.js';
import { ensurePriceReview } from './erp-price-review.js';
import {validOfficialIdentity,proofMatchesIdentity,readCatalogProof,officialIdentityReady} from './official-price-identity.js';
import {readSite} from './site.js';
import { oauthErrorCode } from './meli-oauth.js';
export async function init(db){if(!db)throw Error('Banco indisponível');await db.prepare('CREATE TABLE IF NOT EXISTS automation_state (id INTEGER PRIMARY KEY CHECK(id=1), enabled INTEGER NOT NULL DEFAULT 1, started INTEGER NOT NULL DEFAULT 0, finished INTEGER NOT NULL DEFAULT 0, status TEXT NOT NULL DEFAULT \'pending\', offers TEXT NOT NULL DEFAULT \'{}\')').run();await db.prepare('INSERT OR IGNORE INTO automation_state(id) VALUES(1)').run();}
export async function state(db){await init(db);return db.prepare('SELECT * FROM automation_state WHERE id=1').first();}
export async function stageOfficialObservations(db,offers,links,now,started=null){
 // If the additive Preview migration is not installed, the raw monitor remains
 // available as observation/history, but nothing is staged or released.
 const schema=await db.prepare("SELECT count(*) AS n FROM sqlite_master WHERE type='trigger' AND name IN ('official_price_observation_pending_v1','official_price_source_requires_receipt_v1')").first();
 if(schema?.n!==2||!await officialIdentityReady(db))return 0;
 await ensureErp(db);await ensurePriceReview(db);
 let count=0;
 for(const [id,o] of Object.entries(offers)){
  const amount=Math.round(o.price*100),link=links.get(id);
  if(!link||!Number.isSafeInteger(amount)||amount<1||amount>100000000||!validOfficialIdentity(o.identity))continue;
  if(started!==null&&!await db.prepare("SELECT 1 ok FROM automation_state WHERE id=1 AND started=? AND finished=? AND status='ok' AND enabled=1").bind(started,now).first())break;
  const i=o.identity,obs=crypto.randomUUID();
  const rawIdentity=qualified=>db.prepare(`INSERT INTO official_price_identities(observation_id,product_id,affiliate_link,amount,checked_at,item_id,catalog_id,seller_id,listing,product_snapshot,site_revision,proof_verified_at,proof_listing,qualified)
    VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).bind(obs,id,o.link,amount,now,i.itemId,i.catalogId,i.sellerId,i.listing,i.productSnapshot,i.siteRevision,i.proofVerifiedAt??null,i.proofListing??null,Number(qualified));
  try{
   const p=(await readSite(db)).products.find(x=>x.id===id);
   const qualified=Boolean(p&&o.link===link&&proofMatchesIdentity(p,link,i,await readCatalogProof(db,p),now));
   const identity=rawIdentity(qualified);
   await db.batch([identity,...(qualified?priceStatements(db,{id,link},amount,'official','official-monitor',now,undefined,true,obs):[])]);
   if(qualified)count++;
  }
  catch{
   // If an eligible quotation batch failed (including a concurrent catalog
   // change), retain the raw identity as unqualified evidence when possible.
   // It can invalidate older commercial evidence but never qualify itself.
   try{await rawIdentity(false).run();}catch{}
   console.error('OFFICIAL_PRICE_REVIEW_ITEM_FAILED');
  }
 }
 return count;
}
export async function run(env){
 const db=env.TRAFFIC_DB;
 await init(db);
 const now=Date.now();
 const lock=await db.prepare("UPDATE automation_state SET started=?,status='running' WHERE id=1 AND enabled=1 AND (status!='running' OR started<?)").bind(now,now-120000).run();
 if(!lock.meta.changes)return false;
 try{
  const links=new Map();
  const offers=await scanOffers(env,links,{includeIdentity:humanPublicationRequired(env)});
  const finished=Date.now();
  const saved=await db.prepare("UPDATE automation_state SET finished=?,status='ok',offers=? WHERE id=1 AND started=?").bind(finished,JSON.stringify(offers),now).run();
  if(!saved.meta?.changes)return true;
  if(humanPublicationRequired(env))await stageOfficialObservations(db,offers,links,finished,now).catch(()=>console.error('OFFICIAL_PRICE_REVIEW_STAGE_FAILED'));
  await saveMonitorDay(db,offers,links,now,finished).catch(()=>console.error('PRICE_HISTORY_WRITE_FAILED'));
 }catch(e){
  let code='SCAN_OR_DATABASE_ERROR';
  if(!env.MELI_AFFILIATE_OFFERS)code='MISSING_MELI_AFFILIATE_OFFERS';
  else if(e?.message==='Configuração de ofertas inválida')code='INVALID_AFFILIATE_OFFERS_JSON';
  else if(e?.message?.startsWith('OAUTH_'))code=oauthErrorCode(e);
  else if(/^MELI_API_(?:HTTP_\d{3}|INVALID_RESPONSE|UNAVAILABLE)$/.test(e?.message||''))code=e.message;
  console.error('MECCARTPLACE_AUTOMATION_FAILURE',code);
  await db.prepare("UPDATE automation_state SET finished=?,status='error',offers='{}' WHERE id=1 AND started=?").bind(Date.now(),now).run();
 }
 return true;
}
