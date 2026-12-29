import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { evidenceFixture, PREVIEW } from './c1-evidence-fixture.mjs';
import { initialSite } from '../lib/defaults.js';
import { ensureErp, priceStatements } from '../lib/erp.js';
import { ensureTeam } from '../lib/ai-team.js';
import { ensureAffiliateReleaseLinks } from '../lib/affiliate-link-guard.js';
import { browserManualReady } from '../lib/browser-manual.js';
import { onRequestGet as fila, onRequestPost as manual } from '../functions/admin/browser-manual.js';
import { onRequestGet as erpGet, onRequestPost as erpPost } from '../functions/admin/erp-data.js';
import { onRequestGet as bio } from '../functions/links.js';
import { onRequestGet as offerApi } from '../functions/api/offers.js';
import { readCollectionHealth } from '../lib/collection-health.js';
import * as editor from '../functions/admin/site.js';
import * as release from '../functions/admin/site-release.js';
const migration=name=>readFileSync('infra/'+name,'utf8');
const p=initialSite.products.find(x=>x.id==='redmi-buds-6-play');
const other=initialSite.products.find(x=>x.id==='apple-usb-c-20w');
const listingA='https://produto.mercadolivre.com.br/MLB-123456789';
const listingB='https://produto.mercadolivre.com.br/MLB-987654321';
const stages=['005-site-release-preview.sql','006-publication-human-preview.sql','007-official-price-review-preview.sql','008-site-release-guard-preview.sql','009-site-release-outbox-preview.sql','010-human-link-audit-preview.sql','011-administrative-receipts-preview.sql','012-publication-action-receipts-preview.sql'];
const repair='013-browser-manual-verified-preview.sql';
const names=['site_versions','traffic','affiliate_release_links','ai_proposals','decision_logs','offer_price_history','offer_price_sources','browser_manual_checks','erp_price_review_audit','human_link_receipts'];
async function fixture(t,{initialRevision=true}={}){
 const sql=new DatabaseSync(':memory:');t.after(()=>sql.close());
 class Statement{
  constructor(q,a=[]){this.q=q;this.a=a}
  bind(...a){return new Statement(this.q,a)}
  async first(){return sql.prepare(this.q).get(...this.a)??null}
  async all(){return {results:sql.prepare(this.q).all(...this.a)}}
  async run(){return {meta:{changes:Number(sql.prepare(this.q).run(...this.a).changes)}}}
 }
 const db={prepare:q=>new Statement(q),async batch(rows){sql.exec('BEGIN');try{const out=[];for(const r of rows)out.push(/^\s*SELECT\b/i.test(r.q)?await r.all():await r.run());sql.exec('COMMIT');return out}catch(e){sql.exec('ROLLBACK');throw e}}};
 const apply=name=>sql.exec(migration(name));
 apply('001-foundation.sql');
 await ensureTeam(db);await ensureErp(db);await ensureAffiliateReleaseLinks(db);
 apply('002-traffic-sources-preview.sql');apply('003-price-collection-preview.sql');apply('production-erp-price-review.sql');apply('004-browser-manual-preview.sql');
 const now=Date.now();
 if(initialRevision)sql.prepare('INSERT INTO site_versions VALUES(1,?)').run(JSON.stringify({...initialSite,products:[p,other]}));
 sql.prepare('INSERT INTO traffic VALUES(123,?,7)').run('view');
 sql.prepare('INSERT INTO affiliate_release_links VALUES(?,?,?,?,?,?,?)').run('catalog',other.id,other.id,JSON.stringify([other.name,other.category,other.description,other.link]),other.link,listingA,now-31*86400000);
 sql.prepare("INSERT INTO ai_proposals(id,created_at,author_id,kind,title,payload_json,status) VALUES('legacy',1,'publisher','seo_guide','Legado','{}','reviewed')").run();
 await db.batch(priceStatements(db,other,11111,'mercadolivre','win-collector',now-1000,undefined,true,crypto.randomUUID()));
 for(const name of stages)apply(name);
 const session=await evidenceFixture(t,db);
 const get=(path,handler)=>session.call(new Request(PREVIEW+path),handler);
 const post=(path,handler,body,options={})=>session.call(new Request(PREVIEW+path,{method:options.method||'POST',headers:{Origin:PREVIEW,'Content-Type':'application/json'},body:JSON.stringify(body)}),handler,options);
 return {sql,db,apply,get,post,env:session.env,count:name=>sql.prepare('SELECT count(*) n FROM '+name).get().n,snapshot:()=>names.map(name=>[name,sql.prepare('SELECT * FROM '+name).all()])};
}
const payload=(product=p,listing=listingA,overrides={})=>({requestId:crypto.randomUUID(),revision:1,productId:product.id,link:product.link,listingUrl:listing,condition:'regular',availability:'available',price:'119,90',confirmed:true,...overrides});
async function list(f){const response=await f.get('/admin/browser-manual',fila);assert.equal(response.status,200);return response.json();}
async function verify(f,listing,product=p){const view=await list(f),row=view.products.find(x=>x.id===product.id);assert.match(row.linkObservation,/^[a-f0-9]{64}$/);
 return f.post('/admin/browser-manual',manual,{action:'verify_link',revision:view.revision,productId:product.id,link:product.link,listingUrl:listing,confirmed:true,observation:row.linkObservation});}
async function readDecision(f,id){const response=await f.get('/admin/erp-data?decisao='+encodeURIComponent(id),erpGet);assert.equal(response.status,200);return (await response.json()).decisions.find(x=>x.id===id);}
const decide=(f,row,outcome='approved')=>f.post('/admin/erp-data',erpPost,{action:'evaluate_decision',id:row.id,review_scope:'exact',outcome_status:outcome,fingerprint:row.priceReview.fingerprint,confirmed:true});
async function publicState(f){
 const html=await(await bio({env:f.env,request:new Request(PREVIEW+'/links')})).text();
 const api=await(await offerApi({env:f.env,request:new Request(PREVIEW+'/api/offers')})).json();
 const health=(await readCollectionHealth(f.db,Date.now(),{requireOfficialIdentity:true})).items.find(x=>x.id===p.id);
 return {hasPrice:/119,90/.test(html),radar:api.radar?.[p.id]?.amount??null,checkedAt:health.checkedAt};
}
test('C4.1 real Preview migrations, including 013 twice: readiness restored without backfill; signed link→pending→ERP approval→seller swap invalidates old quote',async t=>{
 const f=await fixture(t);
 assert.equal(await browserManualReady(f.db),false,'historical Preview 004 omitted the v2 guards');
 assert.equal((await list(f)).ready,false);
 assert.equal((await f.post('/admin/browser-manual',manual,payload())).status,409);
 const before=f.snapshot();
 const schema=()=>f.sql.prepare("SELECT type,name,tbl_name,sql FROM sqlite_master ORDER BY type,name").all();
 const installedBefore=schema(),v2Names=['browser_manual_verified_link_v2','browser_manual_verified_review_v2'];
 for(let i=0;i<2;i++){
  f.apply(repair);
  assert.equal(f.sql.prepare('PRAGMA integrity_check').get().integrity_check,'ok');
  assert.deepEqual(f.snapshot(),before,'013 is schema-only');
  assert.deepEqual(schema().filter(x=>!v2Names.includes(x.name)),installedBefore,'no existing schema object is altered');
  assert.deepEqual(schema().filter(x=>v2Names.includes(x.name)).map(x=>x.name).sort(),v2Names.slice().sort());
 }
 assert.equal(await browserManualReady(f.db),true);
 f.apply('015-transaction-invariants-preview.sql');
 const view=await list(f);assert.equal(view.ready,true);assert.equal(view.linkAuditReady,true);
 assert.equal(view.products.find(x=>x.id===p.id).listing,'');
 assert.equal(view.products.find(x=>x.id===other.id).listing,'','expired proof held');
 assert.equal((await f.post('/admin/browser-manual',manual,payload(),{signed:false,basic:true})).status,403);
 assert.equal((await verify(f,listingA)).status,200);
 const [linkReceipt]=f.sql.prepare('SELECT * FROM human_link_receipts').all();
 assert.equal(linkReceipt.method,'browser_manual');assert.match(linkReceipt.actor,/^admin-session:[a-f0-9]{64}$/);
 assert.equal(f.count('erp_price_review_audit'),0);
 const response=await f.post('/admin/browser-manual',manual,payload());
 assert.equal(response.status,200);const quote=await response.json();assert.equal(quote.pending,true);assert.equal(quote.reviewable,true);
 assert.equal(f.count('erp_price_review_audit'),0);
 const pending=await readDecision(f,quote.id);assert.equal(pending.outcome_status,'pending');assert.equal(pending.priceReview.eligible,true);
 assert.equal((await publicState(f)).hasPrice,false);
 assert.equal((await decide(f,pending)).status,200);
 const priceReceipt=f.sql.prepare('SELECT * FROM erp_price_review_audit WHERE decision_id=?').get(quote.id);
 assert.equal(priceReceipt.actor,linkReceipt.actor);assert.equal(priceReceipt.amount,11990);assert.equal(priceReceipt.fingerprint,pending.priceReview.fingerprint);
 const displayed=await publicState(f);assert.equal(displayed.hasPrice,true);assert.equal(displayed.radar,11990);assert.ok(displayed.checkedAt);
 assert.equal((await decide(f,pending)).status,409);
 assert.equal((await verify(f,listingB)).status,200);
 assert.equal(f.count('human_link_receipts'),2);assert.equal(f.count('erp_price_review_audit'),1);
 assert.equal(f.sql.prepare('SELECT reference_url FROM offer_price_sources WHERE observation_id=?').get(quote.id).reference_url,'');
 assert.deepEqual(await publicState(f),{hasPrice:false,radar:null,checkedAt:null});
 assert.deepEqual(f.sql.prepare('SELECT * FROM erp_price_review_audit WHERE decision_id=?').get(quote.id),priceReceipt,'historic receipt kept');
 const after=await list(f);assert.equal(after.products.find(x=>x.id===p.id).last,null);
 assert.deepEqual(f.sql.prepare('SELECT * FROM site_versions').all(),before[0][1],'no site publication');
 assert.equal((await f.post('/admin/erp-data',erpPost,{action:'approve_all_pricing'})).status,409);
 const historical=f.snapshot();f.apply(repair);assert.deepEqual(f.snapshot(),historical,'reapplication also preserves newly created link and quote receipts');
 assert.equal(f.sql.prepare('PRAGMA integrity_check').get().integrity_check,'ok');
});
test('C4.1 independent SQL v2 guards: absent/expired proof, conditional Pix or switched listing cannot become approved; legitimate pending and rejected remain',async t=>{
 const f=await fixture(t);f.apply(repair);f.apply('015-transaction-invariants-preview.sql');
 const now=Date.now(),actor='admin-session:'+'a'.repeat(64);
 const insert=(product,listing)=>f.sql.prepare('INSERT INTO browser_manual_checks VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
  .run(crypto.randomUUID(),crypto.randomUUID(),product.id,product.link,'MLB-123456789',listing,listing,1,'browser_manual',actor,now,'available','regular',11990,'','','');
 // Missing proof was allowed by old v1 when reference_listing equaled affiliate_link.
 assert.throws(()=>insert(p,p.link),/BROWSER_MANUAL_STALE_OR_DUPLICATE/);
 // Existing, matching but expired proof is insufficient.
 assert.throws(()=>insert(other,listingA),/BROWSER_MANUAL_STALE_OR_DUPLICATE/);
 assert.equal((await verify(f,listingA)).status,200);
 const pixRes=await f.post('/admin/browser-manual',manual,payload(p,listingA,{condition:'pix'}));
 assert.equal(pixRes.status,200);const pix=await pixRes.json();
 const pixRow=await readDecision(f,pix.id);assert.equal(pixRow.priceReview.eligible,false);
 const insertReceipt=row=>f.sql.prepare('INSERT INTO erp_price_review_audit(decision_id,batch_id,decision,fingerprint,actor,reviewed_at,site_revision,product_id,affiliate_link,amount,source,checked_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)')
  .run(row.id,crypto.randomUUID(),'approved','b'.repeat(64),actor,Date.now(),1,p.id,p.link,row.obs_amount,row.obs_source,row.obs_time);
 assert.throws(()=>insertReceipt(pixRow),/BROWSER_MANUAL_UNAVAILABLE/);
 assert.equal((await decide(f,pixRow,'rejected')).status,200);
 const res=await f.post('/admin/browser-manual',manual,payload());assert.equal(res.status,200);const regular=await res.json();
 const stale=await readDecision(f,regular.id);assert.equal(stale.priceReview.eligible,true);
 assert.equal((await verify(f,listingB)).status,200);
 assert.equal((await decide(f,stale)).status,409);
 assert.throws(()=>insertReceipt(stale),/BROWSER_MANUAL_UNAVAILABLE/);
 assert.equal(f.sql.prepare('SELECT outcome_status FROM decision_logs WHERE id=?').get(regular.id).outcome_status,'pending');
 assert.equal(f.count('erp_price_review_audit'),1,'rejection exists, not invented approval');
});

test('C4.1 Preview quote transaction fails closed under silently ignored or aborted evidence writes; unavailable has no fabricated price',async t=>{
 const f=await fixture(t);f.apply(repair);f.apply('015-transaction-invariants-preview.sql');
 assert.equal((await verify(f,listingA)).status,200);
 const task='fixture-task';
 f.sql.prepare("INSERT INTO agent_tasks(id,issued_by,department,task_type,reference_id,payload_json,status) VALUES(?,'owner','pricing','confirm_offer_price',?,?,'pending')").run(task,p.id,JSON.stringify({link:p.link}));
 const tables=['browser_manual_checks','offer_price_history','offer_price_sources','decision_logs','erp_price_review_audit','agent_tasks','transaction_invariants','transaction_mutation_counts'];
 const state=()=>tables.map(name=>[name,f.sql.prepare('SELECT * FROM '+name).all()]);
 const before=state(),send=body=>f.post('/admin/browser-manual',manual,body);
 // Every actual write can fail independently. A transaction with a suppressed
 // child INSERT must not commit any receipt, quote or task completion.
 for(const table of ['browser_manual_checks','offer_price_history','offer_price_sources','decision_logs']){
  for(const failure of ["RAISE(IGNORE)","RAISE(ABORT,'fixture write failure')"]){
   f.sql.exec('CREATE TRIGGER fixture_failure BEFORE INSERT ON '+table+' BEGIN SELECT '+failure+'; END;');
   assert.equal((await send(payload())).status,503,table+' '+failure);
   assert.deepEqual(state(),before,table+' '+failure+' rolled back all material');
   f.sql.exec('DROP TRIGGER fixture_failure');
  }
 }
 f.sql.exec('CREATE TRIGGER fixture_failure BEFORE INSERT ON browser_manual_checks BEGIN SELECT RAISE(IGNORE); END;');
 assert.equal((await send(payload(p,listingA,{availability:'unavailable',price:''}))).status,503);
 assert.deepEqual(state(),before);
 f.sql.exec('DROP TRIGGER fixture_failure');
 // Missing assertion schema is a blocker, not an excuse to use legacy writes.
 f.sql.exec('DROP TABLE transaction_invariants');
 assert.equal((await send(payload())).status,503);
 f.apply('015-transaction-invariants-preview.sql');
 assert.deepEqual(state(),before);
 const good=await send(payload());assert.equal(good.status,200);const q=await good.json();
 assert.equal(q.pending,true);assert.equal(f.sql.prepare('SELECT status FROM agent_tasks WHERE id=?').get(task).status,'done');
 assert.equal(f.count('erp_price_review_audit'),0);
 const unavailable=await send(payload(p,listingA,{availability:'unavailable',price:''}));assert.equal(unavailable.status,200);
 const attempt=await unavailable.json();assert.equal(attempt.pending,false);
 assert.equal(f.sql.prepare('SELECT amount FROM browser_manual_checks WHERE id=?').get(attempt.id).amount,null);
 assert.equal(f.sql.prepare('SELECT count(*) n FROM decision_logs WHERE id=?').get(attempt.id).n,0);
 assert.equal(f.sql.prepare('SELECT count(*) n FROM offer_price_history WHERE observation_id=?').get(attempt.id).n,0);
 assert.equal(f.sql.prepare('SELECT count(*) n FROM offer_price_sources WHERE observation_id=?').get(attempt.id).n,0);
 assert.equal(f.count('transaction_invariants'),0);assert.equal(f.count('transaction_mutation_counts'),0);
});

async function publishEditor(f,change){
 const baseResponse=await f.get('/admin/site',editor.onRequestGet);assert.equal(baseResponse.status,200);
 const base=await baseResponse.json(),next=change(base);
 const staged=await f.post('/admin/site',editor.onRequestPut,{revision:base.revision,expectedRevision:base.revision,baseFingerprint:base.releaseFingerprint,fields:next.fields,products:next.products,confirmed:true},{method:'PUT'});
 assert.equal(staged.status,200,await staged.clone().text());const draft=await staged.json();
 const submit=action=>f.post('/admin/site-release',release.onRequestPost,{id:draft.id,fingerprint:draft.fingerprint,action,confirmed:true});
 assert.equal((await submit('approve')).status,200);
 const final=await submit('publish');assert.equal(final.status,200,await final.clone().text());
 return (await f.get('/admin/site',editor.onRequestGet)).json();
}
test('C4.1 manual approval survives unrelated SEO but any published product identity change permanently holds old price across exact revert; histories unmodified',async t=>{
 const f=await fixture(t);f.apply(repair);f.apply('015-transaction-invariants-preview.sql');
 assert.equal((await verify(f,listingA)).status,200);
 const saved=await f.post('/admin/browser-manual',manual,payload());assert.equal(saved.status,200);const q=await saved.json();
 const pending=await readDecision(f,q.id);
 const meta=JSON.parse(pending.decision_json);assert.equal(meta.productSnapshot,JSON.stringify([p.name,p.category,p.description,p.link]));assert.equal(meta.referenceListing,listingA);assert.ok(meta.proofVerifiedAt>0);
 assert.equal((await decide(f,pending)).status,200);
 const historical=['browser_manual_checks','offer_price_history','offer_price_sources','erp_price_review_audit'].map(n=>[n,f.sql.prepare('SELECT * FROM '+n).all()]);
 assert.equal((await publicState(f)).radar,11990);
 const seo=await publishEditor(f,base=>({...base,fields:{...base.fields,headline:'Novo título editorial sem mudar o produto'}}));
 assert.equal(seo.revision,2);assert.equal((await publicState(f)).radar,11990,'independent headline edit preserves exact product approval');
 const changed=await publishEditor(f,base=>({...base,products:base.products.map(x=>x.id===p.id?{...x,name:'Redmi Buds 6 Play branco (variante distinta)'}:x)}));
 assert.equal(changed.revision,3);assert.deepEqual(await publicState(f),{hasPrice:false,radar:null,checkedAt:null});
 const reverted=await publishEditor(f,base=>({...base,products:base.products.map(x=>x.id===p.id?{...x,name:p.name}:x)}));
 assert.equal(reverted.revision,4);assert.deepEqual(await publicState(f),{hasPrice:false,radar:null,checkedAt:null},'receipt cannot resurrect after an intervening product change');
 assert.deepEqual(historical.map(([name])=>[name,f.sql.prepare('SELECT * FROM '+name).all()]),historical,'no historical price or source receipt mutated');
 const res=await f.post('/admin/browser-manual',manual,payload(p,listingA,{revision:4,price:'120,00'}));assert.equal(res.status,200);const next=await res.json();
 assert.equal((await decide(f,await readDecision(f,next.id))).status,200);
 assert.equal((await publicState(f)).radar,12000,'fresh human confirmation restores availability');
});
test('C4.1 new revision-zero manual quote has durable identity, survives first unrelated publication; legacy rev0 receipt without identity cannot release',async t=>{
 const f=await fixture(t,{initialRevision:false});f.apply(repair);f.apply('015-transaction-invariants-preview.sql');
 assert.equal((await verify(f,listingA)).status,200);
 const legacy=await import('../lib/browser-manual.js');
 const approvedLegacy=await legacy.saveBrowserManual(f.db,payload(p,listingA,{revision:0,price:'115,00'}),'admin-session:'+'a'.repeat(64));assert.equal(approvedLegacy.status,200);
 const row=await readDecision(f,approvedLegacy.body.id);assert.equal(row.priceReview.eligible,false,'legacy zero revision without exact product identity held at approval');
 const {readSite}=await import('../lib/site.js'),{priceReviewRows,decidePriceSelection}=await import('../lib/erp-price-review.js');
 const old=(await priceReviewRows(f.db,await readSite(f.db))).find(x=>x.id===row.id);
 assert.equal((await decidePriceSelection(f.db,[{id:old.id,fingerprint:old.priceReview.fingerprint}],{actor:'admin-session:'+'a'.repeat(64)})).status,200,'fixture reproduces pre-fix approved legacy state');
 assert.deepEqual(await publicState(f),{hasPrice:false,radar:null,checkedAt:null});
 const response=await f.post('/admin/browser-manual',manual,payload(p,listingA,{revision:0}));assert.equal(response.status,200);const q=await response.json();
 const current=await readDecision(f,q.id);assert.equal(current.priceReview.eligible,true);
 assert.match(JSON.parse(current.decision_json).productSnapshot,/Redmi/);
 assert.equal((await decide(f,current)).status,200);assert.equal((await publicState(f)).radar,11990);
 const published=await publishEditor(f,base=>({...base,fields:{...base.fields,headline:'SEO novo sem mudar o catálogo'}}));
 assert.equal(published.revision,1);assert.equal((await publicState(f)).radar,11990);
});

test('C4.1 ERP multi-row receipt or source partial IGNORE rolls back both exact price decisions',async t=>{
 const f=await fixture(t);f.apply(repair);f.apply('015-transaction-invariants-preview.sql');
 assert.equal((await verify(f,listingA,p)).status,200);assert.equal((await verify(f,listingB,other)).status,200);
 const first=await(await f.post('/admin/browser-manual',manual,payload(p,listingA))).json();
 const second=await(await f.post('/admin/browser-manual',manual,payload(other,listingB,{price:'161,68'}))).json();assert.ok(first.id&&second.id);
 const a=await readDecision(f,first.id),b=await readDecision(f,second.id);
 const body={action:'approve_selected_pricing',rows:[a,b].map(x=>({id:x.id,fingerprint:x.priceReview.fingerprint})),confirmed:true};
 const before=f.snapshot(),submit=()=>f.post('/admin/erp-data',erpPost,body);
 f.sql.exec("CREATE TRIGGER fixture_partial BEFORE INSERT ON erp_price_review_audit WHEN NEW.product_id='"+other.id+"' BEGIN SELECT RAISE(IGNORE); END;");
 assert.equal((await submit()).status,503);assert.deepEqual(f.snapshot(),before);f.sql.exec('DROP TRIGGER fixture_partial');
 f.sql.exec("CREATE TRIGGER fixture_partial BEFORE UPDATE OF reference_url ON offer_price_sources WHEN NEW.observation_id='"+second.id+"' BEGIN SELECT RAISE(IGNORE); END;");
 assert.equal((await submit()).status,503);assert.deepEqual(f.snapshot(),before);f.sql.exec('DROP TRIGGER fixture_partial');
 assert.equal((await submit()).status,200);assert.equal(f.count('erp_price_review_audit'),2);
 assert.equal((await submit()).status,409);
});
