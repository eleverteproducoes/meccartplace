import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {timingSafeEqual} from 'node:crypto';
import {onRequest as auth} from '../functions/admin/_middleware.js';
import * as editor from '../functions/admin/site.js';
import * as release from '../functions/admin/site-release.js';
import {initialSite} from '../lib/defaults.js';
import {backfillSiteReleaseOutbox} from '../lib/site-release-outbox.js';
import {drainSiteReleaseOutbox} from '../lib/post-publication-executor.js';
import {ensureTeam} from '../lib/ai-team.js';

const PREVIEW='https://feature-control-theme.meccartplace.pages.dev';
const PROD='https://meccartplace.pages.dev';
const MIG='009-site-release-outbox-preview.sql';
const password='c4-adversarial-fixture-not-real-secret';
async function fixture(t,{migration=true}={}){
 const sql=new DatabaseSync(':memory:');t.after(()=>sql.close());
 const migrate=name=>sql.exec(readFileSync('infra/'+name,'utf8'));
 for(const name of ['001-foundation.sql','005-site-release-preview.sql','015-transaction-invariants-preview.sql'])migrate(name);
 const product=initialSite.products[0],base={...initialSite,products:initialSite.products.map(p=>p.id===product.id?{...p,visible:false}:p)};
 sql.prepare('INSERT INTO site_versions VALUES(1,?)').run(JSON.stringify(base));
 migrate('008-site-release-guard-preview.sql');
 if(migration)migrate(MIG);
 class Statement{
  constructor(q,a=[]){this.q=q;this.a=a}
  bind(...a){return new Statement(this.q,a)}
  async first(){return sql.prepare(this.q).get(...this.a)??null}
  async all(){return {results:sql.prepare(this.q).all(...this.a)}}
  async run(){return {meta:{changes:Number(sql.prepare(this.q).run(...this.a).changes)}}}
 }
 // Real SQLite transaction and synchronous step execution, matching atomic D1 batch semantics.
 const db={prepare:q=>new Statement(q),async batch(stmts){sql.exec('BEGIN');try{
  const out=stmts.map(s=>/^\s*SELECT\b/i.test(s.q)?{results:sql.prepare(s.q).all(...s.a)}:{meta:{changes:Number(sql.prepare(s.q).run(...s.a).changes)}});
  sql.exec('COMMIT');return out;
 }catch(e){sql.exec('ROLLBACK');throw e;}}};
 if(!crypto.subtle.timingSafeEqual){Object.defineProperty(crypto.subtle,'timingSafeEqual',{configurable:true,value:(a,b)=>timingSafeEqual(Buffer.from(a),Buffer.from(b))});t.after(()=>delete crypto.subtle.timingSafeEqual)}
 const env={TRAFFIC_DB:db,ADMIN_PASSWORD:password,MELI_OAUTH_ORIGIN:PREVIEW};
 const login=await auth({env,data:{},request:new Request(PREVIEW+'/admin/login',{method:'POST',body:new URLSearchParams({password})}),next(){throw Error('Unexpected continuation')}});
 assert.equal(login.status,303);
 const cookie=login.headers.get('set-cookie').split(';')[0];
 const call=(path,handler,body,{method=body===undefined?'GET':'POST',origin=PREVIEW,headers={},signed=true,basic=false}={})=>{
  const request=new Request(origin+path,{method,headers:{Origin:origin,Accept:'application/json','Content-Type':'application/json',...(signed?{Cookie:cookie}:{}),...(basic?{Authorization:'Basic '+btoa('admin:'+password)}:{}),...headers},...(body===undefined?{}:{body:JSON.stringify(body)})});
  const data={};return auth({env,request,data,next:()=>handler({env,request,data})});
 };
 const count=table=>sql.prepare('SELECT count(*) n FROM '+table).get().n;
 const stage=async()=>{
  const page=await (await call('/admin/site',editor.onRequestGet)).json();
  const p=page.products.find(p=>p.id===product.id);
  const draft=await call('/admin/site',editor.onRequestPatch,{product:{...p,visible:true},expectedRevision:page.revision,baseFingerprint:page.releaseFingerprint,productFingerprint:page.productFingerprints[p.id],confirmed:true},{method:'PATCH'});
  assert.equal(draft.status,200,await draft.clone().text());return draft.json();
 };
 const decide=(draft,action,extra={},options={})=>call('/admin/site-release',release.onRequestPost,{id:draft.id,fingerprint:draft.fingerprint,action,confirmed:true,...extra},options);
 const get=draft=>call('/admin/site-release?id='+draft.id,release.onRequestGet);
 return {db,sql,env,stage,decide,count,migrate,get,call};
}

test('C4 application requires 009 for new product: no changes on missing schema; exact guarded atomic outbox; replay and alias blocked',async t=>{
 const f=await fixture(t,{migration:false}),draft=await f.stage();
 assert.equal((await f.decide(draft,'approve')).status,200);
 const missing=await f.decide(draft,'publish');
 assert.equal(missing.status,503);
 assert.equal(f.count('site_versions'),1);assert.equal(f.sql.prepare('SELECT status FROM site_release_requests WHERE id=?').get(draft.id).status,'approved');
 f.migrate(MIG);f.migrate(MIG);assert.equal(f.count('site_release_outbox'),0);
 // Fail a real downstream insertion; publication ledger and site must roll back.
 f.sql.exec("CREATE TRIGGER adversarial_fail_outbox BEFORE INSERT ON site_release_outbox WHEN NEW.kind='seo' BEGIN SELECT RAISE(ABORT,'fixture simulated enqueue failure'); END");
 assert.equal((await f.decide(draft,'publish')).status,503);
 assert.equal(f.count('site_versions'),1);assert.equal(f.count('site_release_outbox'),0);
 assert.equal(f.sql.prepare('SELECT status FROM site_release_requests WHERE id=?').get(draft.id).status,'approved');
 f.sql.exec('DROP TRIGGER adversarial_fail_outbox');
 for(const origin of [PROD,'https://a1b2c3d4.meccartplace.pages.dev'])assert.equal((await f.decide(draft,'publish',{}, {origin})).status,404,origin);
 assert.equal((await f.decide(draft,'publish',{}, {signed:false,basic:true})).status,403);
 const [first,second]=await Promise.all([f.decide(draft,'publish'),f.decide(draft,'publish')]);
 assert.deepEqual([first.status,second.status].sort(),[200,409]);
 assert.equal(f.count('site_versions'),2);assert.equal(f.count('site_release_outbox'),3);
 const tasks=f.sql.prepare('SELECT * FROM site_release_outbox ORDER BY kind').all();
 assert.deepEqual(tasks.map(x=>x.kind),['creative','gallery','seo']);
 assert.ok(tasks.every(x=>x.release_id===draft.id&&x.release_fingerprint===draft.fingerprint&&x.site_revision===2&&x.state==='pending'));
 assert.equal((await f.decide(draft,'publish')).status,409);
 assert.equal((await backfillSiteReleaseOutbox(f.db)).enqueued,0);
 assert.equal(f.count('site_release_outbox'),3);
 assert.equal(f.sql.prepare('PRAGMA integrity_check').get().integrity_check,'ok');
});

test('C4 executor recovers crashed lease, rolls back failed side effect, then retries once without provider traffic',async t=>{
 const f=await fixture(t),draft=await f.stage();
 assert.equal((await f.decide(draft,'approve')).status,200);assert.equal((await f.decide(draft,'publish')).status,200);
 await ensureTeam(f.db);
 const fetch=t.mock.method(globalThis,'fetch',()=>{throw Error('provider forbidden')});
 const env={...f.env,REVIEW_DEDUP_PREVIEW:'1'};
 const now=Date.now()+5000,clock=()=>now;
 const rows=f.sql.prepare('SELECT * FROM site_release_outbox').all(),gallery=rows.find(r=>r.kind==='gallery'),seo=rows.find(r=>r.kind==='seo');
 // An executor died after its claim without committing an effect.
 f.sql.prepare("UPDATE site_release_outbox SET state='running',attempts=1,lease_token='dead-worker',lease_expires_at=?,updated_at=? WHERE id=?").run(now-1,now-61000,gallery.id);
 // A second live task would still have a valid lease; do not steal it.
 f.sql.prepare("UPDATE site_release_outbox SET state='running',attempts=1,lease_token='live-worker',lease_expires_at=?,updated_at=? WHERE id=?").run(now+1000,now,seo.id);
 // Creative effect fails after marking done within batch; roll back both.
 f.sql.exec("CREATE TRIGGER abort_creative_side_effect BEFORE INSERT ON ai_creative_request_items BEGIN SELECT RAISE(ABORT,'fixture effect error'); END");
 for(const off of [{...env,MELI_OAUTH_ORIGIN:PROD},{...env,REVIEW_DEDUP_PREVIEW:'0'},{...env,MELI_OAUTH_ORIGIN:undefined}]){
  const stats=await drainSiteReleaseOutbox(off,{clock});assert.equal(stats.enabled,false);
 }
 const first=await drainSiteReleaseOutbox(env,{clock});
 assert.equal(first.enabled,true);assert.equal(first.done,1);assert.equal(first.retry,1);
 const lookup=kind=>f.sql.prepare('SELECT * FROM site_release_outbox WHERE kind=?').get(kind);
 assert.equal(lookup('gallery').state,'done');assert.equal(lookup('gallery').attempts,2);
 assert.equal(lookup('seo').lease_token,'live-worker');assert.equal(lookup('seo').attempts,1);
 assert.equal(lookup('creative').state,'retry');assert.equal(lookup('creative').output_id,null);
 assert.equal(f.count('ai_creative_requests'),0);assert.equal(f.count('ai_creative_request_items'),0);
 assert.equal(f.count('ai_messages'),1);
 f.sql.exec('DROP TRIGGER abort_creative_side_effect');
 const later=Math.max(lookup('creative').available_at,now+1001),retryClock=()=>later;
 // Concurrent workers both see the same due tasks; only one lease claimant wins.
 await Promise.all([drainSiteReleaseOutbox(env,{clock:retryClock}),drainSiteReleaseOutbox(env,{clock:retryClock})]);
 assert.equal(f.sql.prepare("SELECT count(*) n FROM site_release_outbox WHERE state='done'").get().n,3);
 assert.equal(lookup('seo').attempts,2);assert.equal(lookup('creative').attempts,2);
 assert.equal(f.count('ai_creative_requests'),1);assert.equal(f.count('ai_creative_request_items'),1);assert.equal(f.count('ai_messages'),2);
 await drainSiteReleaseOutbox(env,{clock:()=>later+10000});
 assert.equal(f.count('ai_creative_request_items'),1);assert.equal(f.count('ai_messages'),2);
 assert.equal(fetch.mock.callCount(),0);assert.equal(f.count('site_versions'),2);
});

test('C4 authenticated exact manual retry: stale/forged/terminal rejected, one receipt under concurrent click, failed attempt budget resumes',async t=>{
 const f=await fixture(t),draft=await f.stage();
 assert.equal((await f.decide(draft,'approve')).status,200);assert.equal((await f.decide(draft,'publish')).status,200);
 const rows=f.sql.prepare('SELECT * FROM site_release_outbox').all();
 const stamp=Date.now(),creative=rows.find(x=>x.kind==='creative'),seo=rows.find(x=>x.kind==='seo'),gallery=rows.find(x=>x.kind==='gallery');
 f.sql.prepare("UPDATE site_release_outbox SET state='failed',attempts=4,updated_at=?,finished_at=?,reason='ATTEMPTS_EXHAUSTED' WHERE id=?").run(stamp,stamp,creative.id);
 f.sql.prepare("UPDATE site_release_outbox SET state='done',attempts=1,updated_at=?,finished_at=?,output_id='fixture-effect' WHERE id=?").run(stamp,stamp,seo.id);
 f.sql.prepare("UPDATE site_release_outbox SET state='skipped',attempts=1,updated_at=?,finished_at=? WHERE id=?").run(stamp,stamp,gallery.id);
 const extra={taskId:creative.id,expectedUpdatedAt:stamp,expectedAttempts:4};
 const retry=(over={},options={})=>f.decide(draft,'retry_task',{...extra,...over},options);
 assert.equal((await retry({}, {signed:false})).status,401);assert.equal((await retry({}, {signed:false,basic:true})).status,403);
 const request=new Request(PREVIEW+'/admin/site-release',{method:'POST',headers:{Origin:PREVIEW,'Content-Type':'application/json'},body:JSON.stringify({id:draft.id,fingerprint:draft.fingerprint,action:'retry_task',confirmed:true,...extra})});
 const fake=await release.onRequestPost({request,env:f.env,data:{humanDecisionActor:'admin-session:'+'a'.repeat(64),humanDecisionGrant:{}}});assert.equal(fake.status,403);
 assert.equal((await retry({fingerprint:'a'.repeat(64)})).status,409);
 assert.equal((await retry({expectedUpdatedAt:stamp-1})).status,409);assert.equal((await retry({expectedAttempts:3})).status,409);
 assert.equal((await retry({taskId:seo.id,expectedAttempts:1})).status,409);assert.equal((await retry({taskId:gallery.id,expectedAttempts:1})).status,409);
 assert.equal((await retry({id:'sr-aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'})).status,400);
 assert.equal((await retry({taskId:draft.id+':not-present:creative'})).status,409);
 assert.equal(f.count('site_release_outbox_retry_events'),0);
 const race=await Promise.all([retry(),retry()]);assert.deepEqual(race.map(x=>x.status).sort(),[200,409]);
 const resumed=f.sql.prepare('SELECT * FROM site_release_outbox WHERE id=?').get(creative.id);
 assert.equal(resumed.attempts,4);assert.equal(resumed.max_attempts,7);assert.equal(resumed.state,'pending');assert.equal(resumed.finished_at,null);
 assert.equal(f.count('site_release_outbox_retry_events'),1);
 const receipt=f.sql.prepare('SELECT * FROM site_release_outbox_retry_events').get();
 assert.equal(receipt.task_id,creative.id);assert.equal(receipt.release_id,draft.id);assert.equal(receipt.release_fingerprint,draft.fingerprint);
 assert.equal(receipt.attempts,4);assert.equal(receipt.prior_updated_at,stamp);assert.equal(receipt.max_attempts_before,4);assert.equal(receipt.max_attempts_after,7);
 assert.match(receipt.actor,/^admin-session:[a-f0-9]{64}$/);assert.ok(receipt.retried_at>=stamp);
 assert.throws(()=>f.sql.exec('DELETE FROM site_release_outbox_retry_events'),/OUTBOX_RETRY_HISTORY_REQUIRED/);
 assert.throws(()=>f.sql.exec('UPDATE site_release_outbox_retry_events SET retried_at=1'),/OUTBOX_RETRY_HISTORY_REQUIRED/);
 assert.throws(()=>f.sql.exec('DELETE FROM site_release_outbox'),/OUTBOX_HISTORY_REQUIRED/);
 const env={...f.env,REVIEW_DEDUP_PREVIEW:'1'};
 const stats=await drainSiteReleaseOutbox(env,{clock:()=>resumed.available_at+1});
 assert.equal(stats.done,1);assert.equal(f.sql.prepare('SELECT attempts FROM site_release_outbox WHERE id=?').get(creative.id).attempts,5);
 assert.equal((await retry()).status,409);
});

test('C4 old queued release never creates effects after exact product becomes stale',async t=>{
 const f=await fixture(t),draft=await f.stage();
 assert.equal((await f.decide(draft,'approve')).status,200);assert.equal((await f.decide(draft,'publish')).status,200);
 const page=await (await f.call('/admin/site',editor.onRequestGet)).json(),product=page.products.find(p=>p.id===initialSite.products[0].id);
 const changed=await f.call('/admin/site',editor.onRequestPatch,{product:{...product,description:'Nova descrição em versão independente da fila anterior'},expectedRevision:page.revision,baseFingerprint:page.releaseFingerprint,productFingerprint:page.productFingerprints[product.id],confirmed:true},{method:'PATCH'});
 assert.equal(changed.status,200);const second=await changed.json();
 assert.equal((await f.decide(second,'approve')).status,200);assert.equal((await f.decide(second,'publish')).status,200);
 assert.equal(f.count('site_versions'),3);assert.equal(f.count('site_release_outbox'),3);
 const stats=await drainSiteReleaseOutbox({...f.env,REVIEW_DEDUP_PREVIEW:'1'},{clock:()=>Date.now()+1000});
 assert.equal(stats.skipped,3);assert.equal(stats.done,0);
 assert.equal(f.count('ai_creative_requests'),0);assert.equal(f.count('ai_creative_request_items'),0);assert.equal(f.count('ai_messages'),0);
 assert.ok(f.sql.prepare('SELECT state,reason FROM site_release_outbox').all().every(r=>r.state==='skipped'&&r.reason==='STALE_RELEASE_OR_PRODUCT'));
});
