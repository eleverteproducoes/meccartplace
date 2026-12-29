import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {timingSafeEqual} from 'node:crypto';
import {initialSite} from '../lib/defaults.js';
import {ensureErp,priceStatements} from '../lib/erp.js';
import {onRequest as middleware} from '../functions/admin/_middleware.js';
import {onRequestGet,onRequestPost} from '../functions/admin/erp-data.js';
import {ERP_REVIEW_PREVIEW as base} from '../lib/erp-price-review.js';
import {onRequest as decisionCenter} from '../functions/admin/decision-center-data.js';
import {buildApprovalOverview} from '../assets/approval-overview-model.js';

async function fixture(t){
 if(!crypto.subtle.timingSafeEqual){
  Object.defineProperty(crypto.subtle,'timingSafeEqual',{configurable:true,value:(a,b)=>timingSafeEqual(Buffer.from(a),Buffer.from(b))});
  t.after(()=>delete crypto.subtle.timingSafeEqual);
 }
 const sql=new DatabaseSync(':memory:');t.after(()=>sql.close());
 sql.exec(readFileSync('infra/001-foundation.sql','utf8'));
 let beforeUpdate=null;
 class St{
  constructor(q,args=[]){this.q=q;this.args=args}
  bind(...args){return new St(this.q,args)}
  async first(){return sql.prepare(this.q).get(...this.args)??null}
  async all(){return {results:sql.prepare(this.q).all(...this.args)}}
  async run(){
   if(beforeUpdate&&this.q.includes("UPDATE decision_logs SET outcome_status=?,feedback_notes=?,evaluated_at=? WHERE department='sales_meta'")){
    const change=beforeUpdate;beforeUpdate=null;change(sql);
   }
   return {meta:{changes:Number(sql.prepare(this.q).run(...this.args).changes)}};
  }
 }
 const db={prepare:q=>new St(q),async batch(stmts){sql.exec('BEGIN');try{const out=[];for(const s of stmts)out.push(/^\s*SELECT\b/i.test(s.q)?await s.all():await s.run());sql.exec('COMMIT');return out}catch(e){sql.exec('ROLLBACK');throw e}}};
 await ensureErp(db);
 sql.exec(readFileSync('infra/production-erp-price-review.sql','utf8'));
 sql.exec(readFileSync('infra/003-price-collection-preview.sql','utf8'));
 sql.exec(readFileSync('infra/004-browser-manual-preview.sql','utf8'));
 sql.exec(readFileSync('infra/011-administrative-receipts-preview.sql','utf8'));sql.exec(readFileSync('infra/015-transaction-invariants-preview.sql','utf8'));
 sql.prepare('INSERT INTO site_versions(revision,content) VALUES(1,?)').run(JSON.stringify(initialSite));
 for(const [id,topic] of [['sale-a','Mensagem A'],['sale-b','Mensagem B']])sql.prepare("INSERT INTO decision_logs(id,agent_name,department,task_id,reference_id,input_summary,decision_json,confidence_score,outcome_status) VALUES(?,'test','sales_meta',?,'social','Mensagem',?,0.5,'pending')").run(id,'task-'+id,JSON.stringify({topic}));
 const env={TRAFFIC_DB:db,ADMIN_PASSWORD:'c1-fixture-password-only-'.repeat(3)};
 const login=async()=>{
  const res=await middleware({request:new Request(base+'/admin/login',{method:'POST',headers:{Origin:base},body:new URLSearchParams({password:env.ADMIN_PASSWORD})}),env,data:{},next(){throw Error('Unexpected')}});
  assert.equal(res.status,303);return {Cookie:res.headers.get('set-cookie').split(';')[0]};
 };
 const call=async(body,headers={},data={})=>{
  const request=new Request(base+'/admin/erp-data',{method:'POST',headers:{Origin:base,'Content-Type':'application/json',...headers},body:JSON.stringify(body)});
  return middleware({request,env,data,next:()=>onRequestPost({request,env,data})});
 };
 const read=async(id,headers)=>{
  const request=new Request(base+'/admin/erp-data?decisao='+id,{headers:{Accept:'application/json',...headers}});
  const data={},res=await middleware({request,env,data,next:()=>onRequestGet({request,env,data})});assert.equal(res.status,200);
  return (await res.json()).decisions.find(row=>row.id===id);
 };
 const state=id=>sql.prepare('SELECT * FROM decision_logs WHERE id=?').get(id);
 return {sql,db,env,login,call,read,state,race:fn=>beforeUpdate=fn};
}
const command=(id,fingerprint,choice='approved')=>({action:'evaluate_decision',id,fingerprint,confirmed:true,outcome_status:choice});

test('C1 ERP sales_meta: only an interactive signed session and exact confirmed current fingerprint may decide',async t=>{
 const f=await fixture(t),cookie=await f.login();
 const a=await f.read('sale-a',cookie),b=await f.read('sale-b',cookie);
 assert.match(a.salesReview.fingerprint,/^[a-f0-9]{64}$/);assert.notEqual(a.salesReview.fingerprint,b.salesReview.fingerprint);assert.equal(a.outcome_status,'pending');
 const body=command(a.id,a.salesReview.fingerprint);
 const readRequest=new Request(base+'/admin/decision-center-data',{headers:{Accept:'application/json',...cookie}}),data={};
 const queueRes=await middleware({request:readRequest,env:f.env,data,next:()=>decisionCenter({request:readRequest,env:f.env})});
 assert.equal(queueRes.status,200);const queue=await queueRes.json();
 assert.equal(queue.erp.decisions.find(x=>x.id===a.id).salesReview.fingerprint,a.salesReview.fingerprint);
 const task=buildApprovalOverview(queue,queue.now,{preview:true}).rows.find(x=>x.key==='erp:'+a.id);
 assert.ok(task.href.includes('versao='+a.salesReview.fingerprint));assert.equal(task.priority,'today');
 assert.equal(task.identity.version,null,'não associa revisão da vitrine à decisão de texto');
 // Basic is still acceptable for permitted reads, but cannot mint a human grant.
 const basic={Authorization:'Basic '+btoa('admin:'+f.env.ADMIN_PASSWORD)};
 assert.equal((await f.call(body)).status,401);
 const forgedRequest=new Request(base+'/admin/erp-data',{method:'POST',headers:{Origin:base,'Content-Type':'application/json',...cookie},body:JSON.stringify(body)});
 assert.equal((await onRequestPost({request:forgedRequest,env:f.env,data:{humanDecisionActor:'admin-session:'+'a'.repeat(64),humanDecisionGrant:{}}})).status,403);
 assert.equal((await f.call({...body,humanDecisionActor:'admin-session:'+'a'.repeat(64)},basic,{humanDecisionActor:'admin-session:'+'a'.repeat(64),humanDecisionGrant:{}})).status,403);
 assert.equal((await f.call(body,{'x-sync-key':'fake'})).status,401);
 assert.equal((await f.call(body,{...cookie,Origin:'https://wrong.example'})).status,403);
 assert.equal((await f.call({...body,confirmed:false},cookie)).status,400);
 assert.equal((await f.call({...body,fingerprint:undefined},cookie)).status,409);
 assert.equal((await f.call(command(b.id,a.salesReview.fingerprint),cookie)).status,409);
 assert.equal(f.state('sale-a').outcome_status,'pending');assert.equal(f.state('sale-b').outcome_status,'pending');
 assert.equal((await f.call(body,cookie)).status,200);
 assert.equal(f.state('sale-a').outcome_status,'approved');assert.ok(f.state('sale-a').evaluated_at);
 assert.equal((await f.call(body,cookie)).status,409);
 assert.equal(f.state('sale-b').outcome_status,'pending');
 assert.equal((await f.call(command('not-found',a.salesReview.fingerprint),cookie)).status,409);
 assert.equal((await f.call(command(b.id,b.salesReview.fingerprint,'rejected'),cookie)).status,200);
 assert.equal(f.state('sale-b').outcome_status,'rejected');
 assert.equal((await f.call({action:'approve_all_pricing'},cookie)).status,409);
 assert.equal(f.sql.prepare('SELECT count(*) n FROM erp_price_review_audit').get().n,0);
 assert.equal(f.sql.prepare('SELECT count(*) n FROM site_versions').get().n,1);
});

test('C1 ERP sales_meta: stale changes and race rejected, concurrently approved or rejected once; independent of price/catalog',async t=>{
 const f=await fixture(t),cookie=await f.login(),a=await f.read('sale-a',cookie);
 f.sql.prepare("UPDATE decision_logs SET task_id='replacement-task' WHERE id=?").run(a.id);
 assert.equal((await f.call(command(a.id,a.salesReview.fingerprint),cookie)).status,409);
 let current=await f.read(a.id,cookie);
 f.race(sql=>sql.prepare("UPDATE decision_logs SET decision_json='{\"topic\":\"Changed during approval\"}' WHERE id=?").run(a.id));
 assert.equal((await f.call(command(a.id,current.salesReview.fingerprint),cookie)).status,409);
 assert.equal(f.state(a.id).outcome_status,'pending');
 current=await f.read(a.id,cookie);
 // No price or site revision is part of this text-decision fingerprint.
 const product=initialSite.products.find(p=>p.visible&&p.link.startsWith('https://meli.la/'));
 if(product)await f.db.batch(priceStatements(f.db,product,11990,'mercadolivre','win-collector',Date.now(),undefined,true));
 f.sql.prepare('INSERT INTO site_versions(revision,content) VALUES(2,?)').run(JSON.stringify(initialSite));
 assert.equal((await f.read(a.id,cookie)).salesReview.fingerprint,current.salesReview.fingerprint);
 const result=await Promise.all([f.call(command(a.id,current.salesReview.fingerprint),cookie),f.call(command(a.id,current.salesReview.fingerprint,'rejected'),cookie)]);
 assert.deepEqual(result.map(r=>r.status).sort(),[200,409]);
 assert.ok(['approved','rejected'].includes(f.state(a.id).outcome_status));
 assert.equal(f.state('sale-b').outcome_status,'pending');
 assert.equal(f.sql.prepare("SELECT count(*) n FROM decision_logs WHERE department='pricing' AND outcome_status='approved'").get().n,0);
 assert.equal(f.sql.prepare('SELECT count(*) n FROM erp_price_review_audit').get().n,0);
 assert.equal(f.sql.prepare('SELECT count(*) n FROM site_versions').get().n,2);
});

test('C1 ERP production compatibility: no new fingerprint on legacy read and legacy decision route unchanged',async t=>{
 const f=await fixture(t),origin='https://meccartplace.pages.dev';
 const get=await onRequestGet({env:f.env,request:new Request(origin+'/admin/erp-data?decisao=sale-a')});
 assert.equal(get.status,200);assert.equal(Object.hasOwn((await get.json()).decisions.find(x=>x.id==='sale-a'),'salesReview'),false);
 const request=new Request(origin+'/admin/erp-data',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify({action:'evaluate_decision',id:'sale-a',outcome_status:'approved'})});
 const res=await onRequestPost({request,env:f.env,data:{}});
 assert.equal(res.status,200);assert.equal(f.state('sale-a').outcome_status,'approved');
});
