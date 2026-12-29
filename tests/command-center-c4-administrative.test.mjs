import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { createHash } from 'node:crypto';
import { evidenceFixture, PREVIEW } from './c1-evidence-fixture.mjs';
import { onRequestPost as marketing } from '../functions/admin/marketing-data.js';
import { onRequestPost as selection } from '../functions/admin/brand-selection.js';
import { onRequestPost as erp, onRequestGet as readErp } from '../functions/admin/erp-data.js';
import { ensureMarketing, saveCampaign } from '../lib/marketing.js';
import { ensureBrandSelection } from '../lib/brand-selection.js';
import { ensureErp } from '../lib/erp.js';
import { readSite } from '../lib/site.js';
import { releaseSettings } from '../lib/affiliate-link-guard.js';
const prod='https://meccartplace.pages.dev';
const migration=readFileSync('infra/011-administrative-receipts-preview.sql','utf8')+readFileSync('infra/015-transaction-invariants-preview.sql','utf8');
const id=n=>'c-'+String(n).repeat(24);
function req(path,body,origin=PREVIEW){
 const raw=JSON.stringify(body);
 return new Request(origin+path,{method:'POST',headers:{Origin:origin,'Content-Type':'application/json','Content-Length':String(Buffer.byteLength(raw)),Accept:'application/json'},body:raw});
}
async function fixture(t,{migrate=true}={}){
 const sql=new DatabaseSync(':memory:');t.after(()=>sql.close());
 sql.exec(readFileSync('infra/001-foundation.sql','utf8'));
 let inject=null;
 class St{
  constructor(q,args=[]){this.q=q;this.args=args}
  bind(...args){return new St(this.q,args)}
  async first(){return sql.prepare(this.q).get(...this.args)??null}
  async all(){return {results:sql.prepare(this.q).all(...this.args)}}
  async run(){if(inject&&inject.matches(this.q)){const fn=inject.run;inject=null;fn();}
   return {meta:{changes:Number(sql.prepare(this.q).run(...this.args).changes)}}}
 }
 const db={prepare:q=>new St(q),async batch(stmts){sql.exec('BEGIN');try{const out=[];for(const s of stmts)out.push(/^\s*SELECT\b/i.test(s.q)?await s.all():await s.run());sql.exec('COMMIT');return out}catch(e){sql.exec('ROLLBACK');throw e}}};
 await ensureMarketing(db);await ensureBrandSelection(db);await ensureErp(db);
 sql.exec(readFileSync('infra/production-erp-price-review.sql','utf8'));
 sql.exec(readFileSync('infra/003-price-collection-preview.sql','utf8'));
 sql.exec(readFileSync('infra/004-browser-manual-preview.sql','utf8'));
 if(migrate){sql.exec(migration);sql.exec(migration);}
 const session=await evidenceFixture(t,db);
 const post=(handler,path,b,options)=>session.call(req(path,b),handler,options);
 const receipt=(kind,subject)=>sql.prepare("SELECT * FROM administrative_receipts WHERE kind=? AND subject_id=? ORDER BY decided_at,id").all(kind,subject);
 const count=()=>sql.prepare('SELECT count(*) n FROM administrative_receipts').get().n;
 return {db,sql,post,receipt,count,env:session.env,injectOnce(x){inject=x}};
}
const campaign=(n,status='planned')=>({id:id(n),name:'Campanha '+n,status,channel:'instagram',medium:'social',date:'2026-12-29',caption:'Texto editorial',target:'catalog'});
const brand=(extras={})=>({kind:'brand',id:'lattafa',decision:'approved',version:1,channel:'mercadolivre',sourceConfirmed:true,confirmed:true,rationale:'Conferência humana da marca.',...extras});
const product=(extras={})=>({kind:'product',id:'lattafa-asad',decision:'approved',version:1,brandVersion:2,partner:'mercadolivre',seller:'Loja fixture',listing:'https://produto.mercadolivre.com.br/MLB-123456789',affiliate:'https://meli.la/Test123',variantConfirmed:true,rightsConfirmed:true,accountConfirmed:true,confirmed:true,rationale:'Anúncio e direitos conferidos.',...extras});
function validateReceipt(r){
 assert.match(r.actor,/^admin-session:[a-f0-9]{64}$/);assert.ok(r.decided_at>0);
 assert.equal(r.fingerprint,createHash('sha256').update(r.material).digest('hex'));
 return JSON.parse(r.material);
}
test('C4 administrative migration additive; no schema, stale version, unconfirmed or forged actor cannot mutate; Production retains legacy',async t=>{
 const f=await fixture(t,{migrate:false});const body={campaign:campaign(1),version:0,confirmed:true};
 assert.equal((await f.post(marketing,'/admin/marketing-data',body)).status,503);
 assert.equal((await f.post(selection,'/admin/brand-selection',brand())).status,503);
 assert.equal(f.sql.prepare('SELECT count(*) n FROM marketing_campaigns').get().n,0);
 assert.equal(f.sql.prepare("SELECT status FROM catalog_brand_selection WHERE id='lattafa'").get().status,'candidate');
 assert.equal((await marketing({request:req('/admin/marketing-data',body,prod),env:f.env})).status,200);
 f.sql.exec(migration);f.sql.exec(migration);assert.equal(f.count(),0);
 assert.equal((await f.post(marketing,'/admin/marketing-data',{campaign:campaign(2),version:0})).status,400);
 assert.equal((await f.post(marketing,'/admin/marketing-data',{campaign:campaign(2),version:0,confirmed:true},{signed:false,basic:true})).status,403);
 assert.equal((await f.post(selection,'/admin/brand-selection',brand({confirmed:false}))).status,400);
 f.sql.exec('DROP TRIGGER administrative_receipt_no_delete_v1');
 assert.equal((await f.post(marketing,'/admin/marketing-data',{campaign:campaign(2),version:0,confirmed:true})).status,503);
 assert.equal(f.sql.prepare('SELECT count(*) n FROM marketing_campaigns').get().n,1);
});
test('C4 campaign save, activation, close and bulk closure exact snapshots with actor/time and immutable batch receipt; partial or failed receipt rolls everything back',async t=>{
 const f=await fixture(t);
 const save=(c,version)=>f.post(marketing,'/admin/marketing-data',{campaign:c,version,confirmed:true});
 assert.equal((await save(campaign(1),0)).status,200);
 assert.equal((await save(campaign(1),0)).status,409);
 assert.equal((await save(campaign(1,'active'),1)).status,200);
 const receipts=f.receipt('campaign',id(1));assert.equal(receipts.length,2);
 const active=validateReceipt(receipts.find(x=>x.base_version==='1'));
 assert.equal(active.before.status,'planned');assert.equal(active.after.status,'active');assert.equal(active.after.version,2);
 assert.match(active.evidence.destination.url,/mc_campaign=/);assert.equal(active.evidence.destination.partner,'catalog');
 assert.equal((await save(campaign(1,'finished'),1)).status,409);
 assert.equal((await save(campaign(1,'finished'),2)).status,200);
 assert.equal(f.receipt('campaign',id(1)).length,3);
 assert.throws(()=>f.sql.exec('DELETE FROM administrative_receipts'),/IMMUTABLE/);
 assert.throws(()=>f.sql.exec("UPDATE administrative_receipts SET actor='test'"),/IMMUTABLE/);
 for(const n of [2,3])assert.ok(await saveCampaign(f.db,campaign(n),0));
 const rows=[{id:id(2),version:1},{id:id(3),version:1}],bulk=r=>f.post(marketing,'/admin/marketing-data',{action:'finish_drafts',rows:r,confirmed:true});
 const statuses=()=>f.sql.prepare('SELECT status FROM marketing_campaigns WHERE id IN (?,?) ORDER BY id').all(id(2),id(3)).map(x=>x.status);
 assert.equal((await bulk([rows[0],{...rows[1],version:2}])).status,409);assert.deepEqual(statuses(),['planned','planned']);
 f.sql.exec(`CREATE TRIGGER inject_partial BEFORE UPDATE ON marketing_campaigns WHEN NEW.id='${id(3)}' BEGIN SELECT RAISE(IGNORE); END;`);
 assert.equal((await bulk(rows)).status,503);assert.deepEqual(statuses(),['planned','planned']);assert.equal(f.count(),3);
 f.sql.exec("DROP TRIGGER inject_partial; CREATE TRIGGER inject_receipt BEFORE INSERT ON administrative_receipts BEGIN SELECT RAISE(ABORT,'fixture_failure'); END;");
 assert.equal((await bulk(rows)).status,503);assert.deepEqual(statuses(),['planned','planned']);assert.equal(f.count(),3);
 f.sql.exec('DROP TRIGGER inject_receipt');
 assert.equal((await bulk(rows)).status,200);assert.deepEqual(statuses(),['finished','finished']);
 const [a]=f.receipt('campaign',id(2)),[b]=f.receipt('campaign',id(3));
 assert.equal(a.batch_id,b.batch_id);assert.equal(a.actor,b.actor);assert.equal(a.decided_at,b.decided_at);
 assert.equal(validateReceipt(a).before.status,'planned');assert.equal(validateReceipt(b).after.status,'finished');
 assert.equal((await bulk(rows)).status,409);assert.equal(f.count(),5);
});
test('C4 brand/product receipt captures exact listing and parent brand version; stale or failed receipt never approves',async t=>{
 const f=await fixture(t);const decide=b=>f.post(selection,'/admin/brand-selection',b);
 assert.equal((await decide(brand())).status,200);
 assert.equal((await decide(brand())).status,409);
 assert.equal((await decide(product({brandVersion:1}))).status,409);
 f.sql.exec("CREATE TRIGGER inject_receipt BEFORE INSERT ON administrative_receipts BEGIN SELECT RAISE(ABORT,'fixture_failure'); END;");
 assert.equal((await decide(product())).status,503);
 assert.equal(f.sql.prepare("SELECT status FROM catalog_product_selection WHERE id='lattafa-asad'").get().status,'candidate');
 assert.equal(f.sql.prepare('SELECT count(*) n FROM catalog_selection_decisions').get().n,1);
 f.sql.exec('DROP TRIGGER inject_receipt');
 assert.equal((await decide(product())).status,200);
 const [r]=f.receipt('product','lattafa-asad'),m=validateReceipt(r);
 assert.equal(m.after.listing,product().listing);assert.equal(m.after.affiliate,product().affiliate);assert.equal(m.after.brand_version,2);assert.equal(m.evidence.brand.version,2);assert.equal(m.evidence.variantConfirmed,true);
 assert.equal((await decide(brand({version:2,decision:'rejected',rationale:'Suspensão consciente.'}))).status,200);
 assert.equal((await decide(product({version:2,brandVersion:2,decision:'rejected'}))).status,409,'a marca apresentada já não é a atual');
 assert.equal((await decide(product({version:2,brandVersion:3,decision:'rejected'}))).status,200);
 assert.equal(f.count(),4);
});
test('C4 sales meta receipt stores exact fingerprint and decision; fault rolls back; does not mutate price or create a site revision',async t=>{
 const f=await fixture(t);
 f.sql.prepare("INSERT INTO decision_logs(id,department,outcome_status,decision_json,created_at) VALUES('independent','sales_meta','pending','{}',datetime('now'))").run();
 const row=(await (await readErp({env:f.env,request:new Request(PREVIEW+'/admin/erp-data?decisao=independent')})).json()).decisions.find(x=>x.id==='independent');
 const body={action:'evaluate_decision',outcome_status:'approved',feedback_notes:'Nota fixture',id:'independent',fingerprint:row.salesReview.fingerprint,confirmed:true};
 f.sql.exec("CREATE TRIGGER inject_receipt BEFORE INSERT ON administrative_receipts BEGIN SELECT RAISE(ABORT,'fixture_failure'); END;");
 assert.equal((await f.post(erp,'/admin/erp-data',body)).status,503);
 assert.equal(f.sql.prepare("SELECT outcome_status FROM decision_logs WHERE id='independent'").get().outcome_status,'pending');
 f.sql.exec('DROP TRIGGER inject_receipt');
 assert.equal((await f.post(erp,'/admin/erp-data',body)).status,200);
 assert.equal((await f.post(erp,'/admin/erp-data',body)).status,409);
 const [receipt]=f.receipt('erp_sales','independent'),data=validateReceipt(receipt);
 assert.equal(receipt.base_version,row.salesReview.fingerprint);assert.equal(data.before.outcome_status,'pending');assert.equal(data.after.feedback_notes,'Nota fixture');assert.equal(data.after.outcome_status,'approved');
 assert.equal(f.sql.prepare('SELECT count(*) n FROM erp_price_review_audit').get().n,0);
 assert.equal(f.sql.prepare('SELECT count(*) n FROM site_versions').get().n,0);
 assert.equal((await f.post(erp,'/admin/erp-data',{action:'approve_all_pricing'})).status,409);
});

test('C4 activation records the exact confirmed reseller destination and rejects proof change during commit',async t=>{
 const f=await fixture(t);
 const {ensureAffiliateReleaseLinks}=await import('../lib/affiliate-link-guard.js');
 await ensureAffiliateReleaseLinks(f.db);
 const site=await readSite(f.db),p=site.products.find(x=>x.id==='redmi-buds-6-play');
 const listing='https://produto.mercadolivre.com.br/MLB-123456789';
 f.sql.prepare('INSERT INTO affiliate_release_links(scope,key,product_id,snapshot,link,listing,verified_at) VALUES(?,?,?,?,?,?,?)').run('catalog',p.id,p.id,JSON.stringify([p.name,p.category,p.description,p.link]),p.link,listing,Date.now()-1000);
 const c={...campaign(9),target:p.id};assert.ok(await saveCampaign(f.db,c,0));
 const activate=()=>f.post(marketing,'/admin/marketing-data',{campaign:{...c,status:'active'},version:1,confirmed:true});
 f.injectOnce({matches:q=>q.includes('UPDATE marketing_campaigns SET name='),run(){f.sql.prepare('UPDATE affiliate_release_links SET listing=? WHERE key=?').run('https://produto.mercadolivre.com.br/MLB-987654321',p.id);}});
 assert.equal((await activate()).status,409);
 assert.equal(f.sql.prepare('SELECT status FROM marketing_campaigns WHERE id=?').get(c.id).status,'planned');
 assert.equal(f.count(),0);
 f.sql.prepare('UPDATE affiliate_release_links SET listing=? WHERE key=?').run(listing,p.id);
 assert.equal((await activate()).status,200);
 const [r]=f.receipt('campaign',c.id),m=validateReceipt(r);
 assert.equal(m.evidence.destination.url,p.link);assert.equal(m.evidence.destination.listing,listing);
 assert.equal(m.evidence.proof.product_id,p.id);assert.equal(m.evidence.siteRevision,0);
});

test('C4.1 admin partial/ignored receipts rollback exact mutations and reject forged assertion schema',async t=>{
 const f=await fixture(t);
 for(const n of [2,3])assert.ok(await saveCampaign(f.db,campaign(n),0));
 const rows=[{id:id(2),version:1},{id:id(3),version:1}],bulk=()=>f.post(marketing,'/admin/marketing-data',{action:'finish_drafts',rows,confirmed:true});
 const statuses=()=>f.sql.prepare('SELECT status,version FROM marketing_campaigns WHERE id IN (?,?) ORDER BY id').all(id(2),id(3)).map(x=>[x.status,x.version]);
 f.sql.exec(`CREATE TRIGGER inject_receipt BEFORE INSERT ON administrative_receipts WHEN NEW.subject_id='${id(3)}' BEGIN SELECT RAISE(IGNORE); END;`);
 assert.equal((await bulk()).status,503);
 assert.deepEqual(statuses(),[['planned',1],['planned',1]]);assert.equal(f.count(),0);
 assert.equal(f.sql.prepare('SELECT COUNT(*) n FROM transaction_mutation_counts').get().n,0);
 f.sql.exec('DROP TRIGGER inject_receipt; CREATE TRIGGER ignored_assertion BEFORE INSERT ON transaction_invariants BEGIN SELECT RAISE(IGNORE); END;');
 assert.equal((await bulk()).status,503);assert.deepEqual(statuses(),[['planned',1],['planned',1]]);assert.equal(f.count(),0);
 f.sql.exec('DROP TRIGGER ignored_assertion');
 assert.equal((await bulk()).status,200);assert.deepEqual(statuses(),[['finished',2],['finished',2]]);assert.equal(f.count(),2);
 assert.equal((await bulk()).status,409);assert.equal(f.count(),2);
 assert.equal(f.sql.prepare('SELECT COUNT(*) n FROM transaction_mutation_counts').get().n,0);
});
test('C4.1 ignored brand receipt or legacy projection and ignored sales receipt rollback, exact retry remains possible',async t=>{
 const f=await fixture(t);
 const brandCall=()=>f.post(selection,'/admin/brand-selection',brand());
 f.sql.exec("CREATE TRIGGER ignore_admin_receipt BEFORE INSERT ON administrative_receipts BEGIN SELECT RAISE(IGNORE); END;");
 assert.equal((await brandCall()).status,503);
 assert.equal(f.sql.prepare("SELECT status FROM catalog_brand_selection WHERE id='lattafa'").get().status,'candidate');
 assert.equal(f.count(),0);
 f.sql.exec('DROP TRIGGER ignore_admin_receipt; CREATE TRIGGER ignore_projection BEFORE INSERT ON catalog_selection_decisions BEGIN SELECT RAISE(IGNORE); END;');
 assert.equal((await brandCall()).status,503);assert.equal(f.count(),0);
 assert.equal(f.sql.prepare("SELECT status FROM catalog_brand_selection WHERE id='lattafa'").get().status,'candidate');
 f.sql.exec('DROP TRIGGER ignore_projection');
 assert.equal((await brandCall()).status,200);assert.equal(f.count(),1);
 f.sql.prepare("INSERT INTO decision_logs(id,department,outcome_status,decision_json,created_at) VALUES('ignored-sale','sales_meta','pending','{}',datetime('now'))").run();
 const row=(await (await readErp({env:f.env,request:new Request(PREVIEW+'/admin/erp-data?decisao=ignored-sale')})).json()).decisions.find(x=>x.id==='ignored-sale');
 const body={action:'evaluate_decision',outcome_status:'approved',feedback_notes:'Teste',id:'ignored-sale',fingerprint:row.salesReview.fingerprint,confirmed:true};
 f.sql.exec("CREATE TRIGGER ignore_admin_receipt BEFORE INSERT ON administrative_receipts BEGIN SELECT RAISE(IGNORE); END;");
 assert.equal((await f.post(erp,'/admin/erp-data',body)).status,503);
 assert.equal(f.sql.prepare("SELECT outcome_status FROM decision_logs WHERE id='ignored-sale'").get().outcome_status,'pending');
 assert.equal(f.count(),1);
 f.sql.exec('DROP TRIGGER ignore_admin_receipt');
 assert.equal((await f.post(erp,'/admin/erp-data',body)).status,200);
 assert.equal(f.count(),2);
});
