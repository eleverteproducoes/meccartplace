import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {evidenceFixture,PREVIEW} from './c1-evidence-fixture.mjs';
import {onRequestGet as publicLinks} from '../functions/links.js';
import {onRequestGet as publicOffers} from '../functions/api/offers.js';
import {onRequestPost as legacyPrice} from '../functions/admin/offer-history.js';
import {onRequestGet as list,onRequestPost as decide} from '../functions/admin/erp-data.js';
import {stageOfficialObservations,state,run} from '../lib/automation.js';
import {initOAuth,saveOAuth} from '../lib/meli-oauth.js';
import {readSite} from '../lib/site.js';
import {ensureErp,priceStatements} from '../lib/erp.js';
import {ensurePriceReview} from '../lib/erp-price-review.js';
import {verifiedOffers} from '../lib/agent-policy.js';
import {verifiedReleaseOffers} from '../lib/release-facts.js';
import {productIdentitySnapshot,sellerListing} from '../lib/official-price-identity.js';
import {recordPrice} from '../lib/offer-history.js';
const prod='https://meccartplace.pages.dev';
async function fixture(t){
 const sql=new DatabaseSync(':memory:');sql.exec(readFileSync('infra/001-foundation.sql','utf8'));

 class Statement{
  constructor(q,args=[]){this.q=q;this.args=args}
  bind(...args){return new Statement(this.q,args)}
  async first(){return sql.prepare(this.q).get(...this.args)??null}
  async all(){return {results:sql.prepare(this.q).all(...this.args)}}
  async run(){return {meta:{changes:Number(sql.prepare(this.q).run(...this.args).changes)}}}
 }
 const db={prepare:q=>new Statement(q),async batch(items){sql.exec('BEGIN');try{
  const out=[];for(const item of items)out.push(/^\s*SELECT\b/i.test(item.q)?{results:sql.prepare(item.q).all(...item.args)}:{meta:{changes:Number(sql.prepare(item.q).run(...item.args).changes)}});
  sql.exec('COMMIT');return out;
 }catch(e){sql.exec('ROLLBACK');throw e;}}};
 await ensureErp(db);sql.exec(readFileSync('infra/production-erp-price-review.sql','utf8'));sql.exec(readFileSync('infra/015-transaction-invariants-preview.sql','utf8'));
 sql.exec("CREATE TABLE affiliate_release_links(scope TEXT NOT NULL,key TEXT NOT NULL,product_id TEXT NOT NULL,snapshot TEXT NOT NULL,link TEXT NOT NULL,listing TEXT NOT NULL,verified_at INTEGER NOT NULL,PRIMARY KEY(scope,key))");
 t.after(()=>sql.close());return {sql,db};
}
function proof(sql,p,itemId='MLB123456789',sellerId=77,at=Date.now()-1000){
 const snapshot=productIdentitySnapshot(p),listing=sellerListing(itemId);
 sql.prepare("INSERT INTO affiliate_release_links VALUES('catalog',?,?,?,?,?,?) ON CONFLICT(scope,key) DO UPDATE SET snapshot=excluded.snapshot,link=excluded.link,listing=excluded.listing,verified_at=excluded.verified_at").run(p.id,p.id,snapshot,p.link,listing,at);
 return {itemId,catalogId:'MLB987654321',sellerId,listing,productSnapshot:snapshot,siteRevision:sql.prepare('SELECT coalesce(max(revision),0) AS n FROM site_versions').get().n,proofVerifiedAt:at,proofListing:listing};
}
function installIdentity(sql){
 sql.exec(readFileSync('infra/014-official-price-identity-preview.sql','utf8'));
}
test('C3 monitor is only observation: no receipt, wrong link, expiry, replay, alias and new amount fail closed',async t=>{
 const {db,sql}=await fixture(t);
 const env={TRAFFIC_DB:db,MELI_OAUTH_ORIGIN:PREVIEW};
 const site=await readSite(db),[p,second]=site.products.filter(x=>x.visible),now=Date.now()-100;
 const one=proof(sql,p),two=proof(sql,second,'MLB222222222');
 const raw={[p.id]:{price:123.45,link:p.link,identity:one},[second.id]:{price:99.99,link:'https://meli.la/WrongLink',identity:two}};
 const links=new Map([[p.id,p.link],[second.id,second.link]]);
 await state(db);
 const snapshot=(o=raw,at=now)=>sql.prepare("UPDATE automation_state SET status='ok',finished=?,offers=? WHERE id=1").run(at,JSON.stringify(o));
 snapshot();
 const publicAt=async(base=PREVIEW,override=env)=>(await (await publicOffers({request:new Request(base+'/api/offers'),env:override})).json()).offers;
 assert.deepEqual(await publicAt(),{});
 assert.deepEqual(await publicAt('https://abc123.meccartplace.pages.dev',{TRAFFIC_DB:db}),{});
 assert.equal(await stageOfficialObservations(db,raw,links,now),0);
 const migration=readFileSync('infra/007-official-price-review-preview.sql','utf8');
 sql.exec(migration);sql.exec(migration);installIdentity(sql);installIdentity(sql);
 assert.equal(await stageOfficialObservations(db,raw,links,now),1);
 assert.deepEqual(await publicAt(),{});
 assert.doesNotMatch(await (await publicLinks({request:new Request(PREVIEW+'/links'),env})).text(),/123,45/);
 assert.deepEqual(await verifiedReleaseOffers(db,site),[]);
 const obs=sql.prepare('SELECT observation_id,source,reference_url,note FROM offer_price_sources').get();
 assert.equal(obs.source,'official');assert.equal(obs.note,'official-monitor');assert.equal(obs.reference_url,'');
 assert.throws(()=>sql.prepare("UPDATE offer_price_sources SET reference_url=? WHERE observation_id=?").run(p.link,obs.observation_id),/ERP_EXACT_OFFICIAL_OBSERVATION_REQUIRED/);
 assert.throws(()=>sql.prepare("UPDATE decision_logs SET outcome_status='approved' WHERE id=?").run(obs.observation_id),/ERP_HUMAN_APPROVAL_REQUIRED/);
 const session=await evidenceFixture(t,db);
 const listResponse=await session.call(new Request(PREVIEW+'/admin/erp-data'),list);
 assert.equal(listResponse.status,200);
 const row=(await listResponse.json()).decisions.find(r=>r.id===obs.observation_id);
 assert.equal(row.priceReview.eligible,true);
 const body={action:'approve_selected_pricing',confirmed:true,rows:[{id:row.id,fingerprint:row.priceReview.fingerprint}]};
 const approve=()=>session.call(new Request(PREVIEW+'/admin/erp-data',{method:'POST',headers:{Origin:PREVIEW,'Content-Type':'application/json'},body:JSON.stringify(body)}),decide);
 assert.equal((await approve()).status,200);
 assert.deepEqual(await publicAt(),{[p.id]:{link:p.link,price:123.45,checkedAt:now}});
 assert.equal((await verifiedReleaseOffers(db,site)).length,1);
 assert.match(await (await publicLinks({request:new Request(PREVIEW+'/links'),env})).text(),/123,45/);
 assert.equal((await approve()).status,409);
 assert.deepEqual(await publicAt(),{[p.id]:{link:p.link,price:123.45,checkedAt:now}});
 assert.equal(await stageOfficialObservations(db,raw,links,now+50),1);snapshot(raw,now+50);
 assert.deepEqual(await publicAt(),{[p.id]:{link:p.link,price:123.45,checkedAt:now}});
 assert.equal((await verifiedReleaseOffers(db,site))[0].checkedAt,now);
 snapshot({...raw,[p.id]:{...raw[p.id],price:124.45}});
 assert.deepEqual(await publicAt(),{});
 assert.doesNotMatch(await (await publicLinks({request:new Request(PREVIEW+'/links'),env})).text(),/123,45/);
 snapshot(raw,now-3600000);assert.deepEqual(await publicAt(),{});
 snapshot(raw);
 // Legacy production remains unchanged only on explicit production context.
 assert.equal((await publicAt(prod,{TRAFFIC_DB:db,MELI_OAUTH_ORIGIN:prod}))[second.id].link,'https://meli.la/WrongLink');
 const changed={...raw,[p.id]:{...raw[p.id],price:124.45}};
 assert.equal(await stageOfficialObservations(db,changed,links,now+51),1);
 assert.equal(await stageOfficialObservations(db,raw,links,now+52),1);snapshot(raw,now+52);
 assert.deepEqual(await publicAt(),{}); // no resurrection after an intervening changed quote
 assert.doesNotMatch(await (await publicLinks({request:new Request(PREVIEW+'/links'),env})).text(),/123,45/);
});
test('C3 direct price history write denied in Preview and aliases; legacy data remains historical, no fake receipt',async t=>{
 const {db,sql}=await fixture(t),site=await readSite(db),p=site.products.find(p=>p.visible),session=await evidenceFixture(t,db);
 const payload={id:crypto.randomUUID(),source:'manual',referenceUrl:p.link,amount:12345};
 const request=(base,body=payload)=>new Request(base+'/admin/offer-history?product='+p.id,{method:'POST',headers:{Origin:base,'Content-Type':'application/json'},body:JSON.stringify(body)});
 assert.equal((await session.call(request(PREVIEW),legacyPrice)).status,409);
 // Direct handler also fails closed in unclassified aliases.
 assert.equal((await legacyPrice({request:request('https://alias.meccartplace.pages.dev'),env:{TRAFFIC_DB:db}})).status,409);
 await ensureErp(db);
 assert.equal(sql.prepare('SELECT count(*) AS n FROM offer_price_history').get().n,0);
 const alt={...payload,id:crypto.randomUUID(),referenceUrl:'https://www.magazinevoce.com.br/Fixture',source:'magalu'};
 assert.equal((await session.call(request(PREVIEW,alt),legacyPrice)).status,200);
 assert.equal(sql.prepare('SELECT count(*) AS n FROM erp_price_review_audit').get().n,0);
 assert.deepEqual(await verifiedOffers(db,site,Date.now(),await state(db)),[]);
 await recordPrice(db,p,payload); // historical fixture, not an approved observation.
 const protectedData=await (await publicOffers({request:new Request(PREVIEW+'/api/offers'),env:{TRAFFIC_DB:db}})).json();
 assert.equal(protectedData.radar?.[p.id],undefined);
 assert.doesNotMatch(await (await publicLinks({request:new Request(PREVIEW+'/links'),env:{TRAFFIC_DB:db}})).text(),/123,45/);
 assert.equal(sql.prepare('SELECT count(*) AS n FROM offer_price_history').get().n,2);
 assert.equal(sql.prepare('SELECT count(*) AS n FROM erp_price_review_audit').get().n,0);
 const canonical=await legacyPrice({request:request(prod),env:{TRAFFIC_DB:db,MELI_OAUTH_ORIGIN:prod}});
 assert.equal(canonical.status,200);
});

test('C3 actual monitor executor stages observations via successful lease; stale executor cannot add a new batch',async t=>{
 const {db,sql}=await fixture(t);
 sql.exec(readFileSync('infra/007-official-price-review-preview.sql','utf8'));installIdentity(sql);
 const [p]=(await readSite(db)).products.filter(x=>x.visible);
 const identity=proof(sql,p);
 const env={TRAFFIC_DB:db,MELI_OAUTH_ORIGIN:PREVIEW,MELI_CLIENT_ID:'123456',MELI_CLIENT_SECRET:'fixture-secret',MELI_TOKEN_KEY:'A'.repeat(43),MELI_EXPECTED_USER_ID:'77',
  MELI_AFFILIATE_OFFERS:JSON.stringify({[p.id]:{catalogId:'MLB987654321',offers:[{itemId:'MLB123456789',link:p.link}]}})};
 await initOAuth(db);
 await saveOAuth(env,{access_token:'fixture-local-token',refresh_token:'fixture-refresh',user_id:'77',scope:'read offline_access',expires:Date.now()+3600000});
 const responses={
  '/items/MLB123456789':{id:'MLB123456789',catalog_product_id:'MLB987654321',status:'active',condition:'new',available_quantity:1,seller_id:77},
  '/users/77':{seller_reputation:{level_id:'3_yellow'}},
  '/items/MLB123456789/sale_price?context=channel_marketplace':{amount:55,currency_id:'BRL'}
 };
 const fetchMock=t.mock.method(globalThis,'fetch',async(url,options)=>{
  const u=new URL(url);assert.equal(u.origin,'https://api.mercadolibre.com');
  assert.equal(options.headers.Authorization,'Bearer fixture-local-token');
  assert.ok(Object.hasOwn(responses,u.pathname+u.search));return Response.json(responses[u.pathname+u.search]);
 });
 assert.equal(await run(env),true);
 assert.equal(fetchMock.mock.callCount(),3);
 const result=await state(db);assert.equal(result.status,'ok');
 assert.equal(sql.prepare("SELECT count(*) AS n FROM offer_price_sources WHERE note=? AND reference_url=''").get('official-monitor').n,1);
 assert.equal(sql.prepare("SELECT count(*) AS n FROM decision_logs WHERE outcome_status='pending'").get().n,1);
 assert.equal(sql.prepare('SELECT count(*) AS n FROM erp_price_review_audit').get().n,0);
 assert.equal(await stageOfficialObservations(db,{[p.id]:{price:56,link:p.link,identity}},new Map([[p.id,p.link]]),result.finished,result.started-1),0);
 assert.equal(sql.prepare('SELECT count(*) AS n FROM offer_price_sources').get().n,1);
 // Explicit variation ambiguity is retained as observation only and invalidates
 // an already pending listing-wide quote, even at the same amount.
 const session=await evidenceFixture(t,db);
 const response=await session.call(new Request(PREVIEW+'/admin/erp-data'),list);
 const pending=(await response.json()).decisions.find(r=>r.priceReview?.eligible);
 assert.ok(pending);
 responses['/items/MLB123456789'].variations=[{id:111},{id:222}];
 await new Promise(resolve=>setTimeout(resolve,5));
 assert.equal(await run(env),true);
 assert.equal(JSON.parse((await state(db)).offers)[p.id].identity.ambiguousVariation,true);
 assert.equal(sql.prepare('SELECT qualified FROM official_price_identities ORDER BY checked_at DESC LIMIT 1').get().qualified,0);
 assert.equal(sql.prepare('SELECT count(*) AS n FROM offer_price_sources').get().n,1);
 const approval=await session.call(new Request(PREVIEW+'/admin/erp-data',{method:'POST',headers:{Origin:PREVIEW,'Content-Type':'application/json'},body:JSON.stringify({action:'approve_selected_pricing',confirmed:true,rows:[{id:pending.id,fingerprint:pending.priceReview.fingerprint}]})}),decide);
 assert.equal(approval.status,409);
 assert.equal(sql.prepare('SELECT count(*) AS n FROM erp_price_review_audit').get().n,0);
 const legacy=await run({...env,MELI_OAUTH_ORIGIN:prod});assert.equal(legacy,true);
 assert.equal(JSON.parse((await state(db)).offers)[p.id].price,55);
 assert.equal(JSON.parse((await state(db)).offers)[p.id].identity,undefined);
});

test('C3 official staging continues after one atomic product failure without approving later entries',async t=>{
 const {db,sql}=await fixture(t);
 sql.exec(readFileSync('infra/007-official-price-review-preview.sql','utf8'));installIdentity(sql);
 const products=(await readSite(db)).products.filter(p=>p.visible).slice(0,2),[first,second]=products;
 sql.exec(`CREATE TRIGGER fixture_fail BEFORE INSERT ON offer_price_history WHEN NEW.product_id='${first.id}' BEGIN SELECT RAISE(ABORT,'fixture failure'); END`);
 const offers=Object.fromEntries(products.map((p,index)=>[p.id,{price:120,link:p.link,identity:proof(sql,p,index?'MLB222222222':'MLB111111111')}]));
 assert.equal(await stageOfficialObservations(db,offers,new Map(products.map(p=>[p.id,p.link])),Date.now()),1);
 assert.deepEqual(sql.prepare('SELECT product_id FROM offer_price_history').all().map(x=>x.product_id),[second.id]);
 assert.equal(sql.prepare("SELECT count(*) AS n FROM decision_logs WHERE outcome_status='pending'").get().n,1);
 assert.equal(sql.prepare('SELECT count(*) AS n FROM erp_price_review_audit').get().n,0);
});

test('C4.1 same affiliate short link changes seller/variant: old official receipt never releases or approves the new identity',async t=>{
 const {db,sql}=await fixture(t);
 sql.exec(readFileSync('infra/007-official-price-review-preview.sql','utf8'));installIdentity(sql);
 const site=await readSite(db),p=site.products.find(x=>x.visible),now=Date.now()-10000;
 const env={TRAFFIC_DB:db,MELI_OAUTH_ORIGIN:PREVIEW},links=new Map([[p.id,p.link]]);
 const session=await evidenceFixture(t,db);
 const getHealth=await import('../functions/admin/collection-health.js');
 const {receiptBoundOfficialOffers}=await import('../lib/price-publication-receipts.js');
 const api=async()=>(await (await publicOffers({request:new Request(PREVIEW+'/api/offers'),env})).json());
 const page=()=>publicLinks({request:new Request(PREVIEW+'/links'),env}).then(r=>r.text());
 const rows=async()=>{const r=await session.call(new Request(PREVIEW+'/admin/erp-data'),list);assert.equal(r.status,200);return (await r.json()).decisions;};
 const approve=row=>session.call(new Request(PREVIEW+'/admin/erp-data',{method:'POST',headers:{Origin:PREVIEW,'Content-Type':'application/json'},body:JSON.stringify({action:'approve_selected_pricing',confirmed:true,rows:[{id:row.id,fingerprint:row.priceReview.fingerprint}]})}),decide);
 const snapshot=async(identity,at)=>{
  const offers={[p.id]:{price:123.45,link:p.link,identity}};
  await state(db);sql.prepare("UPDATE automation_state SET status='ok',finished=?,offers=? WHERE id=1").run(at,JSON.stringify(offers));
  return {offers,count:await stageOfficialObservations(db,offers,links,at)};
 };
 const initial=proof(sql,p,'MLB123456789',77,now-1000);
 const good=await snapshot(initial,now);assert.equal(good.count,1);
 const first=(await rows()).find(r=>r.outcome_status==='pending');assert.equal(first.priceReview.eligible,true);assert.equal((await approve(first)).status,200);
 assert.equal((await api()).offers[p.id].checkedAt,now);assert.match(await page(),/123,45/);
 assert.equal((await verifiedReleaseOffers(db,site))[0].checkedAt,now);
 const observed={[p.id]:{...good.offers[p.id],checkedAt:now}};
 assert.equal((await receiptBoundOfficialOffers(db,observed,site.products,now+3600000-1))[p.id].checkedAt,now);
 assert.deepEqual(await receiptBoundOfficialOffers(db,observed,site.products,now+3600000),{});
 await snapshot(initial,now+1);
 const next=(await rows()).find(r=>r.outcome_status==='pending');assert.equal(next.priceReview.eligible,true);
 const mismatch={...initial,itemId:'MLB222222222',sellerId:88,listing:sellerListing('MLB222222222')};
 assert.equal((await snapshot(mismatch,now+2)).count,0);
 assert.equal((await rows()).find(r=>r.id===next.id).priceReview.eligible,false);
 assert.equal((await approve(next)).status,409);assert.equal((await api()).offers[p.id],undefined);
 assert.equal((await api()).radar?.[p.id],undefined);assert.doesNotMatch(await page(),/123,45/);
 assert.deepEqual(await verifiedReleaseOffers(db,site),[]);
 assert.equal((await verifiedOffers(db,site,Date.now(),await state(db))).find(o=>o.product.id===p.id),undefined,'raw official cannot return through legacy manual-history fallback');
 const health=(await (await getHealth.onRequestGet({env,request:new Request(PREVIEW+'/admin/collection-health')})).json()).items.find(x=>x.id===p.id);
 assert.equal(health.checkedAt,null,'unqualified seller change does not refresh or preserve obsolete valid clock');
 assert.equal(health.lastError,'identidade_oficial_nao_confirmada');
 // An old proof is not resurrected by the same amount returning.
 assert.equal((await snapshot(initial,now+3)).count,1);
 assert.equal((await api()).offers[p.id],undefined);
 const second=proof(sql,p,'MLB222222222',88,now+4);
 assert.equal((await snapshot(second,now+5)).count,1);
 const pending=(await rows()).find(r=>r.official_identity?.includes('MLB222222222')&&r.outcome_status==='pending');
 assert.equal(pending.priceReview.eligible,true);assert.equal((await approve(pending)).status,200);
 assert.equal((await api()).offers[p.id].checkedAt,now+5);
 // Same product ID and short URL, but variant changed in product copy.
 // Unrelated SEO version preserves approved product identity.
 sql.prepare('INSERT INTO site_versions(revision,content) VALUES(1,?)').run(JSON.stringify({fields:{...site.fields,title:'SEO alterado'},products:site.products}));
 assert.equal((await api()).offers[p.id].checkedAt,now+5);
 const changed={...p,name:p.name+' variante diferente'};
 sql.prepare('INSERT INTO site_versions(revision,content) VALUES(2,?)').run(JSON.stringify({fields:site.fields,products:site.products.map(x=>x.id===p.id?changed:x)}));
 assert.equal((await api()).offers[p.id],undefined);assert.doesNotMatch(await page(),/123,45/);
 assert.deepEqual(await verifiedReleaseOffers(db,await readSite(db)),[]);
 sql.prepare('INSERT INTO site_versions(revision,content) VALUES(3,?)').run(JSON.stringify({fields:site.fields,products:site.products}));
 assert.equal((await api()).offers[p.id],undefined,'reverting variant does not resurrect prior evidence');
 assert.doesNotMatch(await page(),/123,45/);
 assert.equal((await snapshot(second,now+6)).count,0);
 sql.prepare('INSERT INTO site_versions(revision,content) VALUES(4,?)').run(JSON.stringify({fields:site.fields,products:site.products.map(x=>x.id===p.id?changed:x)}));
 const variantProof=proof(sql,changed,'MLB222222222',88,now+7);
 assert.equal((await snapshot(variantProof,now+8)).count,1);
 const final=(await rows()).find(r=>r.obs_time===now+8);
 assert.equal(final.priceReview.eligible,true);assert.equal((await approve(final)).status,200);
 assert.equal((await api()).offers[p.id].checkedAt,now+8);
});

test('C4.1 quote eligible at request snapshot but expired at database commit is rejected',async t=>{
 const {db,sql}=await fixture(t);sql.exec(readFileSync('infra/007-official-price-review-preview.sql','utf8'));installIdentity(sql);
 const {priceReviewRows,decidePriceSelection}=await import('../lib/erp-price-review.js');
 const site=await readSite(db),p=site.products.find(x=>x.visible),requestNow=Date.now()-5000,checkedAt=requestNow-3600000+1000;
 const identity=proof(sql,p,'MLB123456789',77,checkedAt-1000),offers={[p.id]:{price:80,link:p.link,identity}};
 await state(db);sql.prepare("UPDATE automation_state SET status='ok',finished=?,offers=? WHERE id=1").run(checkedAt,JSON.stringify(offers));
 assert.equal(await stageOfficialObservations(db,offers,new Map([[p.id,p.link]]),checkedAt),1);
 const pending=(await priceReviewRows(db,site,requestNow,null,{requireOfficialIdentity:true})).find(r=>r.priceReview?.eligible);
 assert.ok(pending,'quote was eligible when request began');
 const out=await decidePriceSelection(db,[{id:pending.id,fingerprint:pending.priceReview.fingerprint}],{actor:'admin-session:'+'a'.repeat(64),now:requestNow,requireOfficialIdentity:true});
 assert.equal(out.status,409,'database clock invalidates quote before approval commits');
 assert.equal(sql.prepare('SELECT COUNT(*) n FROM erp_price_review_audit').get().n,0);
 assert.equal(sql.prepare('SELECT outcome_status FROM decision_logs WHERE id=?').get(pending.id).outcome_status,'pending');
});
