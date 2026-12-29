import test from 'node:test';
import assert from 'node:assert/strict';
import {timingSafeEqual} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {initialSite} from '../lib/defaults.js';
import {readSite} from '../lib/site.js';
import {ensureErp} from '../lib/erp.js';
import {ensurePriceReview,priceReviewRows,decidePriceSelection,ERP_REVIEW_PREVIEW} from '../lib/erp-price-review.js';
import {comparePricesBySource} from '../lib/offer-history.js';
import {readCollectionHealth} from '../lib/collection-health.js';
import {browserManualList,saveBrowserManual,manualAmount} from '../lib/browser-manual.js';
import {onRequestGet as get,onRequestPost as post} from '../functions/admin/browser-manual.js';
import {evidenceFixture} from './c1-evidence-fixture.mjs';
import {onRequest as auth} from '../functions/admin/_middleware.js';
const origin='https://meccartplace.pages.dev';
const actor='admin-session:'+'a'.repeat(64),pw='test-password-only-'.repeat(3);
const link='https://meli.la/TestFixture',listing='https://produto.mercadolivre.com.br/MLB-123456789';
const product={...initialSite.products[0],id:'redmi-buds-6-play',name:'Redmi Buds 6 Play preto',visible:true,link};
const other={...product,id:'apple-usb-c-20w',name:'Apple USB-C 20W',link:'https://meli.la/OtherFixture'};
const migration=readFileSync('infra/004-browser-manual-production.sql','utf8');
async function fixture(t,install=true){
 const sql=new DatabaseSync(':memory:');t.after(()=>sql.close());sql.exec(readFileSync('infra/001-foundation.sql','utf8'));
 sql.exec(readFileSync('infra/003-price-collection-preview.sql','utf8'));
 class St{constructor(q,args=[]){this.q=q;this.args=args}bind(...a){return new St(this.q,a)}async first(){return sql.prepare(this.q).get(...this.args)||null}async all(){return {results:sql.prepare(this.q).all(...this.args)}}async run(){return {meta:{changes:Number(sql.prepare(this.q).run(...this.args).changes)}}}}
 const d={prepare:q=>new St(q),async batch(stmts){sql.exec('BEGIN');try{const out=[];for(const st of stmts)out.push(/^\s*SELECT\b/i.test(st.q)?await st.all():await st.run());sql.exec('COMMIT');return out}catch(e){sql.exec('ROLLBACK');throw e}}};
 await ensureErp(d);sql.exec(readFileSync('infra/production-erp-price-review.sql','utf8'));await ensurePriceReview(d);
 sql.prepare('INSERT INTO site_versions VALUES(1,?)').run(JSON.stringify({fields:initialSite.fields,products:[product,other]}));
 if(install){sql.exec(migration);sql.exec(migration);sql.prepare('INSERT INTO affiliate_release_links VALUES(?,?,?,?,?,?,?)').run('catalog',product.id,product.id,JSON.stringify([product.name,product.category,product.description,product.link]),link,listing,Date.now()-60000);}
 const env={TRAFFIC_DB:d,ADMIN_PASSWORD:pw};
 return {d,sql,env,count:t=>sql.prepare('SELECT count(*) AS n FROM '+t).get().n};
}
const payload=(changes={})=>({requestId:crypto.randomUUID(),revision:1,productId:product.id,link,listingUrl:listing,condition:'regular',availability:'available',price:'119,90',confirmed:true,seller:'Loja teste',variant:'preto',evidence:'Conferência simulada',...changes});
function req(body,headers={},base=origin){return new Request(base+'/admin/browser-manual',{method:body?'POST':'GET',headers:{Accept:'application/json',Origin:base,'Content-Type':'application/json',...headers},...(body?{body:JSON.stringify(body)}:{})});}
const session={erpApprovalActor:actor};
async function review(d,id,decision='approved',now=Date.now()){
 const row=(await priceReviewRows(d,await readSite(d),now)).find(x=>x.id===id);
 return {row,result:await decidePriceSelection(d,[{id,fingerprint:row.priceReview.fingerprint}],{actor,decision,now})};
}
test('Produção: sessão interativa, CSRF, chave de coletor e origem estranha recusados',async t=>{
 if(!crypto.subtle.timingSafeEqual){Object.defineProperty(crypto.subtle,'timingSafeEqual',{configurable:true,value:(a,b)=>timingSafeEqual(Buffer.from(a),Buffer.from(b))});t.after(()=>{delete crypto.subtle.timingSafeEqual});}
 const {d,env,count}=await fixture(t);
 const call=(request,data={})=>auth({request,env,data,next:()=>request.method==='POST'?post({request,env,data}):get({request,env,data})});
 assert.equal((await call(req(payload()))).status,401);
 assert.equal((await call(req())).status,401);
 assert.equal((await call(req(payload(),{Authorization:'Basic '+btoa('admin:'+pw)}))).status,403);
 assert.equal((await post({request:req(payload(),{Origin:'https://evil.test'}),env,data:session})).status,403);
 assert.equal((await post({request:req(payload(),{},'https://evil.test'),env,data:session})).status,404);
 assert.equal((await post({request:req(payload(),{'x-sync-key':'fake'}),env,data:{}})).status,403);
 const login=await auth({request:new Request(origin+'/admin/login',{method:'POST',headers:{Origin:origin,'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({password:pw,next:'/admin/aprovacoes'})}),env,data:{},next:()=>{throw Error('unexpected')}});
 assert.equal(login.status,303);
 const cookie=login.headers.get('set-cookie').split(';')[0];
 const accepted=await call(req(payload(),{Cookie:cookie}));assert.equal(accepted.status,200);
 const stored=d.prepare('SELECT actor,executor FROM browser_manual_checks').first();
 assert.match((await stored).actor,/^admin-session:[a-f0-9]{64}$/);assert.equal((await stored).executor,'browser_manual');
 assert.equal(count('browser_manual_checks'),1);
});
test('migration 004 aditiva e idempotente; 003 não aceita browser_manual; ausência falha fechada',async t=>{
 const {d,sql,count}=await fixture(t,false);
 sql.prepare('INSERT INTO price_collection_attempts VALUES(?,?,?,?,?,?,?,?,?)').run(product.id,link,'termux',Date.now(),'error','http_error',null,null,null);
 assert.throws(()=>sql.prepare('INSERT INTO price_collection_attempts VALUES(?,?,?,?,?,?,?,?,?)').run(product.id,link,'browser_manual',Date.now(),'error','http_error',null,null,null));
 assert.equal((await browserManualList(d)).ready,false);
 assert.equal((await saveBrowserManual(d,payload(),actor)).status,409);
 sql.exec(migration);sql.exec(migration);assert.equal(count('price_collection_attempts'),1);
 assert.equal((await browserManualList(d)).ready,true);
});
test('URL exata pré-preenchida, preço decimal estrito, troca de vendedor/versão, e produto sem prova bloqueados',async t=>{
 const {d,count}=await fixture(t);
 const data=await browserManualList(d);assert.equal(data.products[0].listing,listing);assert.equal(data.products[0].condition,'regular');assert.equal(data.products[0].availability,'available');
 assert.equal(data.products[1].listing,'');
 for(const value of ['0','-1','1e2','10,000','NaN','1.234,56','1000001,00'])assert.equal(manualAmount(value),null);
 assert.equal(manualAmount('119,9'),11990);
 for(const body of [payload({listingUrl:'https://evil.test/MLB-123456789'}),payload({listingUrl:'https://produto.mercadolivre.com.br/MLB-999999999'}),payload({listingUrl:link}),payload({productId:other.id,link:other.link}),payload({revision:2}),payload({link:'https://meli.la/Wrong'}),payload({price:'-1'}),payload({variant:'branco'}),payload({confirmed:false})]){
  assert.ok([400,409].includes((await saveBrowserManual(d,body,actor)).status));
 }
 assert.equal(count('browser_manual_checks'),0);assert.equal(count('offer_price_history'),0);
});
test('pendente, idempotência, deduplicação, aprovação separada, rejeitada não renova; falha invalida pendente anterior',async t=>{
 const {d,sql,count}=await fixture(t);
 const body=payload(),now=Date.now()-1000;
 const first=await saveBrowserManual(d,body,actor,now);assert.equal(first.status,200);assert.equal(first.body.pending,true);
 assert.equal((await saveBrowserManual(d,body,actor,now+1)).body.duplicate,true);
 assert.equal((await saveBrowserManual(d,payload(),actor,now+2)).status,409);
 assert.equal(count('offer_price_history'),1);
 assert.equal(sql.prepare('SELECT outcome_status FROM decision_logs').get().outcome_status,'pending');
 assert.equal(sql.prepare('SELECT reference_url FROM offer_price_sources').get().reference_url,'');
 assert.equal((await readCollectionHealth(d)).items[0].checkedAt,null);
 assert.equal((await comparePricesBySource(d,product)).sources.length,0);
 const a=await review(d,first.body.id);assert.equal(a.row.priceReview.eligible,true);assert.equal(a.result.status,200);
 assert.equal((await readCollectionHealth(d)).items[0].checkedAt,now);
 assert.equal((await comparePricesBySource(d,product)).sources[0].amount,11990);
 const second=await saveBrowserManual(d,payload({price:'120'}),actor,now+3);assert.equal(second.status,200);
 assert.equal((await review(d,second.body.id,'rejected')).result.status,200);
 assert.equal((await readCollectionHealth(d)).items[0].checkedAt,now);
 const pending=await saveBrowserManual(d,payload({price:'121'}),actor,now+4);assert.equal(pending.status,200);
 const unavailable=await saveBrowserManual(d,payload({availability:'unavailable',price:''}),actor,now+5);assert.equal(unavailable.status,200);assert.equal(unavailable.body.pending,false);
 assert.equal(count('offer_price_history'),3);
 const b=await review(d,pending.body.id);assert.equal(b.row.priceReview.eligible,false);assert.equal(b.result.status,409);
 const health=(await readCollectionHealth(d)).items[0];assert.equal(health.checkedAt,now);assert.equal(health.failed,true);
 assert.equal(health.executor,'browser_manual');
});
test('Pix condicional fica pendente, 24h manual e troca de referência invalidam, audit antigo não reabre',async t=>{
 const {d,sql}=await fixture(t);
 const now=Date.now();
 const pix=await saveBrowserManual(d,payload({condition:'pix',price:'99,90'}),actor,now-3000);assert.equal(pix.status,200);
 const blocked=await review(d,pix.body.id);assert.equal(blocked.result.status,409);assert.match(blocked.row.priceReview.reason,/Pix/);
 const regular=await saveBrowserManual(d,payload({price:'119,90'}),actor,now-2000);assert.equal(regular.status,200);
 assert.equal((await review(d,regular.body.id)).result.status,200);
 assert.equal((await readCollectionHealth(d)).items[0].checkedAt,now-2000);
 assert.equal((await priceReviewRows(d,await readSite(d))).find(x=>x.id===regular.body.id).outcome_status,'approved');
 sql.prepare('UPDATE affiliate_release_links SET listing=? WHERE key=?').run('https://produto.mercadolivre.com.br/MLB-777777777',product.id);
 assert.equal((await readCollectionHealth(d)).items[0].checkedAt,null);
 assert.equal((await saveBrowserManual(d,payload(),actor)).status,409);
 sql.prepare('UPDATE affiliate_release_links SET verified_at=? WHERE key=?').run(now-2*86400000,product.id);
 const next=await saveBrowserManual(d,payload({listingUrl:'https://produto.mercadolivre.com.br/MLB-777777777',price:'123'}),actor,now-86400000-1);assert.equal(next.status,200);
 const row=(await priceReviewRows(d,await readSite(d),now)).find(x=>x.id===next.body.id);assert.equal(row.priceReview.eligible,false);
});
test('vínculo vazio: bloquear card, POST forjado e inserção direta; atestação humana isolada',async t=>{
 const {d,sql,env,count}=await fixture(t);
 sql.exec('DELETE FROM affiliate_release_links');
 const list=await browserManualList(d);assert.equal(list.products[0].listing,'');assert.match(list.products[0].blockedReason,/Vínculo/);
 assert.equal((await saveBrowserManual(d,payload(),actor)).status,409);
 assert.equal(count('browser_manual_checks'),0);assert.equal(count('decision_logs'),0);
 const now=Date.now();assert.throws(()=>sql.prepare('INSERT INTO browser_manual_checks VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)').run(crypto.randomUUID(),crypto.randomUUID(),product.id,link,'MLB-123456789',listing,link,1,'browser_manual',actor,now,'available','regular',11990,'','',''),/BROWSER_MANUAL_STALE_OR_DUPLICATE/);
 const proof={action:'verify_link',revision:1,productId:product.id,link,listingUrl:listing,confirmed:true};
 assert.equal((await post({env,request:req(proof),data:{}})).status,403);
 assert.equal((await post({env,request:req({...proof,confirmed:false}),data:session})).status,400);
 assert.equal((await post({env,request:req({...proof,listingUrl:link}),data:session})).status,400);
 assert.equal((await post({env,request:req(proof),data:session})).status,200);
 assert.equal(count('affiliate_release_links'),1);assert.equal(count('decision_logs'),0);
 const q=await saveBrowserManual(d,payload(),actor);assert.equal(q.status,200);assert.equal(q.body.reviewable,true);
 assert.equal(count('erp_price_review_audit'),0);assert.equal(sql.prepare('SELECT outcome_status FROM decision_logs').get().outcome_status,'pending');
});
test('atalho exato funciona além dos 30 últimos sem ampliar lote ERP; Pix e texto não bloqueiam outros',async t=>{
 const {d,sql,env}=await fixture(t);
 const q=await saveBrowserManual(d,payload(),actor,Date.now()-1000);assert.equal(q.status,200);
 sql.prepare("UPDATE decision_logs SET created_at='2020-01-01' WHERE id=?").run(q.body.id);
 for(let i=0;i<35;i++)sql.prepare("INSERT INTO decision_logs(id,department,outcome_status,decision_json,created_at) VALUES(?,'sales_meta','pending','{}',datetime('now'))").run('text-'+i);
 assert.equal((await priceReviewRows(d,await readSite(d))).some(x=>x.id===q.body.id),false);
 const {onRequestGet:erpGet,onRequestPost:erpPost}=await import('../functions/admin/erp-data.js');
 let r=await erpGet({env,request:new Request(origin+'/admin/erp-data?decisao='+q.body.id)});assert.equal(r.status,200);const row=(await r.json()).decisions.find(x=>x.id===q.body.id);assert.equal(row.priceReview.eligible,true);
 const reqERP=body=>new Request(origin+'/admin/erp-data',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify(body)});
 const send=body=>erpPost({env,request:reqERP(body),data:session});
 const selected={id:row.id,fingerprint:row.priceReview.fingerprint};
 assert.equal((await send({action:'approve_all_pricing'})).status,409);
 assert.equal((await send({action:'approve_selected_pricing',confirmed:true,review_scope:'exact',rows:[selected]})).status,409);
 assert.equal((await send({action:'evaluate_decision',confirmed:true,outcome_status:'approved',...selected})).status,409);
 assert.equal((await send({action:'evaluate_decision',confirmed:true,outcome_status:'approved',review_scope:'exact',...selected})).status,200);
 assert.equal((await send({action:'evaluate_decision',confirmed:true,outcome_status:'approved',review_scope:'exact',...selected})).status,409);
 assert.equal((await send({action:'confirm_price',product_id:product.id,link,price_brl:'100'})).status,409);
 assert.equal((await send({action:'evaluate_decision',id:'text-1',outcome_status:'approved'})).status,200);
 assert.equal((await erpGet({env,request:new Request(origin+'/admin/erp-data?decisao=unknown')})).status,404);
});

test('004 produção reforça instalação com trigger v1 antigo, de forma aditiva/idempotente',async t=>{
 const {sql,count}=await fixture(t,false);
 sql.exec(readFileSync('infra/004-browser-manual-preview.sql','utf8'));
 const now=Date.now(),id=crypto.randomUUID(),params=[id,crypto.randomUUID(),product.id,link,'MLB-123456789',listing,link,1,'browser_manual',actor,now,'available','regular',11990,'','',''];
 sql.exec(migration);sql.exec(migration);
 assert.throws(()=>sql.prepare('INSERT INTO browser_manual_checks VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)').run(...params),/BROWSER_MANUAL_STALE_OR_DUPLICATE/);
 assert.equal(count('browser_manual_checks'),0);assert.equal(sql.prepare('PRAGMA integrity_check').get().integrity_check,'ok');
});

test('rollout 002→003→004 produção duas vezes mantém dados históricos e trava existente',async t=>{
 const {d,sql,count}=await fixture(t,false);
 const {priceStatements}=await import('../lib/erp.js');
 sql.prepare('INSERT INTO traffic VALUES(?,?,?)').run(123,'view',7);
 await d.batch(priceStatements(d,product,11000,'mercadolivre','win-collector',Date.now()-1000,undefined,true));
 const checks=['traffic','site_versions','offer_price_history','offer_price_sources','decision_logs','erp_price_review_audit'];
 const before=Object.fromEntries(checks.map(key=>[key,count(key)]));
 const files=['002-traffic-sources-production.sql','003-price-collection-production.sql','004-browser-manual-production.sql'];
 for(let i=0;i<2;i++)for(const file of files)sql.exec(readFileSync('infra/'+file,'utf8'));
 assert.deepEqual(Object.fromEntries(checks.map(key=>[key,count(key)])),before);
 assert.equal(count('traffic_by_source'),0);assert.equal(count('browser_manual_checks'),0);
 assert.throws(()=>sql.prepare("UPDATE decision_logs SET outcome_status='approved' WHERE department='pricing'").run(),/ERP_HUMAN_APPROVAL_REQUIRED/);
 assert.equal(sql.prepare('PRAGMA integrity_check').get().integrity_check,'ok');
});

test('vínculo vencido ou snapshot alterado bloqueia card e aprovação exata sem recibo',async t=>{
 const {d,sql,count}=await fixture(t); const now=Date.now();
 const q=await saveBrowserManual(d,payload(),actor,now-1000);assert.equal(q.status,200);
 sql.prepare('UPDATE affiliate_release_links SET verified_at=? WHERE key=?').run(now-31*86400000,product.id);
 assert.equal((await browserManualList(d)).products[0].listing,'');
 assert.equal((await review(d,q.body.id)).result.status,409);
 sql.prepare('UPDATE affiliate_release_links SET verified_at=?,snapshot=? WHERE key=?').run(now-1000,'mismatched',product.id);
 assert.equal((await browserManualList(d)).products[0].listing,'');
 assert.equal((await review(d,q.body.id)).result.status,409);assert.equal(count('erp_price_review_audit'),0);
});

test('bio não divulga cotação pendente ou preço vencido de outro anúncio',async t=>{
 const {d,sql,env}=await fixture(t);const {onRequestGet:bio}=await import('../functions/links.js');
 const now=Date.now();const q=await saveBrowserManual(d,payload(),actor,now-1000);assert.equal(q.status,200);
 const get=async()=>await (await bio({env,request:new Request(origin+'/links?src=bio')})).text();
 assert.doesNotMatch(await get(),/119,90/);
 assert.equal((await review(d,q.body.id)).result.status,200);assert.match(await get(),/119,90/);
 sql.prepare('UPDATE offer_price_history SET checked_at=? WHERE observation_id=?').run(now-25*86400000,q.body.id);
 assert.doesNotMatch(await get(),/119,90/);
});

test('instalação parcial sem trigger crítico não permite cotação',async t=>{
 const {d,sql,count}=await fixture(t);sql.exec('DROP TRIGGER browser_manual_verified_link_v2');
 assert.equal((await browserManualList(d)).ready,false);assert.equal((await saveBrowserManual(d,payload(),actor)).status,409);assert.equal(count('browser_manual_checks'),0);
});

// P3 regression: exercise the exact endpoints used by Fila de Hoje/ERP, with
// distinct quotes and real SQL triggers. No live DB, provider or publication.
test('P3: cotação exata não transfere aprovação, não publica mudanças e preserva decisões independentes',async t=>{
 if(!crypto.subtle.timingSafeEqual){Object.defineProperty(crypto.subtle,'timingSafeEqual',{configurable:true,value:(a,b)=>timingSafeEqual(Buffer.from(a),Buffer.from(b))});t.after(()=>{delete crypto.subtle.timingSafeEqual});}
 const {sql,env,count}=await fixture(t);
 sql.exec(readFileSync('infra/011-administrative-receipts-preview.sql','utf8'));
 sql.exec(readFileSync('infra/015-transaction-invariants-preview.sql','utf8'));
 const base='https://feature-control-theme.meccartplace.pages.dev';
 const listingOther='https://produto.mercadolivre.com.br/MLB-987654321';
 sql.prepare('INSERT INTO affiliate_release_links VALUES(?,?,?,?,?,?,?)').run('catalog',other.id,other.id,JSON.stringify([other.name,other.category,other.description,other.link]),other.link,listingOther,Date.now()-60000);
 const manual=body=>{const data={},request=req(body,{Cookie:cookie},base);return auth({env,data,request,next:()=>post({env,data,request})})};
 const {onRequestGet:erpGet,onRequestPost:erpPost}=await import('../functions/admin/erp-data.js');
 const open=id=>erpGet({env,request:new Request(base+'/admin/erp-data?decisao='+encodeURIComponent(id))});
 const login=await auth({request:new Request(base+'/admin/login',{method:'POST',headers:{Origin:base},body:new URLSearchParams({password:pw})}),env,data:{},next(){throw Error('unexpected')}});
 assert.equal(login.status,303);const cookie=login.headers.get('set-cookie').split(';')[0];
 const submit=body=>{const data={},request=new Request(base+'/admin/erp-data',{method:'POST',headers:{Origin:base,Cookie:cookie,'Content-Type':'application/json'},body:JSON.stringify(body)});return auth({env,data,request,next:()=>erpPost({env,data,request})})};
 const beforeSite=sql.prepare('SELECT * FROM site_versions ORDER BY revision').all();
 const first=await manual(payload({price:'114,90'}));assert.equal(first.status,200);const a=await first.json();assert.equal(a.reviewable,true);
 const second=await manual(payload({productId:other.id,link:other.link,listingUrl:listingOther,price:'161,68',variant:''}));assert.equal(second.status,200);const b=await second.json();assert.equal(b.reviewable,true);
 assert.notEqual(a.id,b.id);assert.equal(count('erp_price_review_audit'),0);
 assert.deepEqual(sql.prepare("SELECT outcome_status FROM decision_logs WHERE department='pricing'").all().map(x=>x.outcome_status),['pending','pending']);
 const row=(await (await open(a.id)).json()).decisions.find(x=>x.id===a.id);
 const rowB=(await (await open(b.id)).json()).decisions.find(x=>x.id===b.id);
 assert.equal(row.priceReview.eligible,true);assert.equal(rowB.priceReview.eligible,true);
 const decide=(id,fp,choice='approved')=>submit({action:'evaluate_decision',id,fingerprint:fp,outcome_status:choice,review_scope:'exact',confirmed:true});
 assert.equal((await decide(b.id,row.priceReview.fingerprint)).status,409,'fingerprint da cotação A não autoriza B');
 assert.equal(count('erp_price_review_audit'),0);
 assert.equal((await decide(a.id,row.priceReview.fingerprint)).status,200);
 assert.equal((await decide(a.id,row.priceReview.fingerprint)).status,409,'repetição nunca concede outro recibo');
 assert.equal(sql.prepare('SELECT outcome_status FROM decision_logs WHERE id=?').get(b.id).outcome_status,'pending');
 assert.equal(sql.prepare('SELECT reference_url FROM offer_price_sources WHERE observation_id=?').get(b.id).reference_url,'');
 assert.equal(sql.prepare('SELECT amount FROM erp_price_review_audit WHERE decision_id=?').get(a.id).amount,11490);
 assert.equal(count('erp_price_review_audit'),1);
 const pixResponse=await manual(payload({condition:'pix',price:'99,90'}));assert.equal(pixResponse.status,200);const pix=await pixResponse.json();assert.equal(pix.pending,true);assert.equal(pix.reviewable,false);
 const pRow=(await (await open(pix.id)).json()).decisions.find(x=>x.id===pix.id);assert.match(pRow.priceReview.reason,/Pix/);
 assert.equal((await decide(pix.id,pRow.priceReview.fingerprint)).status,409);
 sql.prepare("INSERT INTO decision_logs(id,department,outcome_status,decision_json,created_at) VALUES('independent-text','sales_meta','pending','{}',datetime('now'))").run();
 const text=(await (await open('independent-text')).json()).decisions.find(x=>x.id==='independent-text');
 assert.equal((await submit({action:'evaluate_decision',id:'independent-text',outcome_status:'approved',confirmed:true,fingerprint:text.salesReview.fingerprint})).status,200,'decisão independente de preço segue disponível');
 assert.equal((await decide(b.id,rowB.priceReview.fingerprint,'rejected')).status,200,'recusa de B não interfere em A');
 assert.equal(sql.prepare('SELECT outcome_status FROM decision_logs WHERE id=?').get(a.id).outcome_status,'approved');
 assert.equal(sql.prepare('SELECT reference_url FROM offer_price_sources WHERE observation_id=?').get(b.id).reference_url,'');
 assert.deepEqual(sql.prepare('SELECT * FROM site_versions ORDER BY revision').all(),beforeSite,'aprovação de cotação nunca publica versão do site');
 assert.equal((await submit({action:'approve_all_pricing'})).status,409);
});

test('C4 Preview Fila vínculo shares append-only receipt, strong session and rollback, without approving quote',async t=>{
 const {d,sql,count}=await fixture(t),base='https://feature-control-theme.meccartplace.pages.dev';
 const sess=await evidenceFixture(t,d);
 const list=async()=>{const res=await sess.call(req(null,{},base),get);assert.equal(res.status,200);return res.json()};
 const send=body=>sess.call(req(body,{},base),post);
 const body={action:'verify_link',revision:1,productId:other.id,link:other.link,listingUrl:'https://produto.mercadolivre.com.br/MLB-987654321',confirmed:true};
 assert.equal((await post({env:sess.env,request:req(body,{},base),data:session})).status,403,'forged actor denied even with correct shape');
 assert.equal((await send(body)).status,409,'missing 010 blocks new proof');
 const old=sql.prepare('SELECT * FROM affiliate_release_links').get();
 sql.exec(readFileSync('infra/010-human-link-audit-preview.sql','utf8'));
 sql.exec(readFileSync('infra/015-transaction-invariants-preview.sql','utf8'));
 const view=await list();assert.equal(view.linkAuditReady,true);
 assert.equal(view.products[0].listing,listing,'existing legacy proof remains usable');
 const observed=view.products.find(x=>x.id===other.id).linkObservation;
 assert.match(observed,/^[a-f0-9]{64}$/);
 sql.exec("CREATE TRIGGER fixture_fail_link BEFORE INSERT ON affiliate_release_links BEGIN SELECT RAISE(ABORT,'fixture failed'); END");
 assert.equal((await send({...body,observation:observed})).status,503);
 assert.equal(count('human_link_receipts'),0);assert.deepEqual(sql.prepare('SELECT * FROM affiliate_release_links').get(),old);
 sql.exec('DROP TRIGGER fixture_fail_link');
 const saved=await send({...body,observation:observed});assert.equal(saved.status,200);
 const receipt=sql.prepare('SELECT * FROM human_link_receipts').get();
 assert.equal(receipt.method,'browser_manual');assert.equal(receipt.observation,observed);
 assert.match(receipt.actor,/^admin-session:[a-f0-9]{64}$/);
 assert.equal((await send({...body,observation:observed})).status,409);
 assert.equal(count('human_link_receipts'),1);assert.equal(count('decision_logs'),0);assert.equal(count('offer_price_history'),0);
 const quote=await send(payload({productId:other.id,link:other.link,listingUrl:body.listingUrl,variant:''}));
 assert.equal(quote.status,200);assert.equal((await quote.json()).pending,true);
 assert.equal(count('erp_price_review_audit'),0);
 assert.equal(sql.prepare('SELECT actor FROM browser_manual_checks').get().actor,receipt.actor);
});
