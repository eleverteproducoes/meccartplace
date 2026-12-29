import test from 'node:test';
import { appendHumanProposalReceipt } from '../lib/publication-human.js';
import { tickAutomaticVitrine,ensureAutomaticPublication } from '../lib/automatic-publication.js';
import assert from 'node:assert/strict';
import { timingSafeEqual } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { onRequest as auth } from '../functions/admin/_middleware.js';
import { onRequestPost as release } from '../functions/admin/review-publication.js';
import { onRequestPost as handoff } from '../functions/admin/publication-handoff.js';
import { onRequestPost as studio } from '../functions/admin/team-data.js';
import { onRequestPost as oneClick } from '../functions/admin/instagram-one-click.js';
import { ensureTeam, saveManualCreative } from '../lib/ai-team.js';
import { readSite } from '../lib/site.js';
import { ensureMedia } from '../lib/media.js';
import { ensureMarketing, saveCampaign } from '../lib/marketing.js';
import { confirmReleaseLink, releaseSettings, LINK_GUARD_PREVIEW as origin } from '../lib/affiliate-link-guard.js';
import { publicationFingerprint } from '../lib/review-publication.js';
import { reviewCampaignId } from '../lib/review-publication-choice.js';
import { today } from '../assets/finance-model.js';
import { ensureSocialSendLock } from '../lib/social-send-lock.js';

const fakeActor='admin-session:'+'a'.repeat(64);
function fixture(t){
 const sql=new DatabaseSync(':memory:');sql.exec(readFileSync('infra/001-foundation.sql','utf8'));sql.exec(readFileSync('infra/006-publication-human-preview.sql','utf8'));sql.exec(readFileSync('infra/006-publication-human-preview.sql','utf8'));sql.exec(readFileSync('infra/012-publication-action-receipts-preview.sql','utf8'));sql.exec(readFileSync('infra/015-transaction-invariants-preview.sql','utf8'));sql.exec(readFileSync('infra/016-human-publication-receipt-immutability-preview.sql','utf8'));
 class Statement{
  constructor(q,args=[]){this.q=q;this.args=args}
  bind(...args){return new Statement(this.q,args)}
  async first(){return sql.prepare(this.q).get(...this.args)??null}
  async all(){return {results:sql.prepare(this.q).all(...this.args)}}
  async run(){return {meta:{changes:Number(sql.prepare(this.q).run(...this.args).changes)}}}
 }
 const db={prepare:q=>new Statement(q),async batch(items){sql.exec('BEGIN');try{
  const out=[];for(const item of items)out.push(/^\s*SELECT\b/i.test(item.q)?await item.all():await item.run());
  sql.exec('COMMIT');return out;
 }catch(error){sql.exec('ROLLBACK');throw error;}}};
 if(!crypto.subtle.timingSafeEqual){Object.defineProperty(crypto.subtle,'timingSafeEqual',{configurable:true,value:(a,b)=>timingSafeEqual(Buffer.from(a),Buffer.from(b))});t.after(()=>delete crypto.subtle.timingSafeEqual);}
 const outbound=t.mock.method(globalThis,'fetch',()=>{throw Error('unexpected network request')});
 t.after(()=>{assert.equal(outbound.mock.callCount(),0);sql.close()});
 const env={TRAFFIC_DB:db,ADMIN_PASSWORD:'fixture-password-not-a-secret-123',SYNC_PRICE_KEY:'fixture-sync-only'};
 const request=(path,body,headers={},base=origin)=>new Request(base+path,{method:'POST',headers:{Origin:base,'Content-Type':'application/json',Accept:'application/json',...headers},body:JSON.stringify(body)});
 const call=(path,handler,body,headers={},base=origin)=>{const req=request(path,body,headers,base),data={humanDecisionActor:fakeActor,publicationApprovalActor:fakeActor};
  return auth({request:req,env,data,next:()=>handler({request:req,env,data})});};
 const direct=(path,handler,body)=>handler({request:request(path,body),env,data:{humanDecisionActor:fakeActor,publicationApprovalActor:fakeActor}});
 const login=async()=>{const res=await auth({request:new Request(origin+'/admin/login',{method:'POST',headers:{Origin:origin},body:new URLSearchParams({password:env.ADMIN_PASSWORD})}),env,data:{},next(){throw Error('login should redirect')}});
  assert.equal(res.status,303);return {Cookie:res.headers.get('Set-Cookie').split(';')[0]};};
 const basic={Authorization:'Basic '+btoa('admin:'+env.ADMIN_PASSWORD)};
 return {sql,db,login,basic,call,direct};
}
async function productFixture(db,sql){
 await ensureTeam(db);await ensureMedia(db);await ensureMarketing(db);
 const previous=await readSite(db),asset='7'.repeat(64);
 const product={...previous.products[0],id:'p-'+'c'.repeat(20),name:'Material de teste',category:'Eletrônicos',description:'Produto fictício para teste de segurança.',visible:true,link:'https://meli.la/Teste123',image:'/media/'+asset+'.webp',images:[]};
 const site={...previous,revision:1,products:[product]};
 sql.prepare('INSERT INTO site_versions(revision,content) VALUES(1,?)').run(JSON.stringify(site));
 sql.prepare('INSERT INTO media_library VALUES(?,?,?,?,?)').run(asset,'fixture',20,1,new Uint8Array(20));
 assert.equal(await confirmReleaseLink(db,{scope:'catalog',productId:product.id,link:product.link,observation:(await releaseSettings(db)).products.find(x=>x.id===product.id).observation,listing:'https://produto.mercadolivre.com.br/MLB-123456789',confirmed:true}),true);
 return {product,site};
}
const caption='Publicidade. Podemos receber comissão pelo link de afiliado.';
test('C1 Sala: signed actor, exact receipt and channel; retries cannot attest a different send',async t=>{
 const {db,sql,login,basic,call,direct}=fixture(t),{product}=await productFixture(db,sql);
 const row={id:'og-'+'a'.repeat(32),kind:'organic_editorial',created_at:1,title:'Editorial teste',status:'applied',
  payload_json:JSON.stringify({productId:product.id,caption})};
 sql.prepare('INSERT INTO ai_proposals(id,created_at,author_id,kind,title,payload_json,status) VALUES(?,?,?,?,?,?,?)').run(row.id,row.created_at,'copywriter',row.kind,row.title,row.payload_json,row.status);
 const campaign=await reviewCampaignId(row);
 assert.ok(await saveCampaign(db,{id:campaign,name:'Campanha teste',channel:'instagram',medium:'social',status:'planned',date:today(),caption,target:product.id},0));
 const version=await publicationFingerprint(row),body={action:'prepare',id:row.id,version},session=await login();
 const go=(v=body,headers=session)=>call('/admin/review-publication',release,v,headers);
 assert.equal((await go(body,{})).status,401);
 assert.equal((await go({...body,humanDecisionActor:fakeActor},basic)).status,403);
 assert.equal((await direct('/admin/review-publication',release,body)).status,403);
 assert.equal((await go(body,{...session,Origin:'https://wrong.example'})).status,403);
 assert.equal((await go({...body,version:'b'.repeat(64)})).status,409);
 assert.equal((await go()).status,409); // Old applied status is not authorization.
 const snapshot=sql.prepare('SELECT * FROM ai_proposals WHERE id=?').get(row.id);
 await db.batch(await appendHumanProposalReceipt(db,[db.prepare('UPDATE ai_proposals SET status=status WHERE id=?').bind(row.id)],snapshot,fakeActor,'applied'));
 const prepared=await go();assert.equal(prepared.status,200,await prepared.clone().text());
 assert.equal((await prepared.json()).url,product.link);
 assert.equal((await go({...body,action:'record',confirmed:false})).status,400);
 assert.equal((await go({...body,action:'approve_vitrine',confirmed:true,url:'https://meli.la/Wrong'})).status,409);
 // Failure may not queue anything; a historical job must stay unchanged.
 const saved=JSON.parse(sql.prepare('SELECT content FROM site_versions WHERE revision=1').get().content);
 saved.fields.sections='about,how,catalog';
 sql.prepare('UPDATE site_versions SET content=? WHERE revision=1').run(JSON.stringify(saved));
 await ensureAutomaticPublication(db);
 // A historical pending job is never advanced by Worker or failed clicks.
 sql.prepare('INSERT INTO automatic_vitrine_reviews(proposal_id,created_at,payload,title,approved_at) VALUES(?,?,?,?,?)')
  .run(row.id,row.created_at,row.payload_json,row.title,1);
 const approve={...body,action:'approve_vitrine',confirmed:true,url:product.link};
 const queued=await go(approve);assert.equal(queued.status,409,await queued.clone().text());
 assert.equal(await tickAutomaticVitrine(db,{id:row.id}),0);
 const approvalAt=sql.prepare('SELECT approved_at FROM automatic_vitrine_reviews WHERE proposal_id=?').get(row.id).approved_at;
 assert.equal(approvalAt,1);
 assert.equal((await go(approve)).status,409);
 assert.equal(sql.prepare('SELECT approved_at FROM automatic_vitrine_reviews WHERE proposal_id=?').get(row.id).approved_at,approvalAt);
 const record={...body,action:'record',confirmed:true,channel:'instagram'};
 assert.equal((await go(record,basic)).status,403);
 sql.exec("CREATE TRIGGER fixture_review_audit_fail BEFORE INSERT ON publication_action_receipts BEGIN SELECT RAISE(ABORT,'fixture'); END");
 assert.equal((await go(record)).status,503);
 assert.equal(sql.prepare('SELECT COUNT(*) n FROM publication_review_receipts').get().n,0);
 assert.equal(sql.prepare('SELECT COUNT(*) n FROM publication_timeline_sent').get().n,0);
 sql.exec('DROP TRIGGER fixture_review_audit_fail');
 sql.exec("CREATE TRIGGER fixture_review_claim_ignore BEFORE INSERT ON publication_review_receipts BEGIN SELECT RAISE(IGNORE); END");
 assert.equal((await go(record)).status,409);
 for(const name of ['publication_review_receipts','publication_timeline_sent','publication_action_receipts','transaction_mutation_counts'])assert.equal(sql.prepare('SELECT COUNT(*) n FROM '+name).get().n,0,name);
 sql.exec('DROP TRIGGER fixture_review_claim_ignore');
 for(const table of ['publication_action_receipts','publication_timeline_sent']){
  sql.exec(`CREATE TRIGGER fixture_review_ignore BEFORE INSERT ON ${table} BEGIN SELECT RAISE(IGNORE); END`);
  assert.equal((await go(record)).status,503);
  for(const name of ['publication_review_receipts','publication_timeline_sent','publication_action_receipts','transaction_mutation_counts'])assert.equal(sql.prepare('SELECT COUNT(*) n FROM '+name).get().n,0,name);
  sql.exec('DROP TRIGGER fixture_review_ignore');
 }
 assert.equal((await go(record)).status,200);
 assert.equal((await go(record)).status,200);
 assert.equal((await go({...record,channel:'facebook'})).status,409);
 assert.equal(sql.prepare('SELECT COUNT(*) n FROM publication_review_receipts').get().n,1);
 const receipt=sql.prepare("SELECT * FROM publication_action_receipts WHERE action='manual_review'").get();
 assert.match(receipt.actor,/^admin-session:[a-f0-9]{64}$/);assert.notEqual(receipt.actor,fakeActor);assert.equal(receipt.version,version);assert.equal(receipt.affiliate_url,product.link);assert.equal(receipt.channel,'instagram');
 const sent=sql.prepare('SELECT * FROM publication_timeline_sent').get();
 assert.equal(receipt.recorded_at,sent.recorded_at);assert.equal(receipt.listing,'https://produto.mercadolivre.com.br/MLB-123456789');
 assert.equal(sent.channel,'instagram');assert.equal(sent.caption,caption);assert.equal(sent.affiliate_url,product.link);
 assert.equal(sql.prepare('SELECT status FROM marketing_campaigns WHERE id=?').get(campaign).status,'planned');
 sql.prepare("UPDATE ai_proposals SET title='Nova versão' WHERE id=?").run(row.id);
 assert.equal((await go(record)).status,409);
 assert.equal(sql.prepare('SELECT COUNT(*) n FROM publication_timeline_sent').get().n,1);
});
test('C1 Studio: auth on all handoff paths and approval/export; manual registration is exact and not a second send',async t=>{
 const {db,sql,login,basic,call,direct}=fixture(t),{product,site}=await productFixture(db,sql);
 const now=Date.now(),amount=149,campaign='c-'+'f'.repeat(24);
 const proof=sql.prepare("SELECT * FROM affiliate_release_links WHERE scope='catalog' AND key=?").get(product.id);
 const identity={itemId:'MLB123456789',catalogId:'MLB100000001',sellerId:123,listing:proof.listing,productSnapshot:proof.snapshot,siteRevision:site.revision,proofVerifiedAt:proof.verified_at,proofListing:proof.listing};
 sql.prepare("UPDATE automation_state SET status='ok',finished=?,offers=? WHERE id=1").run(now,JSON.stringify({[product.id]:{price:amount,link:product.link,identity}}));
 await (await import('../lib/erp.js')).ensureErp(db);
 sql.exec(readFileSync('infra/production-erp-price-review.sql','utf8'));
 sql.exec(readFileSync('infra/007-official-price-review-preview.sql','utf8'));
 sql.exec(readFileSync('infra/014-official-price-identity-preview.sql','utf8'));
 const observation='fixture-official-monitor';
 sql.prepare('INSERT INTO offer_price_history VALUES(?,?,?,?,?)').run(product.id,product.link,observation,amount*100,now);
 sql.prepare('INSERT INTO official_price_identities VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)').run(observation,product.id,product.link,amount*100,now,identity.itemId,identity.catalogId,identity.sellerId,identity.listing,identity.productSnapshot,identity.siteRevision,identity.proofVerifiedAt,identity.proofListing,1);
 sql.prepare('INSERT INTO offer_price_sources VALUES(?,?,?,?,?)').run(observation,'official','','official-monitor',now);
 sql.prepare("INSERT INTO erp_price_review_audit VALUES(?,?,'approved',?,?,?,?,?,?,?,?,?)").run(observation,'fixture-price-batch','a'.repeat(64),fakeActor,now,1,product.id,product.link,amount*100,'official',now);
 sql.prepare("UPDATE decision_logs SET outcome_status='approved' WHERE id=?").run(observation);
 sql.prepare("UPDATE offer_price_sources SET reference_url=? WHERE observation_id=?").run(product.link,observation);

 assert.ok(await saveCampaign(db,{id:campaign,name:'Campanha teste',channel:'facebook',medium:'social',status:'planned',date:today(),caption,target:product.id},0));
 const draft=await saveManualCreative(db,{productId:product.id,imageUrl:product.image,campaignId:campaign,
  title:'Material teste',priceLabel:amount.toLocaleString('pt-BR',{style:'currency',currency:'BRL'}),caption},{site});
 const session=await login(),base={id:draft.id,version:draft.version};
 const st=(b,h=session)=>call('/admin/team-data?scope=creatives',studio,{...base,...b},h);
 const pub=(b,h=session)=>call('/admin/publication-handoff',handoff,{...base,...b},h);
 for(const action of ['prepare','prepare_whatsapp','record_published']){
  assert.equal((await pub({action,confirmed:true},{})).status,401);
  assert.equal((await pub({action,confirmed:true},basic)).status,403);
  assert.equal((await direct('/admin/publication-handoff',handoff,{...base,action,confirmed:true})).status,403);
 }
 assert.equal((await st({action:'creative_status',status:'approved',confirmed:true},basic)).status,403);
 assert.equal((await st({action:'creative_export'},basic)).status,403);
 assert.equal((await st({action:'creative_status',status:'approved'})).status,400);
 assert.equal((await st({action:'creative_status',status:'approved',confirmed:true,version:draft.version+1})).status,409);
 assert.equal((await pub({action:'prepare'})).status,409);
 sql.prepare("UPDATE ai_creatives SET status='approved' WHERE id=?").run(draft.id);
 sql.prepare('INSERT INTO ai_creative_approvals(creative_id,version,approved_at) VALUES(?,?,?)').run(draft.id,draft.version,now);
 assert.equal((await pub({action:'prepare'})).status,409);
 assert.equal((await st({action:'creative_export'})).status,409);
 assert.equal((await st({action:'creative_status',status:'approved',confirmed:true})).status,200);
 assert.equal((await st({action:'creative_status',status:'approved',confirmed:true})).status,409);
 const exported=await st({action:'creative_export'});assert.equal(exported.status,200,await exported.clone().text());
 assert.equal((await st({action:'creative_status',status:'published',confirmed:true})).status,409);
 const prepared=await pub({action:'prepare'});assert.equal(prepared.status,200,await prepared.clone().text());
 assert.equal((await prepared.json()).packet.shareUrl,product.link);
 assert.equal((await pub({action:'record_published'})).status,400);
 sql.exec("CREATE TRIGGER fixture_studio_audit_fail BEFORE INSERT ON publication_action_receipts BEGIN SELECT RAISE(ABORT,'fixture'); END");
 assert.equal((await pub({action:'record_published',confirmed:true})).status,503);
 assert.equal(sql.prepare('SELECT status FROM ai_creatives WHERE id=?').get(draft.id).status,'approved');
 assert.equal(sql.prepare('SELECT COUNT(*) n FROM creative_publications').get().n,0);
 assert.equal(sql.prepare('SELECT COUNT(*) n FROM publication_timeline_sent').get().n,0);
 sql.exec('DROP TRIGGER fixture_studio_audit_fail');
 sql.exec("CREATE TRIGGER fixture_studio_claim_ignore BEFORE UPDATE ON ai_creatives WHEN NEW.status='published' BEGIN SELECT RAISE(IGNORE); END");
 assert.equal((await pub({action:'record_published',confirmed:true})).status,409);
 assert.equal(sql.prepare('SELECT status FROM ai_creatives WHERE id=?').get(draft.id).status,'approved');
 for(const name of ['creative_publications','publication_timeline_sent','publication_action_receipts','transaction_mutation_counts'])assert.equal(sql.prepare('SELECT COUNT(*) n FROM '+name).get().n,0,name);
 sql.exec('DROP TRIGGER fixture_studio_claim_ignore');
 for(const table of ['publication_action_receipts','publication_timeline_sent','creative_publications']){
  sql.exec(`CREATE TRIGGER fixture_studio_ignore BEFORE INSERT ON ${table} BEGIN SELECT RAISE(IGNORE); END`);
  assert.equal((await pub({action:'record_published',confirmed:true})).status,503);
  assert.equal(sql.prepare('SELECT status FROM ai_creatives WHERE id=?').get(draft.id).status,'approved');
  for(const name of ['creative_publications','publication_timeline_sent','publication_action_receipts','transaction_mutation_counts'])assert.equal(sql.prepare('SELECT COUNT(*) n FROM '+name).get().n,0,name);
  sql.exec('DROP TRIGGER fixture_studio_ignore');
 }
 assert.equal((await pub({action:'record_published',confirmed:true})).status,200);
 assert.equal((await pub({action:'record_published',confirmed:true})).status,200);
 assert.equal(sql.prepare('SELECT COUNT(*) n FROM creative_publications').get().n,1);
 const receipt=sql.prepare("SELECT * FROM publication_action_receipts WHERE action='manual_studio'").get();
 assert.match(receipt.actor,/^admin-session:[a-f0-9]{64}$/);assert.notEqual(receipt.actor,fakeActor);
 assert.equal(receipt.version,String(draft.version));assert.equal(receipt.channel,'facebook');
 assert.equal(receipt.affiliate_url,product.link);assert.equal(receipt.listing,'https://produto.mercadolivre.com.br/MLB-123456789');
 assert.equal(receipt.recorded_at,sql.prepare('SELECT published_at FROM creative_publications').get().published_at);
 assert.equal(receipt.recorded_at,sql.prepare('SELECT recorded_at FROM publication_timeline_sent').get().recorded_at);

 assert.equal(sql.prepare('SELECT COUNT(*) n FROM publication_timeline_sent').get().n,1);
 sql.prepare("UPDATE marketing_campaigns SET channel='instagram' WHERE id=?").run(campaign);
 assert.equal((await pub({action:'record_published',confirmed:true})).status,409);
 assert.equal(sql.prepare('SELECT channel FROM publication_timeline_sent').get().channel,'facebook');
 assert.equal((await pub({action:'prepare',version:draft.version+1})).status,409);
});
test('C1 Instagram: no publish path without signed actor, confirmed exact identity, no network on denial',async t=>{
 const {db,sql,login,basic,call,direct}=fixture(t),session=await login();
 await ensureTeam(db);
 const body={action:'publish',id:'og-'+'a'.repeat(32),version:'b'.repeat(64),seen:'c'.repeat(64),channel:'instagram',confirmed:true};
 const go=(v,h=session)=>call('/admin/instagram-one-click',oneClick,v,h);
 assert.equal((await go(body,{})).status,401);
 assert.equal((await go(body,basic)).status,403);
 assert.equal((await direct('/admin/instagram-one-click',oneClick,body)).status,403);
 assert.equal((await go({...body,confirmed:false})).status,400);
 assert.equal((await go({...body,seen:'bad'})).status,400);
 const absent=await go(body);assert.equal(absent.status,409,await absent.clone().text());
 assert.equal((await absent.json()).status,'changed');
 const row={id:body.id,kind:'organic_editorial',created_at:1,status:'applied',title:'Material fictício',payload_json:'{"productId":"lattafa-asad","caption":"Material fictício"}'};
 sql.prepare('INSERT INTO ai_proposals(id,created_at,author_id,kind,title,payload_json,status) VALUES(?,?,?,?,?,?,?)').run(row.id,row.created_at,'copywriter',row.kind,row.title,row.payload_json,row.status);
 const version=await publicationFingerprint(row);
 assert.equal((await go({...body,version})).status,409);
 const snapshot=sql.prepare('SELECT * FROM ai_proposals WHERE id=?').get(row.id);
 await db.batch(await appendHumanProposalReceipt(db,[db.prepare('UPDATE ai_proposals SET status=status WHERE id=?').bind(row.id)],snapshot,fakeActor,'applied'));
 await ensureSocialSendLock(db);
 sql.prepare("INSERT INTO instagram_feed_attempts(campaign_id,proposal_id,fingerprint,started_at,state) VALUES(?,?,?,?,?)").run(await reviewCampaignId(row),row.id,body.seen,Date.now(),'sending');
 assert.equal((await go({...body,version,seen:'a'.repeat(64)})).status,409);
 const retry=await go({...body,version});assert.equal(retry.status,200);assert.equal((await retry.json()).status,'uncertain');
 assert.equal(sql.prepare('SELECT COUNT(*) n FROM instagram_feed_attempts').get().n,1);
});
