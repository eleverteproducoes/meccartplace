import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { dailyQueue, selectOnlyDb } from '../lib/operator-queue.js';
import { onRequestGet } from '../functions/admin/operator-data.js';
import { REVIEW_PREVIEW, ensureReviewDedupe } from '../lib/review-dedupe.js';
import { ensureTeam } from '../lib/ai-team.js';
import { ensureFinance } from '../lib/finance.js';
import { ensureMarketing } from '../lib/marketing.js';
import { ensureJobs } from '../lib/jobs.js';
import { ensureReferenceAudit } from '../lib/offer-reference-audit.js';
import { ensureStoreAutopilot } from '../lib/store-autopilot.js';
import { initialSite } from '../lib/defaults.js';
import { today } from '../assets/finance-model.js';

function fixture(t){
 const sqlite=new DatabaseSync(':memory:');
 t.after(()=>sqlite.close());
 sqlite.exec(readFileSync(new URL('../infra/001-foundation.sql',import.meta.url),'utf8'));
 const reads=[],writes=[];
 let sealed=false,failed=null;
 function check(sql,write=false){
  if(write){writes.push(sql);if(sealed)throw Error('WRITE_ATTEMPT');}
  else{reads.push(sql);if(failed?.test(sql))throw Error('QUERY_FAILED');}
 }
 class Statement{
  constructor(sql,args=[]){this.sql=sql;this.args=args;}
  bind(...args){return new Statement(this.sql,args);}
  async first(){check(this.sql);return sqlite.prepare(this.sql).get(...this.args)??null;}
  async all(){check(this.sql);return {results:sqlite.prepare(this.sql).all(...this.args)};}
  async run(){check(this.sql,true);return {meta:{changes:Number(sqlite.prepare(this.sql).run(...this.args).changes)}};}
 }
 const db={
  prepare(sql){return new Statement(sql);},
  async batch(statements){
   return Promise.all(statements.map(s=>/^\s*SELECT\b|^\s*PRAGMA\b/i.test(s.sql)?s.all():s.run()));
  }
 };
 return {db,sqlite,reads,writes,seal(){reads.length=0;writes.length=0;sealed=true;},fail(regexp){failed=regexp;}};
}
async function prepared(t){
 const f=fixture(t);
 await ensureTeam(f.db);
 await ensureReferenceAudit(f.db);
 await ensureStoreAutopilot(f.db);
 await ensureFinance(f.db);
 await ensureMarketing(f.db);
 await ensureJobs(f.db);
 await ensureReviewDedupe(f.db);
 const now=Date.now();
 f.sqlite.prepare('INSERT INTO site_versions(revision,content) VALUES(?,?)').run(1,JSON.stringify(initialSite));
 const product=initialSite.products.find(p=>p.visible);
 f.sqlite.prepare("UPDATE automation_state SET status='ok',finished=?,offers=? WHERE id=1")
  .run(now-1000,JSON.stringify({[product.id]:{price:99,link:product.link}}));
 // Raw legacy monitor observation deliberately lacks an identity/receipt in Preview.
 f.seal();
 return {...f,now,product};
}

const exactReads=(queries,pattern)=>queries.filter(q=>pattern.test(q)).length;
const pipeline=(q,key)=>q.pipeline.find(s=>s.key===key);
const get=async(db,origin=REVIEW_PREVIEW)=>{
 const response=await onRequestGet({env:{TRAFFIC_DB:db},request:new Request(origin+'/admin/operator-data')});
 assert.equal(response.status,200);
 return response.json();
};

test('Preview queue reuses one catalog, monitor, offer and dispute read; legitimate empty stages remain zero',async t=>{
 const f=await prepared(t);
 const q=await get(f.db);
 assert.equal(q.offers.items.some(item=>item.id===f.product.id),true,'raw official remains in queue for new identity/receipt');
 assert.match(pipeline(q,'verified_offers').state,/^0\//);
 assert.equal(pipeline(q,'verified_offers').status,'blocked');
 assert.equal(pipeline(q,'results').state,null);
 assert.equal(pipeline(q,'results').status,'unavailable');
 assert.match(pipeline(q,'results').blocker,/não equivale a comissão zero/);
 assert.equal(pipeline(q,'maya_requests').state,'0 aberto(s) · 0 no total');
 assert.equal(pipeline(q,'creative_review').state,'0 em revisão · 0 aprovado(s)');
 assert.equal(pipeline(q,'active_campaigns').state,'0 ativa(s) · 0 planejada(s)');
 assert.equal(q.reviews.total,0);
 assert.deepEqual(q.bulletin.finance,{estimated:null,confirmed:null,received:null});
 assert.deepEqual(q.bulletin.pending,[]);
 assert.ok(q.autopilot);
 assert.ok(q.health);
 assert.equal(exactReads(f.reads,/FROM site_versions\b/),1);
 assert.equal(exactReads(f.reads,/FROM automation_state\b/),1);
 assert.equal(exactReads(f.reads,/FROM offer_price_history h\b/),1);
 assert.equal(exactReads(f.reads,/FROM offer_reference_checks c\b/),1);
 assert.equal(exactReads(f.reads,/FROM agent_samples\b/),1);
 assert.deepEqual(f.writes,[]);
});

test('Preview financial amounts distinguish actual ledger entries from missing amounts and attribution',async t=>{
 const f=await prepared(t),day=today(new Date(f.now));
 f.sqlite.prepare("INSERT INTO finance_entries(id,kind,category,description,amount,status,event_date,created,updated) VALUES(?,?,?,?,?,?,?,?,?)")
  .run('estimate','commission','Mercado Livre','Estimativa',250,'estimated',day,f.now,f.now);
 let q=await get(f.db);
 assert.deepEqual(q.bulletin.finance,{estimated:250,confirmed:null,received:null});
 assert.equal(pipeline(q,'results').state,null);
 f.sqlite.prepare("INSERT INTO finance_entries(id,kind,category,description,amount,status,event_date,created,updated) VALUES(?,?,?,?,?,?,?,?,?)")
  .run('approved','commission','Mercado Livre','Comissão registrada',990,'approved',day,f.now,f.now);
 q=await get(f.db);
 assert.deepEqual(q.bulletin.finance,{estimated:250,confirmed:990,received:null});
 assert.equal(pipeline(q,'results').state,'R$ 9,90 registrados como confirmados');
 assert.match(pipeline(q,'results').blocker,/não demonstram atribuição/);
 assert.deepEqual(f.writes,[]);
});

test('Preview failed dispute query cannot show a verified offer; other stages remain independent',async t=>{
 const f=await prepared(t);
 f.fail(/FROM offer_reference_checks c\b/);
 const q=await get(f.db);
 assert.equal(q.offers,null);
 assert.equal(pipeline(q,'verified_offers').state,null);
 assert.equal(pipeline(q,'verified_offers').status,'unavailable');
 assert.equal(pipeline(q,'maya_requests').status,'idle');
 assert.equal(exactReads(f.reads,/FROM site_versions\b/),1);
 assert.equal(exactReads(f.reads,/FROM automation_state\b/),1);
 assert.equal(exactReads(f.reads,/FROM offer_price_history h\b/),1);
 assert.equal(exactReads(f.reads,/FROM offer_reference_checks c\b/),1);
 assert.deepEqual(f.writes,[]);
});

test('Preview applies existing exact listing and repeated failure checks without mutating policy or catalog',async t=>{
 const f=await prepared(t);
 f.sqlite.exec("UPDATE store_autopilot_settings SET auto_pause_broken_offers=1 WHERE id=1");
 f.sqlite.prepare("INSERT INTO offer_reference_checks(product_id,reference_url,observation_id,checked_at,result,amount,streak) VALUES(?,?,?,?,?,?,?)")
  .run(f.product.id,f.product.link,'fixture',f.now,'gone',9900,2);
 const q=await get(f.db);
 assert.equal(q.offers.items.some(item=>item.id===f.product.id),true);
 assert.match(pipeline(q,'verified_offers').state,/^0\//);
 assert.equal(pipeline(q,'verified_offers').status,'blocked');
 assert.equal(f.sqlite.prepare("SELECT result FROM offer_reference_checks WHERE product_id=?").get(f.product.id).result,'gone');
 assert.deepEqual(f.writes,[]);
});

test('Preview independent pipeline errors return unavailable and financial/health failure is not zero/never',async t=>{
 const f=await prepared(t);
 f.fail(/FROM ai_creative_requests|FROM finance_entries|FROM ai_worker_runs|FROM marketing_campaigns/);
 const q=await get(f.db);
 for(const k of ['maya_requests','active_campaigns','results']){
  assert.equal(pipeline(q,k).state,null,k);
  assert.equal(pipeline(q,k).status,'unavailable',k);
 }
 assert.equal(pipeline(q,'creative_review').status,'idle');
 assert.equal(pipeline(q,'verified_offers').status,'blocked');
 assert.equal(q.bulletin.finance,null);
 assert.equal(q.health,null);
 assert.equal(q.executive.cash,null);
 assert.deepEqual(f.writes,[]);
});

test('Preview missing schema and failed site/monitor/traffic reads never initialize tables or convert failures to valid data',async t=>{
 const f=fixture(t);
 f.seal();
 const count=()=>f.sqlite.prepare("SELECT count(*) AS n FROM sqlite_master WHERE type='table'").get().n;
 const before=count();
 const q=await get(f.db);
 assert.equal(q.offers,null);
 assert.equal(q.reviews,null);
 assert.equal(q.health,null);
 assert.equal(q.autopilot,null);
 assert.equal(q.bulletin.finance,null);
 assert.equal(q.bulletin.pending,null);
 for(const row of q.pipeline){assert.equal(row.status,'unavailable');assert.equal(row.state,null);}
 assert.equal(count(),before);
 assert.deepEqual(f.writes,[]);
});

test('Preview site or monitor read failure never retries, and a valid empty query is not guessed',async t=>{
 const f=await prepared(t);
 for(const fails of [/FROM site_versions\b/,/FROM automation_state\b/]){
  f.seal();f.fail(fails);
  const q=await get(f.db);
  assert.equal(q.offers,null);
  assert.equal(pipeline(q,'verified_offers').status,'unavailable');
  assert.equal(exactReads(f.reads,/FROM site_versions\b/),1);
  assert.equal(exactReads(f.reads,/FROM automation_state\b/),1);
  assert.equal(exactReads(f.reads,/FROM offer_price_history h\b/),0);
  assert.deepEqual(f.writes,[]);
 }
});

test('Preview bulletin reuses exact deduplicated review list without approving anything',async t=>{
 const f=await prepared(t);
 const add=f.sqlite.prepare("INSERT INTO ai_proposals(id,created_at,author_id,kind,title,payload_json,status) VALUES(?,?,'copywriter','campaign_draft','Fixture',?,'awaiting_review')");
 add.run('first',f.now-1000,JSON.stringify({productId:f.product.id,amount:9900}));
 add.run('copy',f.now-999,JSON.stringify({amount:9900,productId:f.product.id}));
 const q=await get(f.db);
 assert.equal(q.reviews.total,1);
 assert.deepEqual(q.bulletin.pending,[{id:'first',title:'Fixture',kind:'campaign_draft'}]);
 assert.equal(exactReads(f.reads,/WITH ranked AS/),1);
 assert.equal(f.sqlite.prepare("SELECT count(*) AS n FROM ai_proposals WHERE status='awaiting_review'").get().n,2);
 assert.deepEqual(f.writes,[]);
});

test('Preview missing dedupe trigger fails closed; does not reconstruct index on GET',async t=>{
 const f=await prepared(t);
 f.sqlite.exec('DROP TRIGGER review_exact_index_update_v2');
 const q=await get(f.db);
 assert.equal(q.reviews,null);
 assert.equal(q.bulletin.pending,null);
 assert.equal(f.sqlite.prepare("SELECT count(*) AS n FROM sqlite_master WHERE name='review_exact_index_update_v2'").get().n,0);
 assert.deepEqual(f.writes,[]);
});

test('Preview shows null demand, not zero, if traffic read fails but offers remain available',async t=>{
 const f=await prepared(t);
 f.fail(/FROM traffic\b/);
 const q=await get(f.db);
 assert.ok(q.offers.items.length>0);
 assert.ok(q.offers.items.every(x=>x.clicks===null));
 assert.equal(q.bulletin.clicks,null);
 assert.equal(pipeline(q,'verified_offers').status,'blocked');
 assert.deepEqual(f.writes,[]);
});

test('Preview rejects malformed current official snapshot instead of reporting a successful empty collection',async t=>{
 const f=await prepared(t);
 f.sqlite.exec("UPDATE automation_state SET offers='not-json' WHERE id=1");
 const q=await get(f.db);
 assert.equal(q.offers,null);
 assert.equal(pipeline(q,'verified_offers').status,'unavailable');
 assert.deepEqual(f.writes,[]);
});

test('default queue/caller keeps legacy behavior and legacy write-on-read outside exact Preview',async t=>{
 const f=fixture(t);
 const q=await dailyQueue(f.db,Date.now());
 assert.ok(Array.isArray(q.pipeline));
 assert.equal(q.pipeline.length,5);
 assert.ok(f.writes.length>0);
 // Exact origin is required: another host retains the pre-existing path.
 const legacy=await get(f.db,'https://meccartplace.pages.dev');
 assert.ok(legacy.autopilot);
 assert.equal(pipeline(legacy,'results').state,'Atribuição indisponível');
 assert.equal(pipeline(legacy,'results').status,'idle');
 assert.equal(pipeline(legacy,'maya_requests').status,'idle');
});

test('read-only capability rejects mutation SQL and exposes no run/batch methods',t=>{
 const f=fixture(t);f.seal();const readonly=selectOnlyDb(f.db);
 for(const sql of ['SELECT * FROM traffic; DELETE FROM traffic','CREATE TABLE x(a)','WITH x AS (SELECT 1) UPDATE traffic SET total=0','PRAGMA user_version=1'])assert.throws(()=>readonly.prepare(sql));
 assert.equal(readonly.prepare('SELECT 1').run,undefined);
 assert.equal(readonly.batch,undefined);
 assert.deepEqual(f.writes,[]);
});

test('An empty site_versions table is unknown, never the sample catalog',async t=>{
 const f=await prepared(t);f.sqlite.exec('DELETE FROM site_versions');const q=await get(f.db);
 assert.equal(q.offers,null);assert.equal(pipeline(q,'verified_offers').status,'unavailable');assert.equal(pipeline(q,'verified_offers').state,null);assert.deepEqual(f.writes,[]);
});

test('Invalid saved automation rules do not turn into editable defaults',async t=>{
 const f=await prepared(t);f.sqlite.prepare('UPDATE store_autopilot_settings SET rules_json=? WHERE id=1').run('{"voice":999}');
 const q=await get(f.db);assert.equal(q.autopilot,null);assert.deepEqual(f.writes,[]);
});
