import {manualPriceIdentityAvailable,manualPriceIdentitySql} from './manual-price-identity.js';
import {currentProofSql,officialIdentityReady,productIdentitySnapshot} from './official-price-identity.js';
import { readSite } from './site.js';
import { MAX_CENTS } from '../assets/finance-model.js';
import { automaticPricesEnabled } from './automatic-price-control.js';
import { missingTable,collectionSchemaReady } from './collection-attempts.js';
const hour=3600000;
const validAmount=n=>Number.isSafeInteger(n)&&n>0&&n<=MAX_CENTS;
const validTime=(n,now)=>Number.isSafeInteger(n)&&n>0&&n<=now;
const key=(id,link)=>JSON.stringify([id,link]);
const activeCte="WITH active AS (SELECT json_extract(value,'$.id') AS id,json_extract(value,'$.link') AS link FROM json_each(?))";
export function summarizeCollection(products,{history=[],official=[],officialAttempts=[],attempts=[],references=[],workerFailures=[],manualAttempts=[],monitor=null,now=Date.now(),attemptsAvailable=true,paused=false}={}){
 const by=new Map(products.filter(p=>p.visible).map(p=>[key(p.id,p.link),{id:p.id,name:p.name,checkedAt:null,lastAttemptAt:null,lastError:null,errorAt:null,executor:null}]));
 const observe=(row,stamp,source,error='')=>{
  const x=by.get(key(row.product_id,row.affiliate_link));
  if(!x||!validTime(stamp,now))return;
  if(!x.lastAttemptAt||stamp>x.lastAttemptAt){x.lastAttemptAt=stamp;x.executor=source;}
  if(error&&(!x.errorAt||stamp>=x.errorAt)){x.errorAt=stamp;x.lastError=error;}
 };
 const success=(row,stamp,source)=>{
  const x=by.get(key(row.product_id,row.affiliate_link));
  if(!x||!validTime(stamp,now))return;
  if(!x.checkedAt||stamp>x.checkedAt)x.checkedAt=stamp;
  observe(row,stamp,source);
 };
 for(const row of history){observe(row,row.raw_at,'history');success(row,row.valid_at,'history');}
 for(const row of official){success(row,row.checked_at,'official');}
 for(const row of officialAttempts){observe(row,row.checked_at,'official',row.qualified?'':'identidade_oficial_nao_confirmada');}
 for(const row of attempts){
  success(row,row.valid_at,row.executor);
  observe(row,row.attempted_at,row.executor,row.result==='error'?row.error_code||'unknown':'');
 }
 for(const row of manualAttempts){success(row,row.valid_at,'browser_manual');observe(row,row.attempted_at,'browser_manual',row.error_code||'');}
 for(const row of references){
  if(row.result==='available'&&validAmount(row.amount))success(row,row.checked_at,'worker');
  else observe(row,row.checked_at,'worker',row.result||'unknown');
 }
 for(const row of workerFailures)observe(row,row.checked_at,'worker',row.error_code||'unknown');
 // Previous successful snapshot is still a historical observation after its 1h display validity.
 // An error or renewed OAuth never turns a failed attempt into a successful price.
 if(monitor&&['ok','running'].includes(monitor.status)&&validTime(monitor.finished,now)){
  let offers={};try{offers=JSON.parse(monitor.offers||'{}');}catch{}
  for(const [id,o] of Object.entries(offers)){
   if(typeof o?.link==='string'&&validAmount(Math.round(Number(o.price)*100)))
    success({product_id:id,affiliate_link:o.link},monitor.finished,'official');
  }
 }
 const items=[...by.values()].map(x=>{
  const age=x.checkedAt===null?null:now-x.checkedAt;
  const failed=!!x.errorAt&&(!x.lastAttemptAt||x.errorAt>=x.lastAttemptAt)&&(!x.checkedAt||x.errorAt>=x.checkedAt);
  const never=x.lastAttemptAt===null;
  return {...x,ageMs:age,over12h:age!==null&&age>12*hour,over24h:age!==null&&age>24*hour,never,failed,
   status:failed?'failed':never?'never':age===null?'unverified':age>24*hour?'over24h':age>12*hour?'over12h':'recent'};
 });
 return {status:attemptsAvailable?'available':'migration_pending',updatedAt:now,paused,counts:{
  active:items.length,over12h:items.filter(x=>x.over12h).length,over24h:items.filter(x=>x.over24h).length,
  never:items.filter(x=>x.never).length,noValid:items.filter(x=>x.checkedAt===null).length,failed:items.filter(x=>x.failed).length,
 },items};
}
export async function readCollectionHealth(db,now=Date.now(),{production=false,requireOfficialIdentity=false}={}){
 const site=await readSite(db),products=site.products.filter(p=>p.visible),json=JSON.stringify(products.map(p=>({id:p.id,link:p.link,snapshot:productIdentitySnapshot(p)})));
 async function optional(sql,args,tables){
  try{return {rows:(await db.prepare(sql).bind(...args).all()).results||[],available:true};}
  catch(e){if(tables.some(name=>missingTable(e,name)))return {rows:[],available:false};throw e;}
 }
 const manualReady=requireOfficialIdentity&&await manualPriceIdentityAvailable(db);
 const historyManualGuard=requireOfficialIdentity?(manualReady?" AND (s.note<>'browser-manual' OR "+manualPriceIdentitySql()+')':" AND s.note<>'browser-manual'") : '';
 const manualAttemptGuard=requireOfficialIdentity?(manualReady?' AND '+manualPriceIdentitySql({observation:'c.id',product:'c.product_id',link:'c.affiliate_link',amount:'c.amount',checkedAt:'c.checked_at'}):' AND 0'):'';
 const [history,official,attempts,references,workerFailures,manualAttempts,monitor,enabled,attemptSchema]=await Promise.all([
  optional(activeCte+` SELECT h.product_id,h.affiliate_link,MAX(h.checked_at) AS raw_at,
    MAX(CASE WHEN h.amount BETWEEN 1 AND ? AND s.source IN ('manual','official','mercadolivre','magalu','facebook') AND (s.reference_url=h.affiliate_link OR (s.source='manual' AND s.reference_url='')) ${requireOfficialIdentity?"AND s.source<>'official'":''}${historyManualGuard} THEN h.checked_at END) AS valid_at
   FROM offer_price_history h JOIN active a ON a.id=h.product_id AND a.link=h.affiliate_link
   LEFT JOIN offer_price_sources s USING(observation_id) WHERE h.checked_at BETWEEN 1 AND ? GROUP BY h.product_id,h.affiliate_link`,[json,MAX_CENTS,now],['offer_price_history','offer_price_sources']),
  optional(activeCte+` SELECT h.product_id,h.affiliate_link,MAX(h.checked_at) AS checked_at FROM offer_monitor_daily h
   JOIN active a ON a.id=h.product_id AND a.link=h.affiliate_link WHERE h.reference_url=h.affiliate_link AND h.amount BETWEEN 1 AND ? AND h.checked_at BETWEEN 1 AND ? GROUP BY h.product_id,h.affiliate_link`,[json,MAX_CENTS,now],['offer_monitor_daily']),
  optional(activeCte+` SELECT t.product_id,t.affiliate_link,t.executor,t.attempted_at,t.result,t.error_code,
   CASE WHEN h.observation_id IS NOT NULL AND h.amount BETWEEN 1 AND ? AND h.checked_at=t.valid_at AND COALESCE(d.outcome_status,'')<>'rejected' THEN t.valid_at END AS valid_at
   FROM price_collection_attempts t JOIN active a ON a.id=t.product_id AND a.link=t.affiliate_link
   LEFT JOIN offer_price_history h ON h.observation_id=t.observation_id AND h.product_id=t.product_id AND h.affiliate_link=t.affiliate_link
   LEFT JOIN decision_logs d ON d.id=t.observation_id WHERE t.attempted_at BETWEEN 1 AND ?`,[json,MAX_CENTS,now],['price_collection_attempts','offer_price_history','decision_logs']),
  optional(activeCte+` SELECT c.product_id,c.reference_url AS affiliate_link,c.checked_at,c.result,c.amount FROM offer_reference_checks c
   JOIN active a ON a.id=c.product_id AND a.link=c.reference_url WHERE c.checked_at BETWEEN 1 AND ?`,[json,now],['offer_reference_checks']),
  optional(activeCte+` SELECT t.reference_id AS product_id,a.link AS affiliate_link,unixepoch(t.updated_at)*1000 AS checked_at,t.last_error AS error_code
   FROM agent_tasks t JOIN active a ON a.id=t.reference_id AND a.link=CASE WHEN json_valid(t.payload_json) THEN json_extract(t.payload_json,'$.link') END
   WHERE t.department='pricing' AND t.task_type='confirm_offer_price' AND t.status='failed' AND unixepoch(t.updated_at)*1000 BETWEEN 1 AND ?`,[json,now],['agent_tasks']),
  optional(activeCte+` SELECT c.product_id,c.affiliate_link,c.checked_at AS attempted_at,CASE WHEN d.outcome_status='approved' AND s.reference_url=c.affiliate_link ${manualAttemptGuard} THEN c.checked_at END AS valid_at,
    CASE WHEN c.availability<>'available' THEN c.availability WHEN d.outcome_status='rejected' THEN 'rejected' ELSE '' END AS error_code
   FROM browser_manual_checks c JOIN active a ON a.id=c.product_id AND a.link=c.affiliate_link
   LEFT JOIN decision_logs d ON d.id=c.id LEFT JOIN offer_price_sources s ON s.observation_id=c.id
   WHERE c.checked_at BETWEEN 1 AND ? AND EXISTS(SELECT 1 FROM affiliate_release_links l WHERE l.scope='catalog' AND l.key=c.product_id AND l.product_id=c.product_id AND l.link=c.affiliate_link AND l.listing=c.reference_listing)`,[json,now],['browser_manual_checks','affiliate_release_links','decision_logs','offer_price_sources']),
  db.prepare('SELECT status,finished,offers FROM automation_state WHERE id=1').first().catch(e=>{if(missingTable(e,'automation_state'))return null;throw e;}),
  automaticPricesEnabled(db,{requireExplicit:production}),collectionSchemaReady(db)
 ]);
 let officialRows=official.rows,officialAttempts=[];
 if(requireOfficialIdentity){
  officialRows=[];
  if(await officialIdentityReady(db)){
   const rows=(await db.prepare(`SELECT i.*,CASE WHEN i.qualified=1 AND ${currentProofSql('i')} THEN 1 ELSE 0 END AS current_qualified FROM (SELECT source.*,row_number() OVER(PARTITION BY source.product_id ORDER BY source.checked_at DESC,source.observation_id DESC) pos FROM official_price_identities source WHERE source.checked_at BETWEEN 1 AND ?) i WHERE i.pos=1 ORDER BY i.checked_at DESC`).bind(now).all()).results||[];
   for(const p of products){
    const own=rows.filter(r=>r.product_id===p.id);
    if(!own.length)continue;
    const latest=own[0],valid=latest.current_qualified&&latest.affiliate_link===p.link&&latest.product_snapshot===productIdentitySnapshot(p);
    officialAttempts.push({...latest,affiliate_link:p.link,qualified:!!valid});
    if(valid)officialRows.push(latest);
   }
  }
  for(const r of official.rows)if(!officialAttempts.some(a=>a.product_id===r.product_id&&a.affiliate_link===r.affiliate_link&&a.checked_at>=r.checked_at))officialAttempts.push({...r,qualified:false});
  if(monitor&&['ok','running'].includes(monitor.status)){
   let raw={};try{raw=JSON.parse(monitor.offers||'{}');}catch{}
   for(const [id,o] of Object.entries(raw))if(!officialAttempts.some(r=>r.product_id===id&&r.affiliate_link===o.link&&r.checked_at===monitor.finished)){
    const p=products.find(p=>p.id===id);if(p)officialAttempts.push({product_id:id,affiliate_link:p.link,checked_at:monitor.finished,qualified:false});
   }
  }
 }
 return summarizeCollection(products,{history:history.rows,official:officialRows,officialAttempts,attempts:attempts.rows,references:references.rows,workerFailures:workerFailures.rows,manualAttempts:manualAttempts.rows,monitor:requireOfficialIdentity?null:monitor,now,attemptsAvailable:attemptSchema,paused:!enabled});
}
