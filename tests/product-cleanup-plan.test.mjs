import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {timingSafeEqual} from 'node:crypto';
import {initialSite} from '../lib/defaults.js';
import {onRequest as middleware} from '../functions/admin/_middleware.js';
import {onRequest as endpoint} from '../functions/admin/product-cleanup-plan.js';
import {PREVIEW_ORIGIN as origin} from '../lib/human-publication-policy.js';
const id=initialSite.products[0].id,other=initialSite.products[1].id;
async function fixture(t){
 if(!crypto.subtle.timingSafeEqual){
  Object.defineProperty(crypto.subtle,'timingSafeEqual',{configurable:true,value:(a,b)=>timingSafeEqual(Buffer.from(a),Buffer.from(b))});
  t.after(()=>delete crypto.subtle.timingSafeEqual);
 }
 const sql=new DatabaseSync(':memory:');t.after(()=>sql.close());
 const hidden={...initialSite,products:initialSite.products.map((p,i)=>({...p,visible:i!==0}))};
 sql.exec('CREATE TABLE site_versions(revision INTEGER PRIMARY KEY,content TEXT NOT NULL); CREATE TABLE offer_price_history(product_id TEXT,observation_id TEXT); CREATE TABLE offer_price_sources(observation_id TEXT); CREATE TABLE store_trust_audits(product_id TEXT); CREATE TABLE site_release_outbox(product_id TEXT,state TEXT); CREATE TABLE human_link_receipts(product_id TEXT)');
 sql.prepare('INSERT INTO site_versions VALUES(1,?)').run(JSON.stringify(hidden));
 sql.prepare('INSERT INTO offer_price_history VALUES(?,?),(?,?),(?,?)').run(id,'one',id,'two',other,'three');
 sql.exec("INSERT INTO offer_price_sources VALUES('one'),('two'),('three'),('orphan')");
 sql.prepare('INSERT INTO site_release_outbox VALUES(?,?),(?,?)').run(id,'pending',other,'running');
 sql.prepare('INSERT INTO human_link_receipts VALUES(?),(?)').run(id,other);
 const queries=[];let race=false;
 class Statement{
  constructor(q,args=[]){this.q=q;this.args=args}
  bind(...args){return new Statement(this.q,args)}
  async first(){assert.match(this.q,/^SELECT/);queries.push(this.q);if(race&&this.q.includes('offer_price_history')){race=false;sql.prepare('INSERT INTO site_versions VALUES(2,?)').run(JSON.stringify(hidden))}return sql.prepare(this.q).get(...this.args)??null}
  async all(){assert.match(this.q,/^SELECT/);queries.push(this.q);return {results:sql.prepare(this.q).all(...this.args)}}
 }
 const db={prepare:q=>new Statement(q)},env={TRAFFIC_DB:db,ADMIN_PASSWORD:'cleanup-test-only-password-'.repeat(2)};
 const login=await middleware({request:new Request(origin+'/admin/login',{method:'POST',headers:{Origin:origin},body:new URLSearchParams({password:env.ADMIN_PASSWORD})}),env,data:{},next(){throw Error('Unexpected')}});
 assert.equal(login.status,303);const cookie={Cookie:login.headers.get('set-cookie').split(';')[0]};
 const call=(options={})=>{const request=new Request((options.origin||origin)+'/admin/product-cleanup-plan'+(options.query??'?id='+id),{method:options.method||'GET',headers:{Accept:'application/json',...(options.headers||cookie)}}),data={};return middleware({request,env,data,next:()=>endpoint({request,env,data})})};
 const snapshot=()=>sql.prepare("SELECT name,sql FROM sqlite_master ORDER BY name").all().map(r=>[r.name,r.sql,sql.prepare('SELECT * FROM '+r.name).all()]);
 return {sql,env,call,cookie,queries,snapshot,race(){race=true}};
}
test('real middleware signed GET selects exact hidden ID, joins observations and never mutates',async t=>{
 const f=await fixture(t),before=f.snapshot(),r=await f.call();assert.equal(r.status,200);
 assert.match(r.headers.get('cache-control'),/no-store/);const plan=await r.json();
 assert.equal(plan.product.id,id);assert.equal(plan.siteRevision,1);assert.match(plan.releaseFingerprint,/^[a-f0-9]{64}$/);
 assert.equal(plan.canCleanup,false);assert.equal(plan.canPrepareRemoval,true);assert.equal(plan.coverage,'partial');
 const g=name=>plan.groups.find(g=>g.label===name);
 assert.equal(g('Histórico de cotações').count,2);assert.equal(g('Fontes ligadas às cotações').count,2);
 assert.equal(g('Confiança da loja').count,0);assert.equal(g('Tentativas de coleta').count,null);
 assert.equal(g('Recibos humanos de vínculos').kind,'preserve');assert.equal(g('Recibos humanos de vínculos').count,1);
 assert.ok(plan.blockers.some(x=>x.includes('1 tarefas')));assert.ok(f.queries.length<=23);
 assert.ok(!JSON.stringify(plan).includes('orphan'));assert.deepEqual(f.snapshot(),before);
});
test('reject missing session, Basic, forged actor, foreign origin, crosssite, non-GET, visible and absent IDs',async t=>{
 const f=await fixture(t);
 assert.equal((await f.call({headers:{}})).status,401);
 assert.equal((await f.call({headers:{Authorization:'Basic '+btoa('admin:'+f.env.ADMIN_PASSWORD)}})).status,403);
 assert.equal((await f.call({origin:'https://meccartplace.pages.dev'})).status,404);
 assert.equal((await f.call({origin:'https://abc.meccartplace.pages.dev'})).status,404);
 assert.equal((await f.call({headers:{...f.cookie,Origin:'https://other.example'}})).status,403);
 assert.equal((await f.call({headers:{...f.cookie,'Sec-Fetch-Site':'cross-site'}})).status,403);
 assert.equal((await f.call({method:'POST'})).status,405);
 assert.equal((await f.call({query:'?id='+other})).status,409);
 assert.equal((await f.call({query:'?id=p-'+'a'.repeat(20)})).status,404);
 assert.equal((await f.call({query:'?id=invalid'})).status,400);
 assert.equal((await f.call({query:'?id='+id+'&id='+other})).status,400);
 const request=new Request(origin+'/admin/product-cleanup-plan?id='+id,{headers:f.cookie});
 assert.equal((await endpoint({request,env:f.env,data:{humanDecisionActor:'admin-session:'+'a'.repeat(64),humanDecisionGrant:{}}})).status,403);
 assert.equal(f.queries.length,2,'only authenticated catalog reads for visible/absent IDs');
});
test('catalog changes mid-read or stops existing: refuse stale/default snapshots',async t=>{
 const f=await fixture(t);f.race();assert.equal((await f.call()).status,409);
 f.sql.exec('DELETE FROM site_versions');assert.equal((await f.call()).status,503);
});