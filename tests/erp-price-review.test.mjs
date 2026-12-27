import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {timingSafeEqual} from 'node:crypto';
import {initialSite} from '../lib/defaults.js';
import {readSite} from '../lib/site.js';
import {ensureErp,priceStatements} from '../lib/erp.js';
import {ensurePriceReview,priceReviewRows,decidePriceSelection} from '../lib/erp-price-review.js';
import {onRequestPost as post,onRequestGet as get} from '../functions/admin/erp-data.js';
import {onRequest as auth} from '../functions/admin/_middleware.js';

const origin='https://meccartplace.pages.dev';
const actor='admin-session:'+'a'.repeat(64);
function db(){
 const sql=new DatabaseSync(':memory:');sql.exec(readFileSync('infra/001-foundation.sql','utf8'));
 let before=null,fail=false;
 class St{constructor(q,args=[]){this.q=q;this.args=args}bind(...args){return new St(this.q,args)}async first(){return sql.prepare(this.q).get(...this.args)??null}async all(){return {results:sql.prepare(this.q).all(...this.args)}}async run(){return {meta:{changes:Number(sql.prepare(this.q).run(...this.args).changes)}}}}
 return {prepare:q=>new St(q),get sql(){return sql},race(fn){before=fn},fail(){fail=true},
 async batch(stmts){if(before&&stmts.some(s=>s.q.includes('INSERT INTO erp_price_review_audit'))){const f=before;before=null;f(sql);}
 sql.exec('BEGIN');try{const out=stmts.map(s=>{if(fail&&s.q.includes('UPDATE offer_price_sources SET reference_url=(SELECT affiliate_link FROM erp_price_review_audit')){fail=false;throw Error('simulation')}
 return /^\s*SELECT\b/i.test(s.q)?{results:sql.prepare(s.q).all(...s.args)}:{meta:{changes:Number(sql.prepare(s.q).run(...s.args).changes)}}});sql.exec('COMMIT');return out}catch(e){sql.exec('ROLLBACK');throw e}},close(){sql.close()}};
}
const request=(body,base=origin,headers={})=>new Request(base+'/admin/erp-data',{method:'POST',headers:{Origin:base,'Content-Type':'application/json',...headers},body:JSON.stringify(body)});
const env=d=>({TRAFFIC_DB:d,ADMIN_PASSWORD:'test-only-password-'.repeat(3)});
const send=(d,body,data={erpApprovalActor:actor})=>post({env:env(d),request:request(body),data});
const selected=row=>({id:row.id,fingerprint:row.priceReview.fingerprint});
const count=(d,q)=>d.sql.prepare(q).get().n;
async function fixture(n=35){
 const d=db();await ensureErp(d);d.sql.exec(readFileSync('infra/production-erp-price-review.sql','utf8'));await ensurePriceReview(d);
 const now=Date.now();
 const products=Array.from({length:n},(_,i)=>({...initialSite.products[0],id:'p-'+i.toString(16).padStart(20,'0'),name:'Teste '+i,link:'https://meli.la/Fake'+i,visible:true}));
 d.sql.prepare('INSERT INTO site_versions(revision,content) VALUES(1,?)').run(JSON.stringify({fields:initialSite.fields,products}));
 for(let i=0;i<n;i++){
  const p=products[i];await d.batch(priceStatements(d,p,10000+i,'mercadolivre','win-collector',now-60000+i,{storeName:'Teste'},true));
  d.sql.prepare('UPDATE decision_logs SET created_at=? WHERE reference_id=?').run(new Date(now-3600000+i*1000).toISOString(),p.id);
 }
 return {d,products,now,rows:()=>priceReviewRows(d,{revision:1,fields:initialSite.fields,products},Date.now())};
}
test('35 pendências, 30 visíveis: só dois IDs selecionados; lote antigo, repetição e item invisível bloqueados',async()=>{
 const {d,rows}=await fixture();try{
 const list=await rows();assert.equal(list.length,30);assert.ok(list.every(x=>x.priceReview.eligible));
 assert.equal((await send(d,{action:'approve_all_pricing'})).status,409);
 const hidden=d.sql.prepare('SELECT id FROM decision_logs ORDER BY created_at ASC LIMIT 1').get();
 const invalid=await send(d,{action:'approve_selected_pricing',confirmed:true,rows:[selected(list[0]),{id:hidden.id,fingerprint:list[0].priceReview.fingerprint}]});assert.equal(invalid.status,409);
 const body={action:'approve_selected_pricing',confirmed:true,rows:list.slice(0,2).map(selected)};
 assert.equal((await send(d,body)).status,200);
 assert.equal(count(d,"SELECT count(*) n FROM decision_logs WHERE outcome_status='approved'"),2);
 assert.equal(count(d,"SELECT count(*) n FROM offer_price_sources WHERE reference_url<>''"),2);
 assert.equal(count(d,'SELECT count(*) n FROM erp_price_review_audit'),2);
 assert.equal(d.sql.prepare('SELECT actor FROM erp_price_review_audit LIMIT 1').get().actor,actor);
 assert.equal((await send(d,body)).status,409);assert.equal(count(d,'SELECT count(*) n FROM erp_price_review_audit'),2);
 }finally{d.close()}
});
test('indivíduo sem sessão, sem fingerprint, sem confirmação e com hash adulterado é bloqueado',async()=>{
 const {d,rows}=await fixture(1);try{
 const x=(await rows())[0],body={action:'evaluate_decision',id:x.id,fingerprint:x.priceReview.fingerprint,outcome_status:'approved',confirmed:true};
 assert.equal((await send(d,body,{})).status,403);
 for(const y of [{...body,fingerprint:undefined},{...body,confirmed:false}])assert.equal((await send(d,y)).status,400);
 assert.equal((await send(d,{...body,fingerprint:'f'.repeat(64)})).status,409);
 assert.equal(count(d,'SELECT count(*) n FROM erp_price_review_audit'),0);
 assert.equal((await send(d,body)).status,200);
 }finally{d.close()}
});
test('vencimento 24h/1h, fonte errada, anúncio alterado, produto oculto e cotação posterior são rejeitados',async()=>{
 const {d,products,rows,now}=await fixture(6);try{
 const [a,b,c,e,f,g]=await rows();
 d.sql.prepare('UPDATE offer_price_history SET checked_at=? WHERE observation_id=?').run(now-86400000,a.id);
 d.sql.prepare("UPDATE offer_price_sources SET source='official' WHERE observation_id=?").run(b.id);
 d.sql.prepare("UPDATE decision_logs SET decision_json=json_set(decision_json,'$.source','official') WHERE id=?").run(b.id);
 d.sql.prepare('UPDATE offer_price_history SET checked_at=? WHERE observation_id=?').run(now-3600000,b.id);
 d.sql.prepare("UPDATE offer_price_sources SET source='manual' WHERE observation_id=?").run(c.id);
 const site=await readSite(d);const byId=new Map(site.products.map(p=>[p.id,p]));byId.get(e.reference_id).link='https://meli.la/Changed';byId.get(f.reference_id).visible=false;
 d.sql.prepare('INSERT INTO site_versions(revision,content) VALUES(2,?)').run(JSON.stringify({fields:site.fields,products:[...byId.values()]}));
 await d.batch(priceStatements(d,byId.get(g.reference_id),100,'mercadolivre','erp-orchestrator',now,undefined,true));
 const updated=await priceReviewRows(d,await readSite(d));for(const x of [a,b,c,e,f,g]){
 const fresh=updated.find(y=>y.id===x.id);assert.equal(fresh.priceReview.eligible,false,x.id);assert.equal((await send(d,{action:'approve_selected_pricing',rows:[selected(fresh)],confirmed:true})).status,409);
 }
 assert.equal(count(d,'SELECT count(*) n FROM erp_price_review_audit'),0);
 }finally{d.close()}
});
test('conflito entre leitura e gravação, duas tentativas concorrentes e falha no meio não deixam lote parcial',async()=>{
 const {d,rows}=await fixture(3);try{
 const list=await rows(),body={action:'approve_selected_pricing',confirmed:true,rows:list.slice(0,2).map(selected)};
 d.race(sql=>sql.prepare('UPDATE decision_logs SET feedback_notes=? WHERE id=?').run('changed',list[1].id));
 assert.equal((await send(d,body)).status,409);assert.equal(count(d,'SELECT count(*) n FROM erp_price_review_audit'),0);
 const current=(await rows()).slice(0,2).map(selected);d.fail();
 assert.equal((await send(d,{...body,rows:current})).status,503);
 assert.equal(count(d,'SELECT count(*) n FROM erp_price_review_audit'),0);
 assert.equal(count(d,"SELECT count(*) n FROM decision_logs WHERE outcome_status='approved'"),0);
 const res=await Promise.all([send(d,{...body,rows:current}),send(d,{...body,rows:current})]);assert.deepEqual(res.map(x=>x.status).sort(),[200,409]);
 assert.equal(count(d,'SELECT count(*) n FROM erp_price_review_audit'),2);
 }finally{d.close()}
});
test('Worker antigo e coletor não herdam aprovação; D1 bloqueia decisão direta e promoção de referência',async()=>{
 const {d,products,rows,now}=await fixture(1);try{
 const old=(await rows())[0];assert.equal((await send(d,{action:'approve_selected_pricing',confirmed:true,rows:[selected(old)]})).status,200);
 // Call the legacy branch exactly as the previously deployed Worker does.
 await d.batch(priceStatements(d,products[0],old.obs_amount,'mercadolivre','erp-orchestrator',now+1));
 const newer=d.sql.prepare("SELECT d.id,s.reference_url,d.outcome_status FROM decision_logs d JOIN offer_price_sources s ON d.id=s.observation_id WHERE d.id<>?").get(old.id);
 assert.equal(newer.outcome_status,'pending');assert.equal(newer.reference_url,'');
 assert.throws(()=>d.sql.prepare("UPDATE decision_logs SET outcome_status='approved' WHERE id=?").run(newer.id),/ERP_HUMAN_APPROVAL_REQUIRED/);
 assert.throws(()=>d.sql.prepare("UPDATE offer_price_sources SET reference_url=? WHERE observation_id=?").run(products[0].link,newer.id),/ERP_EXACT_OBSERVATION_REQUIRED/);
 assert.equal(count(d,'SELECT count(*) n FROM erp_price_review_audit'),1);
 assert.throws(()=>d.sql.prepare("UPDATE decision_logs SET outcome_status='pending' WHERE id=?").run(old.id),/ERP_REVIEW_ALREADY_DECIDED/);
 assert.throws(()=>d.sql.prepare("INSERT INTO decision_logs(id,agent_name,department,outcome_status) VALUES('forged','priceintel','pricing','approved')").run(),/ERP_HUMAN_APPROVAL_REQUIRED/);
 }finally{d.close()}
});
test('middleware só fornece ator à sessão validada; Basic e chave de coleta não aprovam',async t=>{
 if(!crypto.subtle.timingSafeEqual){Object.defineProperty(crypto.subtle,'timingSafeEqual',{configurable:true,value:(a,b)=>timingSafeEqual(Buffer.from(a),Buffer.from(b))});t.after(()=>{delete crypto.subtle.timingSafeEqual});}
 const {d,rows}=await fixture(1);try{
 const body={action:'approve_selected_pricing',confirmed:true,rows:[selected((await rows())[0])]};
 const e=env(d);
 const call=async(headers)=>{const data={},r=request(body,origin,headers);return auth({request:r,env:e,data,next:()=>post({request:r,env:e,data})})};
 assert.equal((await call({'x-sync-key':'fake'})).status,401);
 assert.equal((await call({Authorization:'Basic '+btoa('admin:'+e.ADMIN_PASSWORD)})).status,403);
 const login=await auth({request:new Request(origin+'/admin/login',{method:'POST',headers:{Origin:origin},body:new URLSearchParams({password:e.ADMIN_PASSWORD})}),env:e,data:{},next(){throw Error('login')}});
 assert.equal(login.status,303);const cookie=login.headers.get('Set-Cookie').split(';')[0];
 assert.equal((await call({Cookie:cookie})).status,200);
 assert.match(d.sql.prepare('SELECT actor FROM erp_price_review_audit').get().actor,/^admin-session:[a-f0-9]{64}$/);
 }finally{d.close()}
});
test('recusa de cotação vencida permanece possível e não libera referência',async()=>{
 const {d,rows,now}=await fixture(1);try{const first=(await rows())[0];d.sql.prepare('UPDATE offer_price_history SET checked_at=? WHERE observation_id=?').run(now-86400000,first.id);
 const x=(await rows())[0];assert.equal(x.priceReview.eligible,false);
 const res=await send(d,{action:'evaluate_decision',id:x.id,fingerprint:x.priceReview.fingerprint,confirmed:true,outcome_status:'rejected'});assert.equal(res.status,200);
 assert.equal(count(d,"SELECT count(*) n FROM offer_price_sources WHERE reference_url<>''"),0);
 }finally{d.close()}
});
test('API de leitura devolve fingerprint e não altera a decisão; produção recusa ação global mesmo sem migração',async()=>{
 const {d}=await fixture(1);try{
 const r=await get({env:env(d),request:new Request(origin+'/admin/erp-data')});const data=await r.json();assert.match(data.decisions[0].priceReview.fingerprint,/^[a-f0-9]{64}$/);assert.equal(count(d,"SELECT count(*) n FROM decision_logs WHERE outcome_status='pending'"),1);
 }finally{d.close()}
 const prod=db();try{await ensureErp(prod);await prod.batch(priceStatements(prod,initialSite.products[0],100,'mercadolivre','win-collector',Date.now()));
 const r=await post({env:env(prod),request:request({action:'approve_all_pricing'},'https://meccartplace.pages.dev'),data:{}});assert.equal(r.status,409);
 assert.equal(count(prod,"SELECT count(*) n FROM sqlite_master WHERE name='erp_price_review_audit'"),0);
 }finally{prod.close()}
});

test('Vitrine: nova coleta pendente não substitui preço nem renova a hora da referência aprovada',async()=>{
 const {readRadarMap}=await import('../lib/radar.js');
 const {d,products,rows}=await fixture(1);
 try{
  const p=products[0],row=(await rows())[0];
  assert.equal((await readRadarMap(d,products,Date.now()))[p.id],undefined);
  assert.equal((await send(d,{action:'approve_selected_pricing',confirmed:true,rows:[selected(row)]})).status,200);
  await d.batch(priceStatements(d,p,row.obs_amount+500,'mercadolivre','win-collector',Date.now(),undefined,true));
  const radar=(await readRadarMap(d,products,Date.now()))[p.id];
  assert.equal(radar.amount,row.obs_amount);
  assert.equal(radar.checked,row.obs_time);
  assert.equal(count(d,"SELECT count(*) n FROM decision_logs WHERE outcome_status='pending'"),1);
 }finally{d.close()}
});

test('Migração ausente ou parcial: sem aprovação global e sem gravar decisão',async()=>{
 const {d,rows}=await fixture(1);
 try{
  const item=selected((await rows())[0]);
  d.sql.exec('DROP TRIGGER erp_price_requires_receipt_v1');
  assert.equal((await get({env:env(d)})).status,503);
  assert.equal((await send(d,{action:'approve_selected_pricing',confirmed:true,rows:[item]})).status,503);
  assert.equal(count(d,"SELECT count(*) n FROM decision_logs WHERE outcome_status='pending'"),1);
  assert.equal(count(d,"SELECT count(*) n FROM erp_price_review_audit"),0);
 }finally{d.close()}
});
