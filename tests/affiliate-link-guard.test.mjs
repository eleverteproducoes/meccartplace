import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { ensureBrandSelection } from '../lib/brand-selection.js';
import { ensureMarketing } from '../lib/marketing.js';
import { ensureShopeeLinks } from '../lib/shopee-links.js';
import { confirmReleaseLink, releaseSettings, releaseDestination, guardedCampaign, guardedCreative, canonicalMercadoLivreListing, verifiedMercadoLivreInput, LINK_GUARD_PREVIEW } from '../lib/affiliate-link-guard.js';
import { onRequestPost as marketing } from '../functions/admin/marketing-data.js';
import { onRequestPost as release, onRequestGet as getRelease } from '../functions/admin/affiliate-link-guard.js';
import { evidenceFixture } from './c1-evidence-fixture.mjs';
const live=Date.now();
const product={id:'lattafa-asad',name:'Asad 100 ml',category:'Perfume',description:'EDP tradicional 100 ml',link:'https://meli.la/test123',visible:true};
const campaignId='c-8b7e73f832d7fee5099a3cc6', listing='https://produto.mercadolivre.com.br/MLB-123456789-asad';
const ml={scope:'catalog',productId:product.id,link:product.link,listing,confirmed:true};
const sh={scope:'shopee',productId:product.id,campaignId,link:'https://s.shopee.com.br/TestLink123',listing:'https://shopee.com.br/product/123/456',confirmed:true};
async function fixture(audited=false){
 const sql=new DatabaseSync(':memory:');
 let batchTail=Promise.resolve();
 const db={
  prepare(query){let p=[];const o={bind(...a){p=a;return o;},
   async run(){return {meta:{changes:Number(sql.prepare(query).run(...p).changes)}};},async first(){return sql.prepare(query).get(...p);},
   async all(){return /^\s*(SELECT|WITH)\b/i.test(query)?{results:sql.prepare(query).all(...p)}:o.run();}};return o;},
  async batch(s){const job=batchTail.then(async()=>{const out=[];sql.exec('BEGIN');try{for(const x of s)out.push(await x.all());sql.exec('COMMIT');return out;}catch(e){sql.exec('ROLLBACK');throw e;}});batchTail=job.catch(()=>{});return job;}
 };
 await ensureMarketing(db);
 await ensureShopeeLinks(db);
 sql.exec('CREATE TABLE site_versions (revision INTEGER PRIMARY KEY,content TEXT)');
 const version=p=>sql.prepare('INSERT INTO site_versions(content) VALUES (?)').run(JSON.stringify({products:[p],fields:{}}));
 version(product);
 await ensureBrandSelection(db);
 sql.exec(readFileSync('infra/011-administrative-receipts-preview.sql','utf8'));sql.exec(readFileSync('infra/015-transaction-invariants-preview.sql','utf8'));
 sql.exec("UPDATE catalog_brand_selection SET status='approved' WHERE id='lattafa';UPDATE catalog_product_selection SET status='approved',brand_version=1 WHERE id='lattafa-asad'");
 const c={id:campaignId,target:product.id,status:'planned',name:'Editorial Asad',channel:'instagram',medium:'social',date:'2026-12-14',caption:'Publicidade | Link de afiliado.'};
 sql.prepare('INSERT INTO marketing_campaigns VALUES (?,?,?,?,?,?,?,?,?,?,?)').run(c.id,c.name,c.channel,c.medium,c.status,c.date,c.caption,c.target,live,live,1);
 if(audited){await releaseSettings(db);sql.exec(readFileSync('infra/010-human-link-audit-preview.sql','utf8'));}
 return {sql,db,version,c};
}
const observed=async (db,input)=>{
 const rows=await releaseSettings(db);
 const row=input.scope==='shopee'?rows.shopee.find(r=>r.id===input.campaignId):rows.products.find(r=>r.id===input.productId);
 return {...input,observation:row?.observation};
};
const confirm=async(db,input)=>confirmReleaseLink(db,await observed(db,input));
const request=(path,payload,origin=LINK_GUARD_PREVIEW)=>{
 const body=JSON.stringify(payload);
 return new Request(origin+path,{method:'POST',headers:{Origin:origin,'Content-Type':'application/json','Content-Length':String(Buffer.byteLength(body))},body});
};
test('direct links require same Mercado Livre listing and affiliate marker; spoofed domains fail',()=>{
 assert.equal(verifiedMercadoLivreInput(ml.link,listing),true);
 assert.equal(verifiedMercadoLivreInput('https://meli.la.invalid/TestLink',listing),false);
 assert.equal(verifiedMercadoLivreInput(listing,listing),false);
 assert.equal(verifiedMercadoLivreInput(listing+'?matt_tool=123',listing),true);
 assert.equal(verifiedMercadoLivreInput(listing+'?matt_tool=123',listing.replace('123456789','987654321')),false);
});
test('blocks release and activation without verification, then permits exact checked link only',async t=>{
 const {db,version,c}=await fixture(), env={TRAFFIC_DB:db};
 const session=await evidenceFixture(t,db);
 const activate=()=>session.call(request('/admin/marketing-data',{campaign:{...c,status:'active'},version:1,confirmed:true}),marketing);
 assert.equal((await marketing({env,request:request('/admin/marketing-data',{campaign:{...c,status:'active'},version:1,confirmed:true}),data:{humanDecisionActor:'admin-session:'+'a'.repeat(64),humanDecisionGrant:{}}})).status,403);
 assert.equal((await activate()).status,409);
 assert.equal((await release({env,request:request('/admin/affiliate-link-guard',{action:'campaign',id:campaignId})})).status,409);
 assert.equal(await confirm(db,{...ml,confirmed:false}),false);
 assert.equal(await confirm(db,ml),true);
 const ready=await release({env,request:request('/admin/affiliate-link-guard',{action:'campaign',id:campaignId})});
 assert.deepEqual(await ready.json(),{url:ml.link,caption:c.caption});
 assert.equal((await activate()).status,200);
 assert.equal(await releaseDestination(db,{productId:product.id,now:live+31*86400000}),null);
 version({...product,description:'Agora a variante é de 25 ml'});
 assert.equal(await guardedCampaign(db,LINK_GUARD_PREVIEW,campaignId),null);
});
test('Shopee job blocks fallback; only exact ready link works and other merchant copy fails',async()=>{
 const {db,sql}=await fixture();
 await confirm(db,ml);
 sql.prepare('INSERT INTO shopee_link_jobs VALUES (?,?,?,?,?,?,?,?)').run(campaignId,product.id,sh.listing,'test','', 'queued',live,live);
 assert.equal(await guardedCampaign(db,LINK_GUARD_PREVIEW,campaignId),null);
 assert.equal(await confirm(db,sh),false);
 sql.prepare("UPDATE shopee_link_jobs SET state='generated',short_url=?").run(sh.link);
 assert.equal(await confirm(db,{...sh,link:'https://s.shopee.com.br/OutroLink'}),false);
 assert.equal(await guardedCampaign(db,LINK_GUARD_PREVIEW,campaignId),null);
 assert.equal(await confirm(db,sh),true);
 assert.equal((await guardedCampaign(db,LINK_GUARD_PREVIEW,campaignId)).url,sh.link);
 const creative={campaign_id:campaignId,product_id:product.id,reelScript:{affiliateLink:ml.link},caption:'Confira no Mercado Livre.'};
 assert.equal(await guardedCreative(db,creative),null);
 sql.exec("UPDATE marketing_campaigns SET caption='Confira no Mercado Livre.'");
 assert.equal(await guardedCampaign(db,LINK_GUARD_PREVIEW,campaignId),null);
});
test('confirma Shopee pelo anúncio canônico, avisa se escolheu a vitrine errada e não libera campanha',async t=>{
 const {db,sql}=await fixture(true), env={TRAFFIC_DB:db};
 const session=await evidenceFixture(t,db);
 const verify=async input=>session.call(request('/admin/affiliate-link-guard',{action:'verify',...await observed(db,input)}),release);
 assert.equal((await release({env,request:request('/admin/affiliate-link-guard',{action:'verify',...ml}),data:{humanDecisionActor:'admin-session:'+'a'.repeat(64),humanDecisionGrant:{}}})).status,403);
 const wrong=await verify({...ml,listing:sh.listing});
 assert.equal(wrong.status,400);assert.equal((await wrong.json()).code,'wrong_partner');
 const noJob=await verify(sh);
 assert.equal(noJob.status,409);assert.equal((await noJob.json()).code,'shopee_pending');
 sql.prepare('INSERT INTO shopee_link_jobs VALUES (?,?,?,?,?,?,?,?)').run(campaignId,product.id,sh.listing,'test',sh.link,'manual',live,live);
 const other=await verify({...sh,listing:'https://shopee.com.br/product/124/456'});
 assert.equal(other.status,400);assert.equal((await other.json()).code,'listing_changed');
 const ok=await verify({...sh,listing:'https://www.shopee.com.br/Asad-i.123.456?tracking=old'});
 assert.equal(ok.status,200);assert.equal((await ok.json()).shopee.find(row=>row.id===campaignId).confirmed,true);
 assert.equal(sql.prepare('SELECT status FROM marketing_campaigns WHERE id=?').get(campaignId).status,'planned');
});

test('MLBU copy identifies the seller item by wid, not the store catalog or deal ID',async t=>{
 const up='https://www.mercadolivre.com.br/asad-100ml/up/MLBU3063059862?pdp_filters=deal%3AMLB1578289-1#polycard_client=affiliates&wid=MLB3998743869&sid=affiliates';
 const direct='https://produto.mercadolivre.com.br/MLB-3998743869';
 assert.equal(canonicalMercadoLivreListing(up),direct);
 assert.equal(canonicalMercadoLivreListing(up.split('#')[0]),'');
 assert.equal(canonicalMercadoLivreListing(up.replace('www.mercadolivre.com.br','www.mercadolivre.com.br.invalid')),'');
 assert.equal(canonicalMercadoLivreListing(up+'&wid=MLB987654321'),'');
 assert.equal(canonicalMercadoLivreListing(up.replace('#','&wid=MLB987654321#')),'');
 assert.equal(canonicalMercadoLivreListing(direct+'#wid=MLB987654321'),'');
 assert.equal(canonicalMercadoLivreListing('https://www.mercadolivre.com.br/social/campaign#wid=MLB3998743869'),'');
 assert.equal(verifiedMercadoLivreInput(direct+'?matt_tool=999',up),true);
 const {db,sql}=await fixture(true);
 const session=await evidenceFixture(t,db);
 const response=await session.call(request('/admin/affiliate-link-guard',{action:'verify',...await observed(db,ml),listing:up}),release);
 assert.equal(response.status,200);
 assert.equal((await response.json()).products.find(x=>x.id===product.id).confirmed,true);
 assert.equal(sql.prepare('SELECT listing FROM affiliate_release_links').get().listing,direct);
});

test('signed GET snapshot is mandatory and consumed, catalog version changes and concurrent writes reject stale observations',async t=>{
 const {db,sql,version}=await fixture(true);
 const session=await evidenceFixture(t,db);
 const get=async()=>{const r=await session.call(new Request(LINK_GUARD_PREVIEW+'/admin/affiliate-link-guard'),getRelease);assert.equal(r.status,200);return (await r.json()).products.find(x=>x.id===product.id);};
 const post=body=>session.call(request('/admin/affiliate-link-guard',{action:'verify',...ml,...body}),release);
 assert.equal((await post({})).status,409);
 const before=await get();
 assert.match(before.observation,/^[a-f0-9]{64}$/);
 version({...product,description:'Variante alterada'});
 assert.equal((await post({observation:before.observation})).status,409);
 const current=await get();
 const results=await Promise.all([post({observation:current.observation}),post({observation:current.observation})]);
 assert.deepEqual(results.map(r=>r.status).sort(),[200,409]);
 const saved=sql.prepare('SELECT * FROM affiliate_release_links').get();
 assert.equal((await post({observation:current.observation})).status,409);
 assert.deepEqual(sql.prepare('SELECT * FROM affiliate_release_links').get(),saved);
 await new Promise(r=>setTimeout(r,2));
 const reopened=await get();
 assert.notEqual(reopened.observation,current.observation);
 assert.equal((await post({observation:reopened.observation})).status,200);
 assert.ok(sql.prepare('SELECT verified_at FROM affiliate_release_links').get().verified_at>saved.verified_at);
});
test('Shopee snapshot covers campaign version, job update and proof database CAS',async t=>{
 const {db,sql}=await fixture(true),session=await evidenceFixture(t,db);
 sql.prepare('INSERT INTO shopee_link_jobs VALUES (?,?,?,?,?,?,?,?)').run(campaignId,product.id,sh.listing,'test',sh.link,'manual',live,live);
 const post=body=>session.call(request('/admin/affiliate-link-guard',{action:'verify',...body}),release);
 const old=await observed(db,sh);
 sql.exec("UPDATE marketing_campaigns SET version=version+1,name='Nova campanha'");
 assert.equal((await post(old)).status,409);
 const latest=await observed(db,sh);
 sql.exec('UPDATE shopee_link_jobs SET updated_at=updated_at+1');
 assert.equal((await post(latest)).status,409);
 const good=await observed(db,sh);
 const race=await Promise.all([post(good),post(good)]);
 assert.deepEqual(race.map(r=>r.status).sort(),[200,409]);
 const saved=sql.prepare('SELECT * FROM affiliate_release_links').get();
 assert.equal((await post(good)).status,409);
 assert.deepEqual(sql.prepare('SELECT * FROM affiliate_release_links').get(),saved);
});
test('database comparison rejects changes after the server revalidates the observed hash',async t=>{
 const {db,sql,version}=await fixture(true);
 const session=await evidenceFixture(t,db);
 const body=await observed(db,ml);
 const prepare=db.prepare.bind(db);
 let hit=false;
 db.prepare=query=>{
  const statement=prepare(query);
  if(query.startsWith('INSERT INTO human_link_receipts(')){
   const run=statement.run.bind(statement);
   statement.run=async()=>{
    hit=true;version({...product,description:'Mudança concorrente posterior à validação'});
    return run();
   };
  }
  return statement;
 };
 assert.equal((await session.call(request('/admin/affiliate-link-guard',{action:'verify',...body}),release)).status,409);
 assert.equal(hit,true);assert.equal(sql.prepare('SELECT count(*) AS n FROM affiliate_release_links').get().n,0);
});
test('a new observation cannot reuse a same-millisecond verification stamp',async()=>{
 const {db,sql}=await fixture(),now=Date.now();
 const first=await observed(db,ml);
 assert.equal(await confirmReleaseLink(db,first,{now}),true);
 const saved=sql.prepare('SELECT * FROM affiliate_release_links').get();
 const next=await observed(db,ml);
 assert.notEqual(next.observation,first.observation);
 assert.equal(await confirmReleaseLink(db,first,{now}),false);
 assert.equal(await confirmReleaseLink(db,next,{now}),false);
 assert.deepEqual(sql.prepare('SELECT * FROM affiliate_release_links').get(),saved);
 assert.equal(await confirmReleaseLink(db,next,{now:now+1}),true);
});
test('CAS also rejects an abnormal edit to content without changing its revision',async t=>{
 const {db,sql}=await fixture(),session=await evidenceFixture(t,db);
 const body=await observed(db,ml),prepare=db.prepare.bind(db);
 db.prepare=query=>{
  const statement=prepare(query);
  if(query.startsWith('INSERT INTO affiliate_release_links(scope,key,product_id,snapshot,link,listing,verified_at)')){
   const run=statement.run.bind(statement);
   statement.run=async()=>{
    sql.prepare('UPDATE site_versions SET content=? WHERE revision=1').run(JSON.stringify({products:[{...product,description:'Editada sem versão'}],fields:{}}));
    return run();
   };
  }
  return statement;
 };
 assert.equal((await session.call(request('/admin/affiliate-link-guard',{action:'verify',...body}),release)).status,409);
 assert.equal(sql.prepare('SELECT count(*) AS n FROM affiliate_release_links').get().n,0);
});
test('C4 audit preserves legacy proof and requires exact signed atomic receipt; injected failure rolls back both',async t=>{
 const {db,sql}=await fixture();
 const session=await evidenceFixture(t,db);
 const post=input=>session.call(request('/admin/affiliate-link-guard',{action:'verify',...input}),release);
 const legacy=await observed(db,ml);
 assert.equal((await post(legacy)).status,409,'migration missing fails closed on Preview');
 assert.equal(await confirmReleaseLink(db,legacy),true,'legacy fixture before installing the guard');
 const old=sql.prepare('SELECT * FROM affiliate_release_links').get();
 const migration=readFileSync('infra/010-human-link-audit-preview.sql','utf8');
 sql.exec(migration);sql.exec(migration);
 assert.deepEqual(sql.prepare('SELECT * FROM affiliate_release_links').get(),old);
 assert.equal(sql.prepare('SELECT count(*) AS n FROM human_link_receipts').get().n,0);
 const before=await releaseSettings(db);assert.equal(before.auditReady,true);
 assert.equal(before.products[0].confirmed,true);assert.equal(before.products[0].receipt,null);
 assert.throws(()=>sql.prepare('UPDATE affiliate_release_links SET verified_at=?').run(Date.now()+100),/HUMAN_LINK_RECEIPT_REQUIRED/);
 assert.throws(()=>sql.exec('DELETE FROM affiliate_release_links'),/HUMAN_LINK_RECEIPT_REQUIRED/);
 assert.throws(()=>sql.prepare('INSERT INTO affiliate_release_links VALUES(?,?,?,?,?,?,?)').run('catalog','new','new','[]','https://meli.la/Other','https://produto.mercadolivre.com.br/MLB-123456789',Date.now()),/HUMAN_LINK_RECEIPT_REQUIRED/);
 const token=await observed(db,ml);
 assert.equal(await confirmReleaseLink(db,token),false,'internal caller cannot skip actor once migration exists');
 sql.exec("CREATE TRIGGER fixture_proof_failure BEFORE UPDATE ON affiliate_release_links BEGIN SELECT RAISE(ABORT,'fixture failure'); END");
 assert.equal((await post(token)).status,503);
 assert.equal(sql.prepare('SELECT count(*) AS n FROM human_link_receipts').get().n,0);
 assert.deepEqual(sql.prepare('SELECT * FROM affiliate_release_links').get(),old);
 sql.exec('DROP TRIGGER fixture_proof_failure');
 sql.exec("CREATE TRIGGER fixture_silent_proof BEFORE UPDATE ON affiliate_release_links BEGIN SELECT RAISE(IGNORE); END");
 assert.equal((await post(token)).status,503);
 assert.equal(sql.prepare('SELECT count(*) AS n FROM human_link_receipts').get().n,0);
 assert.deepEqual(sql.prepare('SELECT * FROM affiliate_release_links').get(),old);
 sql.exec('DROP TRIGGER fixture_silent_proof');
 const response=await post(token);assert.equal(response.status,200);
 const row=sql.prepare('SELECT * FROM human_link_receipts').get();
 const newProof=sql.prepare('SELECT * FROM affiliate_release_links').get();
 assert.match(row.actor,/^admin-session:[a-f0-9]{64}$/);assert.equal(row.method,'marketing');
 assert.equal(row.observation,token.observation);assert.equal(row.site_revision,1);
 assert.equal(row.link,newProof.link);assert.equal(row.listing,newProof.listing);
 assert.equal(row.snapshot,newProof.snapshot);assert.equal(row.verified_at,newProof.verified_at);
 assert.equal(Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(row.observed_json))).toString('hex'),row.observation);
 const out=await response.json(),rendered=out.products.find(p=>p.id===product.id);
 assert.equal(out.receiptHistory.length,1);assert.equal(out.receiptHistory[0].id,row.id);assert.equal(Object.hasOwn(out.receiptHistory[0],'observed_json'),false);
 assert.equal(rendered.receipt.id,row.id);assert.equal(rendered.receipt.actor,row.actor);
 assert.equal((await post(token)).status,409);
 assert.deepEqual(sql.prepare('SELECT * FROM affiliate_release_links').get(),newProof);
 for(const statement of ['UPDATE human_link_receipts SET actor=actor','DELETE FROM human_link_receipts','INSERT OR REPLACE INTO human_link_receipts SELECT * FROM human_link_receipts']){
  assert.throws(()=>sql.exec(statement),/HUMAN_LINK_RECEIPT_IMMUTABLE/);
 }
 assert.equal(sql.prepare('SELECT count(*) AS n FROM human_link_receipts').get().n,1);
 assert.equal(sql.prepare('PRAGMA integrity_check').get().integrity_check,'ok');
});
