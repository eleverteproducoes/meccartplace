import test from 'node:test';
import assert from 'node:assert/strict';
import {timingSafeEqual} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {onRequest as auth} from '../functions/admin/_middleware.js';
import {onRequestGet as getSite,onRequestPut as putSite} from '../functions/admin/site.js';
import {onRequestPost as release} from '../functions/admin/site-release.js';
import {drainSiteReleaseOutbox} from '../lib/post-publication-executor.js';
import {ensureTeam} from '../lib/ai-team.js';
import {ensureJobs} from '../lib/jobs.js';
import worker from '../automation-worker/index.js';
import {PREVIEW_ORIGIN as origin} from '../lib/human-publication-policy.js';

function fixture(t){
 const sql=new DatabaseSync(':memory:');
 for(const file of ['001-foundation.sql','005-site-release-preview.sql','015-transaction-invariants-preview.sql','009-site-release-outbox-preview.sql'])sql.exec(readFileSync('infra/'+file,'utf8'));
 let race;
 class S{
  constructor(q,args=[]){this.q=q;this.args=args}
  bind(...args){return new S(this.q,args);}
  async first(){return sql.prepare(this.q).get(...this.args)??null}
  async all(){return {results:sql.prepare(this.q).all(...this.args)}}
  async run(){return this.exec()}
  exec(){return /^\s*SELECT\b/i.test(this.q)?{results:sql.prepare(this.q).all(...this.args)}:{meta:{changes:Number(sql.prepare(this.q).run(...this.args).changes)}}}
 }
 const db={prepare:q=>new S(q),async batch(xs){
  if(race&&xs.some(x=>x.q.includes("UPDATE site_release_outbox SET state='done'"))){const fn=race;race=null;fn(sql)}
  sql.exec('BEGIN');try{const out=xs.map(x=>x.exec());sql.exec('COMMIT');return out;}catch(e){sql.exec('ROLLBACK');throw e;}
 }};
 if(!crypto.subtle.timingSafeEqual){Object.defineProperty(crypto.subtle,'timingSafeEqual',{configurable:true,value:(a,b)=>timingSafeEqual(Buffer.from(a),Buffer.from(b))});t.after(()=>delete crypto.subtle.timingSafeEqual)}
 const network=t.mock.method(globalThis,'fetch',()=>{throw Error('unexpected external operation')});
 t.after(()=>{assert.equal(network.mock.callCount(),0);sql.close()});
 const env={TRAFFIC_DB:db,ADMIN_PASSWORD:'fixture-password-for-c4-executor-0123456789',MELI_OAUTH_ORIGIN:origin,REVIEW_DEDUP_PREVIEW:'1'};
 const login=async()=>{const r=await auth({env,data:{},request:new Request(origin+'/admin/login',{method:'POST',headers:{Origin:origin},body:new URLSearchParams({password:env.ADMIN_PASSWORD})}),next(){throw Error('login')}});assert.equal(r.status,303);return r.headers.get('Set-Cookie').split(';')[0]};
 const call=(path,handler,method,body,cookie)=>{const request=new Request(origin+path,{method,headers:{Origin:origin,'Content-Type':'application/json',Accept:'application/json',Cookie:cookie},...(body?{body:JSON.stringify(body)}:{})}),data={};return auth({env,data,request,next:()=>handler({env,data,request})})};
 const publish=async(count=1)=>{
  const cookie=await login(),baseRes=await call('/admin/site',getSite,'GET',null,cookie);assert.equal(baseRes.status,200);
  const base=await baseRes.json();
  const added=Array.from({length:count},(_,i)=>({...base.products[0],id:'p-'+(i+1).toString(16).padStart(20,'0'),name:'Produto fictício '+i,link:'https://meli.la/C4fixture'+i,visible:true}));
  const stage=await call('/admin/site',putSite,'PUT',{revision:base.revision,expectedRevision:base.revision,baseFingerprint:base.releaseFingerprint,fields:base.fields,products:[...base.products,...added],confirmed:true},cookie);
  assert.equal(stage.status,200,await stage.clone().text());
  const draft=await stage.json(),body={id:draft.id,fingerprint:draft.fingerprint,confirmed:true};
  const approve=await call('/admin/site-release',release,'POST',{...body,action:'approve'},cookie);
  assert.equal(approve.status,200,await approve.clone().text());
  const published=await call('/admin/site-release',release,'POST',{...body,action:'publish'},cookie);
  assert.equal(published.status,200,await published.clone().text());
  return {id:draft.id,added,published:await published.json()};
 };
 const tasks=()=>sql.prepare('SELECT * FROM site_release_outbox ORDER BY id').all();
 const count=table=>sql.prepare('SELECT COUNT(*) n FROM '+table).get().n;
 const hide=product=>{const latest=sql.prepare('SELECT * FROM site_versions ORDER BY revision DESC LIMIT 1').get(),content=JSON.parse(latest.content);content.products.find(p=>p.id===product.id).visible=false;sql.prepare('INSERT INTO site_versions(revision,content) VALUES(?,?)').run(latest.revision+1,JSON.stringify(content));};
 return {db,env,sql,publish,tasks,count,hide,race(fn){race=fn}};
}

test('C4 real release → deterministic internal outbox; concurrent drains, bounded batches and no duplicate handoff',async t=>{
 const f=fixture(t);await ensureTeam(f.db);const release=await f.publish(2);
 assert.equal(f.tasks().length,6);assert.ok(f.tasks().every(x=>x.state==='pending'&&x.release_id===release.id));
 assert.equal(f.count('ai_messages'),0);assert.equal(f.count('ai_creative_requests'),0);
 const siteBefore=f.count('site_versions');
 // A noncanonical/missing preview marker must never drain this database.
 assert.equal((await drainSiteReleaseOutbox({...f.env,MELI_OAUTH_ORIGIN:'https://meccartplace.pages.dev'})).enabled,false);
 assert.equal((await drainSiteReleaseOutbox({...f.env,REVIEW_DEDUP_PREVIEW:'0'})).enabled,false);
 const first=await Promise.all([drainSiteReleaseOutbox(f.env,{limit:2}),drainSiteReleaseOutbox(f.env,{limit:2})]);
 assert.ok(first.every(x=>x.done<=2));
 await drainSiteReleaseOutbox(f.env);
 assert.ok(f.tasks().every(x=>x.state==='done'&&x.output_id&&x.attempts===1));
 assert.equal(f.count('ai_creative_requests'),2);
 assert.equal(f.count('ai_creative_request_items'),2);
 assert.equal(f.count('ai_messages'),4);
 assert.equal(f.count('ai_creatives'),0);assert.equal(f.count('seo_guides'),0);assert.equal(f.count('site_versions'),siteBefore);
 assert.equal((await drainSiteReleaseOutbox(f.env)).done,0);
 assert.equal(f.count('ai_messages'),4);
});
test('C4 SQL write failure rolls back side effect and completion; fixed retry uses backoff and same ID',async t=>{
 const f=fixture(t);await ensureTeam(f.db);await f.publish(1);
 let now=Date.now()+1;
 f.sql.exec("CREATE TRIGGER fixture_fail BEFORE INSERT ON ai_creative_request_items BEGIN SELECT RAISE(ABORT,'fixture-token-not-to-expose'); END;");
 const result=await drainSiteReleaseOutbox(f.env,{limit:1,clock:()=>now});
 assert.equal(result.retry,1);
 const task=f.tasks().find(x=>x.kind==='creative');
 assert.equal(task.state,'retry');assert.equal(task.attempts,1);assert.equal(task.output_id,null);
 assert.equal(task.reason,'TASK_WRITE_FAILED');assert.ok(task.available_at>now);
 assert.equal(f.count('ai_creative_requests'),0);assert.equal(f.count('ai_creative_request_items'),0);
 f.sql.exec('DROP TRIGGER fixture_fail');now=task.available_at-1;
 const premature=await drainSiteReleaseOutbox(f.env,{limit:1,clock:()=>now});assert.equal(premature.retry,0);
 assert.equal(f.tasks().find(x=>x.kind==='creative').state,'retry');
 now++;
 await drainSiteReleaseOutbox(f.env,{clock:()=>now});
 assert.equal(f.tasks().find(x=>x.kind==='creative').state,'done');
 assert.equal(f.tasks().find(x=>x.kind==='creative').attempts,2);
 assert.equal(f.count('ai_creative_requests'),1);assert.equal(f.count('ai_creative_request_items'),1);
});
test('C4 stale product and simultaneous site edit fail closed; no stale notification',async t=>{
 const f=fixture(t);await ensureTeam(f.db);const r=await f.publish(1);
 f.race(()=>f.hide(r.added[0]));
 const drained=await drainSiteReleaseOutbox(f.env);
 assert.equal(drained.done,0);assert.equal(drained.skipped,3);
 assert.ok(f.tasks().every(x=>x.reason==='STALE_RELEASE_OR_PRODUCT'&&x.state==='skipped'));
 assert.equal(f.count('ai_messages'),0);assert.equal(f.count('ai_creative_requests'),0);
});
test('C4 lease recovery, exhausted budget and exact C2 backfill; actual Worker Preview hook',async t=>{
 const f=fixture(t);await ensureTeam(f.db);await f.publish(1);
 // Fixture simulates a pre-009 exact C2 publication lacking outbox jobs.
 f.sql.exec('DROP TRIGGER site_release_outbox_no_delete_v1; DELETE FROM site_release_outbox;');
 f.sql.exec(readFileSync('infra/009-site-release-outbox-preview.sql','utf8'));
 const queued=await drainSiteReleaseOutbox(f.env,{limit:0});assert.equal(queued.backfilled,3);
 const now=Date.now(),creative=f.tasks().find(x=>x.kind==='creative'),gallery=f.tasks().find(x=>x.kind==='gallery');
 f.sql.prepare("UPDATE site_release_outbox SET state='running',attempts=1,lease_token='expired-fixture',lease_expires_at=? WHERE id=?").run(now-1,creative.id);
 f.sql.prepare("UPDATE site_release_outbox SET state='running',attempts=max_attempts,lease_token='spent-fixture',lease_expires_at=? WHERE id=?").run(now-1,gallery.id);
 await ensureJobs(f.db);f.sql.exec('UPDATE job_rules SET enabled=0');
 const pending=[];await worker.scheduled({},f.env,{waitUntil(p){pending.push(p)}});
 await Promise.all(pending);
 assert.equal(f.tasks().find(x=>x.kind==='creative').state,'done');
 assert.equal(f.tasks().find(x=>x.kind==='creative').attempts,2);
 assert.equal(f.tasks().find(x=>x.kind==='gallery').state,'failed');
 assert.equal(f.tasks().find(x=>x.kind==='gallery').reason,'ATTEMPTS_EXHAUSTED');
 assert.equal(f.tasks().find(x=>x.kind==='seo').state,'done');
 assert.equal(f.count('ai_messages'),1);assert.equal(f.count('ai_creative_requests'),1);
});

test('C4 ignored output cannot claim done; existing standard request is reused without duplicate or reopening',async t=>{
 const f=fixture(t);await ensureTeam(f.db);const r=await f.publish(1);
 const product=r.added[0],group=product.id+'::instagram::conversao::standard',existingId='req-'+'d'.repeat(16);
 f.sql.prepare("INSERT INTO ai_creative_requests(id,group_key,product_id,status,created_at,updated_at) VALUES(?,?,?,'prepared',1,1)").run(existingId,group,product.id);
 f.sql.exec("CREATE TRIGGER fixture_ignore BEFORE INSERT ON ai_creative_request_items BEGIN SELECT RAISE(IGNORE); END;");
 let now=Date.now()+1;
 assert.equal((await drainSiteReleaseOutbox(f.env,{limit:1,clock:()=>now})).retry,1);
 const retry=f.tasks().find(x=>x.kind==='creative');assert.equal(retry.state,'retry');assert.equal(retry.output_id,null);
 assert.equal(f.count('ai_creative_requests'),1);assert.equal(f.count('ai_creative_request_items'),0);
 f.sql.exec('DROP TRIGGER fixture_ignore');now=retry.available_at;
 const retried=await drainSiteReleaseOutbox(f.env,{clock:()=>now});
 assert.ok(retried.done>=1);
 assert.equal(f.tasks().find(x=>x.kind==='creative').output_id,existingId);
 assert.equal(f.count('ai_creative_requests'),1);assert.equal(f.count('ai_creative_request_items'),1);
 assert.equal(f.sql.prepare('SELECT status FROM ai_creative_requests WHERE id=?').get(existingId).status,'prepared');
 assert.equal(f.count('ai_creatives'),0);
});

test('C4 partially installed migration does not process a published task or create agent tables',async t=>{
 const f=fixture(t);await f.publish(1);
 f.sql.exec('DROP TRIGGER site_release_outbox_immutable_v1');
 assert.equal(f.sql.prepare("SELECT COUNT(*) n FROM sqlite_master WHERE name='ai_creative_requests'").get().n,0);
 await assert.rejects(drainSiteReleaseOutbox(f.env),/SITE_RELEASE_OUTBOX_SCHEMA_REQUIRED/);
 assert.ok(f.tasks().every(x=>x.state==='pending'&&x.attempts===0));
 assert.equal(f.sql.prepare("SELECT COUNT(*) n FROM sqlite_master WHERE name='ai_creative_requests'").get().n,0);
});
