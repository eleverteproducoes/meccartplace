import {requireTransactionInvariants,transactionInvariantStatement,captureMutationCount,changedCountSQL,clearMutationCount} from './transaction-invariants.js';
import {hydrateSite} from './site.js';
import {initialSite} from './defaults.js';
import {humanDecisionActorFor} from '../functions/admin/_middleware.js';
const states=['pending','running','retry','done','skipped','failed'];
const kindsFor=p=>['creative','seo',...((p.images||[]).length<=1?['gallery']:[])];
const actorValid=a=>typeof a==='string'&&/^admin-session:[a-f0-9]{64}$/.test(a);
const json=x=>{try{return JSON.parse(x);}catch{return null;}};
const digest=async value=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value))),b=>b.toString(16).padStart(2,'0')).join('');
export async function siteReleaseFingerprint(r){
 return digest(JSON.stringify([r.kind,r.source,r.baseRevision,r.baseContent,r.content,r.proposal,r.guideBase]));
}
export async function requireSiteReleaseOutboxSchema(db){
 if(!db)throw Error('SITE_RELEASE_OUTBOX_SCHEMA_REQUIRED');
 try{
  const r=await db.prepare("SELECT COUNT(*) n FROM sqlite_master WHERE (type='table' AND name IN ('site_release_outbox','site_release_outbox_retry_events','site_release_outbox_backfill_checks')) OR (type='trigger' AND name IN ('site_release_outbox_exact_insert_v1','site_release_outbox_immutable_v1','site_release_outbox_on_publish_v1','site_release_outbox_no_delete_v1','site_release_outbox_retry_no_update_v1','site_release_outbox_retry_no_delete_v1','site_release_outbox_no_replace_v1','site_release_outbox_retry_no_replace_v1'))").first();
  if(r?.n!==11)throw Error('missing');
  await db.prepare('SELECT id,release_id,product_id,kind,site_revision,release_fingerprint,product_json,state,attempts,max_attempts,available_at,lease_token,lease_expires_at,reason,created_at,updated_at,finished_at,output_id FROM site_release_outbox LIMIT 0').all();
 }catch{throw Error('SITE_RELEASE_OUTBOX_SCHEMA_REQUIRED');}
}
export async function outboxAvailable(db){
 try{await requireSiteReleaseOutboxSchema(db);return true;}catch{return false;}
}
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
// C2 receipt and exact historical persisted publication, not current visibility.
async function exactRelease(db,r){
 if(!r||r.kind!=='site'||r.status!=='published'||r.post_publish_state!=='pending_c4'||
  !Number.isSafeInteger(r.base_revision)||r.published_revision!==r.base_revision+1||
  !actorValid(r.created_by)||!actorValid(r.approved_by)||!actorValid(r.decided_by)||!Number.isSafeInteger(r.created_at)||!Number.isSafeInteger(r.approved_at)||!Number.isSafeInteger(r.decided_at)||r.created_at<0||r.approved_at<r.created_at||r.decided_at<r.approved_at||r.decided_at>Date.now()+1000)return null;
 const content=json(r.content),proposal=r.proposal_json===null?null:json(r.proposal_json),guideBase=r.guide_base_json===null?null:json(r.guide_base_json);
 if(!Array.isArray(content?.products)||content.products.length>100||
  (r.source==='proposal'&&!proposal)||(r.source==='editor'&&proposal!==null)||guideBase!==null)return null;
 const fingerprint=await siteReleaseFingerprint({kind:r.kind,source:r.source,baseRevision:r.base_revision,baseContent:r.base_content,content,proposal,guideBase});
 if(fingerprint!==r.fingerprint)return null;
 const row=await db.prepare('SELECT content FROM site_versions WHERE revision=?').bind(r.published_revision).first();
 if(row?.content!==r.content)return null;
 let base;
 if(r.base_revision===0&&r.base_content===null)base=initialSite;
 else{
  const b=await db.prepare('SELECT content FROM site_versions WHERE revision=?').bind(r.base_revision).first();
  if(!b||b.content!==r.base_content)return null;
  base=json(b.content);
 }
 const old=base?.products??initialSite.products;
 if(!Array.isArray(old))return null;
 return {release:r,products:content.products.filter(p=>p.visible===true&&!old.some(q=>q.id===p.id&&q.visible===true))};
}
export async function verifyOutboxItem(db,row){
 const exact=await exactRelease(db,await db.prepare('SELECT * FROM site_release_requests WHERE id=?').bind(row.release_id).first());
 if(!exact||exact.release.fingerprint!==row.release_fingerprint||exact.release.published_revision!==row.site_revision)return null;
 const published=exact.products.find(p=>p.id===row.product_id);
 if(!published||!kindsFor(published).includes(row.kind)||!same(published,json(row.product_json))||
  row.id!==row.release_id+':'+row.product_id+':'+row.kind)return null;
 const current=await db.prepare('SELECT revision,content FROM site_versions ORDER BY revision DESC LIMIT 1').first();
 if(!current)return null;
 const site=hydrateSite(current.revision,JSON.parse(current.content));
 const product=site.products.find(p=>p.id===row.product_id&&p.visible===true);
 if(!product||!same(product,published))return null;
 return {release:exact.release,product,site,siteContent:current.content};
}
export async function backfillSiteReleaseOutbox(db,{limit=30}={}){
 await requireSiteReleaseOutboxSchema(db);
 const {results}=await db.prepare("SELECT * FROM site_release_requests r WHERE r.kind='site' AND r.status='published' AND r.post_publish_state='pending_c4' AND NOT EXISTS(SELECT 1 FROM site_release_outbox o WHERE o.release_id=r.id) AND NOT EXISTS(SELECT 1 FROM site_release_outbox_backfill_checks c WHERE c.release_id=r.id AND c.release_fingerprint=r.fingerprint AND c.recheck_at>?) ORDER BY r.decided_at,r.id LIMIT ?").bind(Date.now(),Math.max(1,Math.min(100,Number.isSafeInteger(limit)?limit:30))).all();
 let enqueued=0,skipped=0;
 for(const r of results){
  const valid=await exactRelease(db,r);
  if(!valid||!valid.products.length){
   skipped++;const now=Date.now();
   await db.prepare(`INSERT INTO site_release_outbox_backfill_checks(release_id,release_fingerprint,checked_at,recheck_at,reason)
    VALUES(?,?,?,?,?) ON CONFLICT(release_id) DO UPDATE SET release_fingerprint=excluded.release_fingerprint,checked_at=excluded.checked_at,recheck_at=excluded.recheck_at,reason=excluded.reason`).bind(r.id,r.fingerprint,now,now+3600000,'Recibo histórico incompatível ou sem produto que se tornou visível.').run();
   continue;
  }
  // One atomic SELECT, guarded by raw receipt + historical site revision. The
  // exact-insert trigger independently rejects stale or invalid rows.
  const jobs=valid.products.flatMap(p=>kindsFor(p).map(kind=>({id:r.id+':'+p.id+':'+kind,productId:p.id,kind})));
  const result=await db.prepare(`INSERT OR IGNORE INTO site_release_outbox(id,release_id,product_id,kind,site_revision,release_fingerprint,product_json,available_at,created_at,updated_at)
   SELECT json_extract(j.value,'$.id'),r.id,json_extract(j.value,'$.productId'),json_extract(j.value,'$.kind'),r.published_revision,r.fingerprint,
   p.value,r.decided_at,r.decided_at,r.decided_at
   FROM json_each(?) j JOIN site_release_requests r ON r.id=?
   JOIN site_versions v ON v.revision=r.published_revision AND v.content=r.content
   JOIN json_each(r.content,'$.products') p ON json_extract(p.value,'$.id')=json_extract(j.value,'$.productId')
   WHERE r.fingerprint=? AND r.content=? AND r.base_content IS ? AND r.status='published' AND r.post_publish_state='pending_c4'
   AND r.approved_by=? AND r.approved_at=? AND r.decided_by=? AND r.decided_at=? AND r.created_by=? AND r.created_at=? AND r.source=? AND r.proposal_json IS ? AND r.guide_base_json IS ?`)
   .bind(JSON.stringify(jobs),r.id,r.fingerprint,r.content,r.base_content,r.approved_by,r.approved_at,r.decided_by,r.decided_at,r.created_by,r.created_at,r.source,r.proposal_json,r.guide_base_json).run();
  enqueued+=Number(result.meta.changes)||0;
 }
 return {enqueued,skipped};
}
const blankCounts=()=>Object.fromEntries([...states,'total'].map(s=>[s,0]));
export async function siteReleaseOutboxSummaries(db,ids,{detail=false}={}){
 const available=await outboxAvailable(db);
 const map=new Map(ids.map(id=>[id,{available,counts:blankCounts(),...(detail?{items:[]}:{})}]));
 if(!available||!ids.length)return map;
 const {results}=await db.prepare('SELECT release_id,state,COUNT(*) n FROM site_release_outbox WHERE release_id IN (SELECT value FROM json_each(?)) GROUP BY release_id,state').bind(JSON.stringify(ids)).all();
 for(const row of results){const entry=map.get(row.release_id);if(entry&&states.includes(row.state)){entry.counts[row.state]=row.n;entry.counts.total+=row.n;}}
 if(detail){
  const {results:checks}=await db.prepare('SELECT release_id,checked_at,recheck_at,reason FROM site_release_outbox_backfill_checks WHERE release_id IN (SELECT value FROM json_each(?))').bind(JSON.stringify(ids)).all();
  for(const row of checks)if(map.get(row.release_id)?.counts.total===0)map.get(row.release_id).backfillCheck={checkedAt:row.checked_at,recheckAt:row.recheck_at,reason:row.reason};
  const {results:rows}=await db.prepare('SELECT id,release_id,product_id,kind,state,attempts,max_attempts,available_at,updated_at,finished_at,reason,output_id,lease_expires_at FROM site_release_outbox WHERE release_id IN (SELECT value FROM json_each(?)) ORDER BY product_id,kind').bind(JSON.stringify(ids)).all();
  const {results:retryRows}=await db.prepare(`SELECT * FROM (
   SELECT task_id,actor,retried_at,attempts,prior_state,max_attempts_before,max_attempts_after,ROW_NUMBER() OVER(PARTITION BY task_id ORDER BY retried_at DESC,id DESC) rn
   FROM site_release_outbox_retry_events WHERE release_id IN (SELECT value FROM json_each(?))) WHERE rn=1`).bind(JSON.stringify(ids)).all();
  const retries=new Map(retryRows.map(x=>[x.task_id,{actor:x.actor.slice(0,26),at:x.retried_at,attempts:x.attempts,priorState:x.prior_state,maxAttemptsBefore:x.max_attempts_before,maxAttemptsAfter:x.max_attempts_after}]));
  for(const row of rows)map.get(row.release_id)?.items.push({id:row.id,productId:row.product_id,kind:row.kind,state:row.state,attempts:row.attempts,maxAttempts:row.max_attempts,availableAt:row.available_at,updatedAt:row.updated_at,finishedAt:row.finished_at,reason:row.reason,outputId:row.output_id,leaseExpiresAt:row.lease_expires_at,lastRetry:retries.get(row.id)||null});
 }
 return map;
}
export async function retrySiteReleaseTask(db,{id,fingerprint,taskId,expectedUpdatedAt,expectedAttempts,data,request}){
 const actor=humanDecisionActorFor(data,request,db);
 if(!actor||request.method!=='POST'||new URL(request.url).pathname!=='/admin/site-release')return null;
 await requireSiteReleaseOutboxSchema(db);
 await requireTransactionInvariants(db);
 if(!Number.isSafeInteger(expectedUpdatedAt)||!Number.isSafeInteger(expectedAttempts)||expectedAttempts<0)return null;
 const row=await db.prepare('SELECT * FROM site_release_outbox WHERE id=? AND release_id=?').bind(taskId,id).first();
 if(!row||row.release_fingerprint!==fingerprint||row.updated_at!==expectedUpdatedAt||row.attempts!==expectedAttempts||!['retry','failed'].includes(row.state))return null;
 const exact=await verifyOutboxItem(db,row);if(!exact)return null;
 const now=Math.max(Date.now(),row.updated_at+1);
 const maxAttempts=row.attempts>=row.max_attempts?row.attempts+3:row.max_attempts;
 const eventId=crypto.randomUUID(),mutationId=crypto.randomUUID(),changed=changedCountSQL(mutationId);
 const eventValues=[eventId,taskId,id,fingerprint,row.state,row.attempts,row.updated_at,row.max_attempts,maxAttempts,actor,now];
 const [updated]=await db.batch([
  db.prepare(`UPDATE site_release_outbox SET state='pending',max_attempts=?,available_at=?,updated_at=?,finished_at=NULL,reason='',lease_token=NULL,lease_expires_at=NULL
   WHERE id=? AND release_id=? AND release_fingerprint=? AND state=? AND attempts=? AND updated_at=? AND max_attempts=?
   AND EXISTS(SELECT 1 FROM site_release_requests r JOIN site_versions v ON v.revision=r.published_revision AND v.content=r.content WHERE r.id=? AND r.status='published' AND r.fingerprint=? AND r.content=? AND r.decided_by=? AND r.decided_at=? AND r.approved_by=? AND r.approved_at=?)
   AND COALESCE((SELECT MAX(revision) FROM site_versions),0)=? AND (SELECT content FROM site_versions ORDER BY revision DESC LIMIT 1) IS ?`)
   .bind(maxAttempts,now,now,taskId,id,fingerprint,row.state,row.attempts,row.updated_at,row.max_attempts,id,fingerprint,exact.release.content,exact.release.decided_by,exact.release.decided_at,exact.release.approved_by,exact.release.approved_at,exact.site.revision,exact.siteContent),
  captureMutationCount(db,mutationId),
  db.prepare(`INSERT INTO site_release_outbox_retry_events(id,task_id,release_id,release_fingerprint,prior_state,attempts,prior_updated_at,max_attempts_before,max_attempts_after,actor,retried_at)
   SELECT ?,?,?,?,?,?,?,?,?,?,? WHERE ${changed.sql}=1`).bind(...eventValues,...changed.args),
  transactionInvariantStatement(db,{sql:`NOT EXISTS(SELECT 1 FROM transaction_mutation_counts WHERE operation_id=?) OR (${changed.sql}>0 AND (${changed.sql}<>1 OR NOT EXISTS(
   SELECT 1 FROM site_release_outbox_retry_events WHERE id=? AND task_id=? AND release_id=? AND release_fingerprint=? AND prior_state=? AND attempts=? AND prior_updated_at=? AND max_attempts_before=? AND max_attempts_after=? AND actor=? AND retried_at=?)))`,
   args:[mutationId,...changed.args,...changed.args,...eventValues]}),
  clearMutationCount(db,mutationId)
 ]);
 return updated.meta.changes?{ok:true,id,taskId,state:'pending',attempts:row.attempts,maxAttempts,updatedAt:now}:null;
}
