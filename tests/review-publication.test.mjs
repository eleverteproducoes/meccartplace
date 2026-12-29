import test from 'node:test';
import {readFileSync} from 'node:fs';
import {timingSafeEqual} from 'node:crypto';
import {onRequest as auth} from '../functions/admin/_middleware.js';
import {approveExistingVitrine as rawApprove} from '../lib/automatic-publication.js';
import {appendHumanProposalReceipt} from '../lib/publication-human.js';
const actor='admin-session:'+'a'.repeat(64);
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { ensureMarketing } from '../lib/marketing.js';
import { confirmReleaseLink, releaseSettings, guardedCampaign, LINK_GUARD_PREVIEW } from '../lib/affiliate-link-guard.js';
import { choosePublicationRows, reviewCampaignId } from '../lib/review-publication-choice.js';
import { prepareReviewPublication, readReviewPublications } from '../lib/review-publication.js';
import { onRequestPost } from '../functions/admin/review-publication.js';
import { onRequestGet as sala } from '../functions/admin/publicacao.js';

if(!crypto.subtle.timingSafeEqual)Object.defineProperty(crypto.subtle,'timingSafeEqual',{configurable:true,value:(a,b)=>timingSafeEqual(Buffer.from(a),Buffer.from(b))});
async function signed(db,fn){
 const env={TRAFFIC_DB:db,ADMIN_PASSWORD:'fixture-review-publication-password-123'};
 const login=await auth({request:new Request(LINK_GUARD_PREVIEW+'/admin/login',{method:'POST',headers:{Origin:LINK_GUARD_PREVIEW},body:new URLSearchParams({password:env.ADMIN_PASSWORD})}),env,data:{},next(){throw Error('login')}});
 assert.equal(login.status,303);
 const request=new Request(LINK_GUARD_PREVIEW+'/admin/review-publication',{method:'POST',headers:{Cookie:login.headers.get('Set-Cookie').split(';')[0],Origin:LINK_GUARD_PREVIEW,'Content-Type':'application/json'},body:'{}'});
 const data={};let result;
 await auth({request,env,data,next:async()=>{result=await fn({request,data});return Response.json({});}});
 return result;
}
const signedApprove=(db,opts)=>signed(db,context=>rawApprove(db,{...opts,...context}));
const signedRecord=(db,id,version,opts)=>signed(db,context=>prepareReviewPublication(db,id,version,{...opts,...context,record:true}));
const now=Date.now();
const product={id:'lattafa-asad',name:'Asad 100 ml',category:'Perfumes',description:'Lattafa Asad original EDP',visible:true,link:'https://meli.la/TestAsad123'};
const caption='Publicidade | Podemos receber comissão pelo link de afiliado.';
const name='Editorial Asad';
const make=(n,status='applied')=>({id:'og-'+n.repeat(32),kind:'organic_editorial',created_at:n==='a'?1:2,title:name,status,
 payload_json:JSON.stringify({productId:product.id,caption,source:n})});
const old=make('a'),fresh=make('b','awaiting_review');
async function fixture(){
 const sql=new DatabaseSync(':memory:');
 const db={prepare(q){let p=[];const o={bind(...params){p=params;return o;},
  async run(){return {meta:{changes:Number(sql.prepare(q).run(...p).changes)}};},async first(){return sql.prepare(q).get(...p);},
  async all(){return /^\s*(SELECT|WITH)\b/i.test(q)?{results:sql.prepare(q).all(...p)}:o.run();}};return o;},
  async batch(stmts){const result=[];for(const s of stmts)result.push(await s.all());return result;}};
 sql.exec(`CREATE TABLE site_versions (revision INTEGER PRIMARY KEY,content TEXT);
   CREATE TABLE ai_proposals(id TEXT PRIMARY KEY,kind,created_at,title,status,payload_json,votes_json,author_id);
   CREATE TABLE ai_creatives(id TEXT PRIMARY KEY,title TEXT,status TEXT,updated_at INTEGER,product_id TEXT,campaign_id TEXT,
    format TEXT,story_headline TEXT,story_cta TEXT,caption TEXT,image_url TEXT,price_label TEXT,reel_script_json TEXT)`);
 sql.exec(readFileSync('infra/006-publication-human-preview.sql','utf8'));
 sql.exec(readFileSync('infra/012-publication-action-receipts-preview.sql','utf8'));sql.exec(readFileSync('infra/015-transaction-invariants-preview.sql','utf8'));sql.exec(readFileSync('infra/016-human-publication-receipt-immutability-preview.sql','utf8'));
 sql.prepare('INSERT INTO site_versions VALUES (?,?)').run(1,JSON.stringify({fields:{},products:[product]}));
 await ensureMarketing(db);
 const attest=async id=>{const row=sql.prepare('SELECT * FROM ai_proposals WHERE id=?').get(id);if(!['applied','reviewed'].includes(row.status))return;
 await db.batch(await appendHumanProposalReceipt(db,[db.prepare('UPDATE ai_proposals SET status=status WHERE id=?').bind(id)],row,actor,row.status));};
 const add=async(r,create=false)=>{
  sql.prepare('INSERT INTO ai_proposals(id,kind,created_at,title,status,payload_json) VALUES (?,?,?,?,?,?)').run(r.id,r.kind,r.created_at,r.title,r.status,r.payload_json);
  await attest(r.id);
  if(create){const id=await reviewCampaignId(r);
   sql.prepare('INSERT INTO marketing_campaigns VALUES (?,?,?,?,?,?,?,?,?,?,?)')
    .run(id,r.title,'instagram','social','planned','2026-12-14',caption,product.id,now,now,1);}
 };
 return {db,sql,add,attest};
}
const confirm=async(db,at=now)=>confirmReleaseLink(db,{observation:(await releaseSettings(db,at)).products.find(x=>x.id===product.id).observation,scope:'catalog',productId:product.id,link:product.link,confirmed:true,
 listing:'https://produto.mercadolivre.com.br/MLB-123456789-asad'},{now:at});
test('Sala follows the current reviewed version, checks the link, and keeps earlier manual history',async()=>{
 const {db,sql,add}=await fixture();
 await add(old,true);
 let {items}=await readReviewPublications(db,now);
 assert.equal(items[0].state,'hold');
 assert.equal(await prepareReviewPublication(db,old.id,items[0].version,{now}),null);
 assert.equal(await confirm(db),true);
 ({items}=await readReviewPublications(db,now));
 assert.equal(items[0].state,'ready');
 const v1=items[0].version;
 assert.equal(await prepareReviewPublication(db,old.id,v1,{now,record:true,actor}),null);
 assert.deepEqual(await prepareReviewPublication(db,old.id,v1,{now}),{caption,url:product.link,channel:'instagram'});
 assert.deepEqual(await signedRecord(db,old.id,v1,{now}),{ok:true});
 assert.deepEqual(await signedRecord(db,old.id,v1,{now}),{ok:true});
 assert.equal(sql.prepare('SELECT COUNT(*) AS n FROM publication_review_receipts').get().n,1);
 assert.equal(sql.prepare('SELECT status FROM marketing_campaigns').get().status,'planned');
 await add(fresh,true);
 assert.equal(await prepareReviewPublication(db,old.id,v1,{now}),null);
 assert.equal(await guardedCampaign(db,LINK_GUARD_PREVIEW,await reviewCampaignId(old)),null);
 ({items}=await readReviewPublications(db,now));
 assert.deepEqual(items.map(x=>x.state),['review','recorded']);
 sql.prepare("UPDATE ai_proposals SET status='rejected' WHERE id=?").run(fresh.id);
 ({items}=await readReviewPublications(db,now));
 assert.deepEqual(items.map(x=>x.state),['closed','recorded']);
 assert.equal(await prepareReviewPublication(db,old.id,v1,{now}),null);
});
test('a different caption or a fingerprint from before approval cannot be released',async()=>{
 const {db,sql,add,attest}=await fixture();
 await add(fresh,true);
 await confirm(db);
 const v1=(await readReviewPublications(db,now)).items[0].version;
 sql.prepare("UPDATE ai_proposals SET status='applied' WHERE id=?").run(fresh.id);await attest(fresh.id);
 assert.equal(await prepareReviewPublication(db,fresh.id,v1,{now}),null);
 const v2=(await readReviewPublications(db,now)).items[0].version;
 assert.ok(await prepareReviewPublication(db,fresh.id,v2,{now}));
 sql.exec("UPDATE marketing_campaigns SET caption='Texto não aprovado'");
 assert.equal(await prepareReviewPublication(db,fresh.id,v2,{now}),null);
 assert.equal(await guardedCampaign(db,LINK_GUARD_PREVIEW,await reviewCampaignId(fresh)),null);
});
test('duplicate already decided is not surfaced as a new version; experiments keep their own review',()=>{
 const a={...old,exact_key:'X'},b={...fresh,exact_key:'X'};
 assert.deepEqual(choosePublicationRows([a,b]).map(r=>r.id),[a.id]);
 const id='c-'+'a'.repeat(24),base={kind:'social_creative',status:'reviewed',title:'Story',created_at:3,
  payload_json:JSON.stringify({productId:product.id,campaignId:id})};
 assert.equal(choosePublicationRows([{...base,id:'story-reel-'+id},{...base,id:'story-reel-'+id+'-'+'a'.repeat(36)}]).length,2);
});
test('new linked offer campaigns have deterministic IDs and Preview keeps origin protections',async()=>{
 const offer={id:'ig-draft-2026-12-14-lattafa-asad',kind:'campaign_draft',payload_json:JSON.stringify({productId:product.id,day:'2026-12-14'})};
 assert.match(await reviewCampaignId(offer),/^c-[a-f0-9]{24}$/);
 assert.equal(await reviewCampaignId(offer),await reviewCampaignId({...offer}));
 const prod='https://meccartplace.pages.dev';
 assert.doesNotMatch(await sala({request:new Request(prod+'/admin/publicacao')}).text(),/id="decisoes-publicacao"/);
 assert.match(await sala({request:new Request(LINK_GUARD_PREVIEW+'/admin/publicacao')}).text(),/id="decisoes-publicacao"/);
 const bad=new Request(LINK_GUARD_PREVIEW+'/admin/review-publication',{method:'POST',headers:{Origin:prod}});
 assert.equal((await onRequestPost({request:bad})).status,403);
});

test('Preview Vitrine is not retrospective and checks pace, seller, exact link and latest decision',async()=>{
 const {appendAutomaticPublication,approveExistingVitrine,automaticVitrine,ensureAutomaticPublication,tickAutomaticVitrine}=await import('../lib/automatic-publication.js');
 const {ensureBrandSelection}=await import('../lib/brand-selection.js');
 const {ensureCampaignPace}=await import('../lib/campaign-pace.js');
 const {publicationFingerprint}=await import('../lib/review-publication.js');
 const {db,sql,add,attest}=await fixture();
 // D1 batches are atomic; mirror that for this integration path.
 const batch=db.batch.bind(db);
 db.batch=async statements=>{sql.exec('SAVEPOINT d1');try{const result=await batch(statements);sql.exec('RELEASE d1');return result;}
  catch(e){sql.exec('ROLLBACK TO d1; RELEASE d1');throw e;}};
 await add(old,true);
 await ensureAutomaticPublication(db);
 await ensureBrandSelection(db);
 await ensureCampaignPace(db);
 const listing='https://produto.mercadolivre.com.br/MLB-123456789';
 sql.exec("UPDATE catalog_brand_selection SET status='approved' WHERE id='lattafa'");
 sql.prepare("UPDATE catalog_product_selection SET status='approved',brand_version=1,partner='mercadolivre',seller='Vendedor confirmado',affiliate=?,listing=? WHERE id='lattafa-asad'")
  .run(product.link,listing);
 assert.equal(await confirm(db),true);
 assert.deepEqual(await automaticVitrine(db,{now}),[]);
 assert.equal(await tickAutomaticVitrine(db,{now}),0);
 await add(fresh,true);
 const rich={...fresh,payload_json:JSON.stringify({...JSON.parse(fresh.payload_json),link:product.link})};
 sql.prepare('UPDATE ai_proposals SET payload_json=? WHERE id=?').run(rich.payload_json,fresh.id);
 const decision=db.prepare("UPDATE ai_proposals SET status='applied' WHERE id=? AND status='awaiting_review'").bind(fresh.id);
 await db.batch(appendAutomaticPublication(db,[decision],rich,true,now));
 assert.equal(sql.prepare('SELECT COUNT(*) AS n FROM automatic_vitrine_reviews').get().n,0);
 // A legacy pending job is never picked up by the Worker or renewed on a failed explicit publish.
 sql.prepare('INSERT INTO automatic_vitrine_reviews(proposal_id,created_at,payload,title,approved_at) VALUES(?,?,?,?,?)').run(fresh.id,fresh.created_at,rich.payload_json,fresh.title,now-1);
 assert.throws(()=>sql.prepare('UPDATE automatic_vitrine_reviews SET live_at=? WHERE proposal_id=?').run(now,fresh.id),/VITRINE_HUMAN_RECEIPT_REQUIRED/);
 assert.throws(()=>sql.prepare('INSERT INTO automatic_vitrine_reviews(proposal_id,created_at,payload,title,approved_at,live_at) VALUES(?,?,?,?,?,?)').run('forged',1,'{}','Fake',now,now),/VITRINE_HUMAN_RECEIPT_REQUIRED/);
 await attest(fresh.id);
 const version=await publicationFingerprint({...rich,status:'applied'});
 const explicit=()=>signedApprove(db,{id:fresh.id,version,url:product.link,now,actor});
 sql.prepare("UPDATE marketing_campaigns SET status='active' WHERE id=?").run(await reviewCampaignId(old));
 assert.equal(await tickAutomaticVitrine(db,{now}),0);
 assert.equal(await explicit(),null);
 assert.equal(sql.prepare('SELECT live_at FROM automatic_vitrine_reviews').get().live_at,null);
 assert.deepEqual(await automaticVitrine(db,{now}),[]);
 sql.prepare("UPDATE marketing_campaigns SET status='finished' WHERE id=?").run(await reviewCampaignId(old));
 assert.equal(await explicit(),null);
 sql.exec("UPDATE campaign_pace_launches SET at_ms=1");
 sql.prepare("UPDATE catalog_product_selection SET listing=? WHERE id='lattafa-asad'").run(listing+'0');
 assert.equal(await explicit(),null);
 sql.prepare("UPDATE catalog_product_selection SET listing=? WHERE id='lattafa-asad'").run(listing);
 assert.equal(await tickAutomaticVitrine(db,{now}),0);
 assert.deepEqual(await explicit(),{published:true});
 assert.deepEqual(await automaticVitrine(db,{now}),[{title:fresh.title,caption,url:product.link}]);
 assert.equal(await tickAutomaticVitrine(db,{now}),0);
 assert.equal(await explicit(),null);
 sql.exec("UPDATE affiliate_release_links SET listing='https://produto.mercadolivre.com.br/MLB-987654321'");
 assert.deepEqual(await automaticVitrine(db,{now}),[]);
 assert.equal(await confirm(db,now+1),true);
 assert.equal((await automaticVitrine(db,{now:now+1})).length,1);
 await add({...fresh,id:'og-'+'c'.repeat(32),created_at:3});
 assert.deepEqual(await automaticVitrine(db,{now}),[]);
});

test('existing reviewed campaign requires explicit approval with the exact destination',async()=>{
 const {approveExistingVitrine,automaticVitrine}=await import('../lib/automatic-publication.js');
 const {publicationFingerprint}=await import('../lib/review-publication.js');
 const {ensureBrandSelection}=await import('../lib/brand-selection.js');
 const {db,sql,add}=await fixture();
 await add(old,true);
 await ensureBrandSelection(db);
 sql.exec("UPDATE catalog_brand_selection SET status='approved' WHERE id='lattafa'");
 sql.prepare("UPDATE catalog_product_selection SET status='approved',brand_version=1,partner='mercadolivre',seller='Vendedor confirmado',affiliate=?,listing=? WHERE id='lattafa-asad'")
  .run(product.link,'https://produto.mercadolivre.com.br/MLB-123456789');
 assert.equal(await confirm(db),true);
 const version=await publicationFingerprint(old);
 assert.equal(await rawApprove(db,{id:old.id,version,url:product.link,now,actor}),null);
 assert.equal(await signedApprove(db,{id:old.id,version,url:'https://meli.la/Wrong123',now,actor}),null);
 assert.deepEqual(await automaticVitrine(db,{now}),[]);
 assert.deepEqual(await signedApprove(db,{id:old.id,version,url:product.link,now,actor}),{published:true});
 assert.equal((await automaticVitrine(db,{now})).length,1);
 const receipt=sql.prepare("SELECT actor,material FROM human_publication_receipts WHERE kind='vitrine' AND subject_id=?").get(old.id);
 assert.match(receipt.actor,/^admin-session:[a-f0-9]{64}$/);assert.notEqual(receipt.actor,actor);assert.match(receipt.material,/MLB-123456789/);
 // An already-live historic item is not removed from public display. It
 // cannot serve another send without its exact human material receipt.
 assert.throws(()=>sql.prepare("DELETE FROM human_publication_receipts WHERE kind='proposal' AND subject_id=?").run(old.id),/HUMAN_PUBLICATION_RECEIPT_IMMUTABLE/);
 // Simulate a pre-migration historical row lacking a C3 receipt only in this
 // isolated fixture, without weakening the deployed immutability guard.
 sql.exec('DROP TRIGGER human_publication_receipt_no_delete_v1');
 sql.prepare("DELETE FROM human_publication_receipts WHERE kind='proposal' AND subject_id=?").run(old.id);
 assert.equal((await automaticVitrine(db,{now})).length,1);
 assert.equal((await automaticVitrine(db,{now,forRelease:true})).length,0);
 assert.equal(await prepareReviewPublication(db,old.id,version,{now}),null);
});

test('automatic publication routes deny production and never contact Instagram on a simulated approval',async()=>{
 const {onRequestGet:permission}=await import('../functions/admin/instagram-publication-permission.js');
 const {vitrinePreviewOrigin}=await import('../lib/automatic-publication.js');
 const prod='https://meccartplace.pages.dev';
 assert.equal(vitrinePreviewOrigin(prod),false);
 assert.equal(vitrinePreviewOrigin(LINK_GUARD_PREVIEW),true);
 assert.equal((await permission({request:new Request(prod+'/admin/instagram-publication-permission')})).status,404);
 const denied=new Request(prod+'/admin/review-publication',{method:'POST',headers:{Origin:prod,'Content-Type':'application/json'},
  body:JSON.stringify({action:'approve_vitrine',id:old.id,url:product.link,confirmed:true})});
 assert.equal((await onRequestPost({request:denied})).status,404);
});

test('an existing approved Redmi editorial releases the confirmed Shopee listing only after new final approval',async()=>{
 const {approveExistingVitrine,automaticVitrine}=await import('../lib/automatic-publication.js');
 const {publicationFingerprint}=await import('../lib/review-publication.js');
 const {saveShopeeLinkJob}=await import('../lib/shopee-links.js');
 const {db,sql,attest}=await fixture();
 const redmi={...product,id:'redmi-buds-6-play',name:'Redmi Buds 6 Play',category:'Eletrônicos',description:'Fones Redmi Buds 6 Play'};
 sql.prepare('INSERT INTO site_versions VALUES (?,?)').run(2,JSON.stringify({fields:{},products:[redmi]}));
 const editorial={...old,id:'og-'+'d'.repeat(32),payload_json:JSON.stringify({productId:redmi.id,caption,link:redmi.link})};
 sql.prepare('INSERT INTO ai_proposals(id,kind,created_at,title,status,payload_json) VALUES (?,?,?,?,?,?)').run(editorial.id,editorial.kind,editorial.created_at,editorial.title,editorial.status,editorial.payload_json);await attest(editorial.id);
 const id=await reviewCampaignId(editorial);
 sql.prepare('INSERT INTO marketing_campaigns VALUES (?,?,?,?,?,?,?,?,?,?,?)')
  .run(id,'Editorial Redmi','instagram','social','planned','2026-12-14',caption,redmi.id,now,now,1);
 const listing='https://shopee.com.br/product/829660812/23194926424', link='https://s.shopee.com.br/TESTredmi';
 assert.equal(await saveShopeeLinkJob(db,{campaignId:id,origin:listing,manualLink:link,manualLabel:'redmiteste01'},now),true);
 const version=await publicationFingerprint(editorial);
 assert.equal(await signedApprove(db,{id:editorial.id,version,url:link,now,actor}),null);
 assert.equal(await confirmReleaseLink(db,{scope:'shopee',campaignId:id,productId:redmi.id,link,listing,confirmed:true,observation:(await releaseSettings(db,now)).shopee.find(x=>x.id===id).observation},{now}),true);
 assert.equal(await signedApprove(db,{id:editorial.id,version,url:redmi.link,now,actor}),null);
 assert.deepEqual(await signedApprove(db,{id:editorial.id,version,url:link,now,actor}),{published:true});
 assert.deepEqual((await automaticVitrine(db,{now})).map(x=>x.url),[link]);
});

test('publishing consent is requested only when explicitly selected in Preview',async()=>{
 const {onRequestGet:oauth}=await import('../functions/admin/social-data.js');
 const env={TRAFFIC_DB:{},META_APP_ID:'test-id',META_APP_SECRET:'test-secret'};
 const prod='https://meccartplace.pages.dev';
 const base=LINK_GUARD_PREVIEW+'/admin/social-data?action=start';
 const ordinary=await oauth({request:new Request(base),env});
 assert.doesNotMatch(ordinary.headers.get('location'),/instagram_content_publish/);
 const consent=await oauth({request:new Request(base+'&publishing=1'),env});
 const redirect=new URL(consent.headers.get('location'));
 assert.equal(redirect.origin,'https://www.facebook.com');
 assert.match(redirect.searchParams.get('scope'),/instagram_content_publish/);
 assert.match(redirect.searchParams.get('state'),/^pub-/);
 const off=await oauth({request:new Request(prod+'/admin/social-data?action=start&publishing=1'),env});
 assert.equal(off.status,404);
});

test('Meta readiness distinguishes missing scope, declined scope and the wrong brand without attempting a post', async()=>{
 const {instagramPublishingAccess}=await import('../lib/instagram-inbox.js');
 const read=(rows)=>async (path,t,parameters)=>{
  assert.equal(path,'me/permissions'); assert.equal(t,'simulated'); assert.deepEqual(parameters,{});
  return {data:rows};
 };
 const wrong=async ()=>new Map([['123',{username:'outromercado'}]]);
 const right=async ()=>new Map([['314',{username:'Meccartplace'}]]);
 const noLookup=async()=>{throw Error('No profile should be queried without scope')};
 const granted=[{permission:'instagram_content_publish',status:'granted'}];
 assert.equal(await instagramPublishingAccess('simulated',{read:read([]),list:noLookup}),'missing-scope');
 assert.equal(await instagramPublishingAccess('simulated',{read:read([{permission:'instagram_content_publish',status:'declined'}]),list:noLookup}),'declined');
 assert.equal(await instagramPublishingAccess('simulated',{read:read(granted),list:wrong}),'missing-profile');
 assert.equal(await instagramPublishingAccess('simulated',{read:read(granted),list:right}),'approved');
});

test('bio Preview shows the single exact affiliate offer; the production bio does not import Preview releases',async()=>{
 const {onRequestGet:bio}=await import('../functions/links.js');
 const {approveExistingVitrine}=await import('../lib/automatic-publication.js');
 const {publicationFingerprint}=await import('../lib/review-publication.js');
 const {ensureBrandSelection}=await import('../lib/brand-selection.js');
 const {db,sql,add}=await fixture();
 await add(old,true);await ensureBrandSelection(db);
 sql.exec("UPDATE catalog_brand_selection SET status='approved' WHERE id='lattafa'");
 sql.prepare("UPDATE catalog_product_selection SET status='approved',brand_version=1,partner='mercadolivre',seller='Vendedor confirmado',affiliate=?,listing=? WHERE id='lattafa-asad'")
  .run(product.link,'https://produto.mercadolivre.com.br/MLB-123456789');
 assert.equal(await confirm(db),true);
 const env={TRAFFIC_DB:db};
 const request=new Request(LINK_GUARD_PREVIEW+'/links');
 assert.doesNotMatch(await (await bio({request,env})).text(),/Ver anúncio conferido/);
 assert.deepEqual(await signedApprove(db,{id:old.id,version:await publicationFingerprint(old),url:product.link,now,actor}),{published:true});
 const shown=await (await bio({request,env})).text();
 assert.match(shown,/href="https:\/\/meli\.la\/TestAsad123" target="_blank" rel="noopener sponsored"/);
 const prod=new Request('https://meccartplace.pages.dev/links');
 assert.doesNotMatch(await (await bio({request:prod,env})).text(),/Ver anúncio conferido/);
 sql.exec("UPDATE marketing_campaigns SET status='paused'");
 assert.doesNotMatch(await (await bio({request,env})).text(),/Ver anúncio conferido/);
});

test('Feed Preview renders a live, reviewed campaign without contacting Meta or enabling publishing',async()=>{
 const {onRequestGet:feed}=await import('../functions/admin/instagram-feed-preview.js');
 const {buildFeedPreview}=await import('../lib/instagram-feed-preview.js');
 const {approveExistingVitrine}=await import('../lib/automatic-publication.js');
 const {publicationFingerprint}=await import('../lib/review-publication.js');
 const {ensureBrandSelection}=await import('../lib/brand-selection.js');
 const {db,sql,add}=await fixture();
 await add(old,true);await ensureBrandSelection(db);
 sql.exec("UPDATE catalog_brand_selection SET status='approved' WHERE id='lattafa'");
 sql.prepare("UPDATE catalog_product_selection SET status='approved',brand_version=1,partner='mercadolivre',seller='Vendedor confirmado',affiliate=?,listing=? WHERE id='lattafa-asad'")
  .run(product.link,'https://produto.mercadolivre.com.br/MLB-123456789');
 assert.equal(await confirm(db),true);
 const env={TRAFFIC_DB:db};
 const request=new Request(LINK_GUARD_PREVIEW+'/admin/instagram-feed-preview');
 assert.match(await (await feed({request,env})).text(),/Nenhuma campanha orgânica/);
 assert.equal((await feed({request:new Request('https://meccartplace.pages.dev/admin/instagram-feed-preview'),env})).status,404);
 assert.deepEqual(await signedApprove(db,{id:old.id,version:await publicationFingerprint(old),url:product.link,now,actor}),{published:true});
 const preview=await (await feed({request,env})).text();
 assert.match(preview,/@meccartplace/);assert.ok(preview.includes('/assets/instagram-card-v1.jpg'));
 assert.match(preview,/toque no link da bio/);assert.match(preview,/https:\/\/meli\.la\/TestAsad123/);
 assert.doesNotMatch(preview,/Nenhuma campanha orgânica/);
 const mock={name:product.name,url:product.link,listing:'https://produto.mercadolivre.com.br/MLB-123456789'};
 assert.equal(buildFeedPreview({...mock,caption:'Vá para o link do Story'}),null);
 assert.equal(buildFeedPreview({...mock,caption:'Acesse https://outro.link/a'}),null);
 sql.exec("UPDATE marketing_campaigns SET status='paused'");
 assert.match(await (await feed({request,env})).text(),/Nenhuma campanha orgânica/);
});

test('Navegador mostra a versão exata do banco antes e depois da conferência; não usa a próxima peça',async()=>{
 const {socialReviewPreview}=await import('../lib/social-review-preview.js');
 const {publicationFingerprint}=await import('../lib/review-publication.js');
 const {db,sql,add}=await fixture();
 const row={...old,payload_json:JSON.stringify({productId:product.id,caption,maya:{art:{kind:'text'},headline:'Asad: qual versão?' }})};
 await add(row,true);
 const version=await publicationFingerprint(row);
 let result=await socialReviewPreview(db,row.id,version);
 assert.equal(result.formats.instagram.feed.name,'Asad: qual versão?');
 assert.equal(result.formats.instagram.feed.caption,caption);
 assert.equal(result.affiliate,'');
 assert.deepEqual(Object.keys(result.formats.instagram),['feed']);
 assert.equal(await confirm(db),true);
 result=await socialReviewPreview(db,row.id,version);
 assert.equal(result.affiliate,product.link);
 assert.equal(sql.prepare("SELECT COUNT(*) AS n FROM publication_review_receipts").get().n,0);
 await add(fresh);
 assert.deepEqual(await socialReviewPreview(db,row.id,version),{state:'changed'});
 assert.deepEqual(await socialReviewPreview(db,fresh.id,version),{state:'changed'});
 assert.equal((await socialReviewPreview(db,fresh.id)).affiliate,'');
});

test('Versão da Maya não promete mídia ou formato que não foi salvo',async()=>{
 const {previewFormats}=await import('../lib/social-review-preview.js');
 const p={name:'Redmi',caption:'Link no Story. Publicidade.',disclosure:'Publicidade',scenes:[{time:'0–3 s',text:'Gancho'}]};
 const v=previewFormats({kind:'social_creative'},p,'').instagram;
 assert.equal(v.story.kind,'story');assert.equal(v.reel.kind,'script');
 assert.equal(v.feed,undefined);
 assert.deepEqual(previewFormats({kind:'organic_editorial'},p,''),{});
});
