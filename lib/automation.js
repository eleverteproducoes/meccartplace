import { saveMonitorDay } from './price-series.js';
import { scanOffers } from './offers.js';
import { oauthErrorCode } from './meli-oauth.js';
export async function init(db){if(!db)throw Error('Banco indisponível');await db.prepare('CREATE TABLE IF NOT EXISTS automation_state (id INTEGER PRIMARY KEY CHECK(id=1), enabled INTEGER NOT NULL DEFAULT 1, started INTEGER NOT NULL DEFAULT 0, finished INTEGER NOT NULL DEFAULT 0, status TEXT NOT NULL DEFAULT \'pending\', offers TEXT NOT NULL DEFAULT \'{}\')').run();await db.prepare('INSERT OR IGNORE INTO automation_state(id) VALUES(1)').run();}
export async function state(db){await init(db);return db.prepare('SELECT * FROM automation_state WHERE id=1').first();}
export async function run(env){
 const db=env.TRAFFIC_DB;
 await init(db);
 const now=Date.now();
 const lock=await db.prepare("UPDATE automation_state SET started=?,status='running' WHERE id=1 AND enabled=1 AND (status!='running' OR started<?)").bind(now,now-120000).run();
 if(!lock.meta.changes)return false;
 try{
  const links=new Map();
  const offers=await scanOffers(env,links);
  const finished=Date.now();
  await db.prepare("UPDATE automation_state SET finished=?,status='ok',offers=? WHERE id=1 AND started=?").bind(finished,JSON.stringify(offers),now).run();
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
