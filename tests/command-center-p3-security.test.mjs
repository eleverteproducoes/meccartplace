import test from 'node:test';
import assert from 'node:assert/strict';
import { timingSafeEqual } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { onRequest as auth } from '../functions/admin/_middleware.js';
import { onRequestPost as review } from '../functions/admin/review-data.js';
import { onRequestPost as erp, onRequestGet as readErp } from '../functions/admin/erp-data.js';
import { onRequestPost as publishSite } from '../functions/admin/site-release.js';
import { onRequestPost as release } from '../functions/admin/review-publication.js';
import { ensureTeam, generateSeoGuide } from '../lib/ai-team.js';
import { reviewRepresentative } from '../lib/review-preview.js';
import { readSite } from '../lib/site.js';
import { ensureErp, priceStatements } from '../lib/erp.js';
import { ensurePriceReview } from '../lib/erp-price-review.js';

const origin='https://feature-control-theme.meccartplace.pages.dev';
function fixture(t){
 const sql=new DatabaseSync(':memory:');sql.exec(readFileSync('infra/001-foundation.sql','utf8'));sql.exec(readFileSync('infra/005-site-release-preview.sql','utf8'));sql.exec(readFileSync('infra/015-transaction-invariants-preview.sql','utf8'));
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
 t.after(()=>{assert.equal(outbound.mock.callCount(),0);sql.close();});
 const env={TRAFFIC_DB:db,ADMIN_PASSWORD:'fixture-password-not-a-secret-123',SYNC_PRICE_KEY:'fixture-sync-only'};
 const req=(path,handler,body,headers={},base=origin)=>{
  const data={},request=new Request(base+path,{method:body===undefined?'GET':'POST',headers:{Origin:base,'Content-Type':'application/json',Accept:'application/json',...headers},...(body===undefined?{}:{body:JSON.stringify(body)})});
  return auth({request,env,data,next:()=>handler({request,env,data})});
 };
 const login=async()=>{const res=await auth({request:new Request(origin+'/admin/login',{method:'POST',headers:{Origin:origin},body:new URLSearchParams({password:env.ADMIN_PASSWORD})}),env,data:{},next(){throw Error('login should redirect')}});
  assert.equal(res.status,303);return {Cookie:res.headers.get('Set-Cookie').split(';')[0]};};
 const basic={Authorization:'Basic '+btoa('admin:'+env.ADMIN_PASSWORD)};
 return {db,sql,req,login,basic};
}
async function insertProposal(db,id,kind,payload,title=id){
 await db.prepare("INSERT INTO ai_proposals(id,created_at,author_id,kind,title,payload_json,status) VALUES(?,1,'siteeditor',?,?,?,'awaiting_review')").bind(id,kind,title,JSON.stringify(payload)).run();
 if(kind.startsWith('update_'))await db.prepare("INSERT INTO ai_executive_decisions VALUES(?,'support','OK','OK','{}',1)").bind(id).run();
}
test('P3 real middleware: catalog fingerprints cannot move between proposals; stale revision and replay fail closed',async t=>{
 const {db,req,login,basic,sql}=fixture(t);await ensureTeam(db);
 const product=(await readSite(db)).products.find(p=>p.visible);
 await insertProposal(db,'text-a','update_product',{productId:product.id,changes:{description:'Texto de teste A'}});
 await insertProposal(db,'text-b','update_product',{productId:product.id,changes:{description:'Texto de teste B'}});
 const a=await reviewRepresentative(db,'text-a'),b=await reviewRepresentative(db,'text-b');
 assert.notEqual(a.reviewFingerprint,b.reviewFingerprint);
 const body={id:a.id,approve:true,revision:0,reviewFingerprint:a.reviewFingerprint,reviewDecisionVersion:a.reviewDecisionVersion};
 const call=(value=body,headers={},base=origin)=>req('/admin/review-data',review,value,headers,base);
 assert.equal((await call()).status,401);
 assert.equal((await call({...body,catalogGrant:{},actor:'forged'},basic)).status,403);
 const session=await login();
 assert.equal((await call({...body,id:b.id},session)).status,409);
 assert.equal((await call({...body,revision:1},session)).status,409);
 assert.equal((await call(body,{...session,Origin:'https://wrong.example'})).status,403);
 assert.equal((await readSite(db)).revision,0);
 // No price exists. Approval is independent and must not alter the site until explicit application.
 const approved=await call(body,session);assert.equal(approved.status,200,await approved.clone().text());
 const approvedData=await approved.json();assert.equal(approvedData.status,'reviewed');
 assert.equal((await readSite(db)).revision,0);
 const apply={id:approvedData.release.id,fingerprint:approvedData.release.fingerprint,action:'publish',confirmed:true};
 assert.equal((await req('/admin/site-release',publishSite,apply,basic)).status,403);
 const published=await req('/admin/site-release',publishSite,apply,session);assert.equal(published.status,200,await published.clone().text());
 assert.equal((await req('/admin/site-release',publishSite,apply,session)).status,409);
 assert.equal((await readSite(db)).revision,1);
 assert.equal((await readSite(db)).products.find(p=>p.id===product.id).description,'Texto de teste A');
 assert.equal((await call(body,session)).status,409);
 assert.equal((await call({id:b.id,approve:true,revision:0,reviewFingerprint:b.reviewFingerprint,reviewDecisionVersion:b.reviewDecisionVersion},session)).status,409);
 assert.equal(sql.prepare("SELECT status FROM ai_proposals WHERE id='text-b'").get().status,'awaiting_review');
});
test('P3 real middleware: price selected ID+fingerprint, session, exact confirmation and replay; unrelated SEO is independent',async t=>{
 const {db,req,login,basic,sql}=fixture(t);await ensureErp(db);sql.exec(readFileSync('infra/production-erp-price-review.sql','utf8'));await ensurePriceReview(db);await ensureTeam(db);
 const site=await readSite(db),products=site.products.filter(p=>p.visible).slice(0,2);
 assert.equal(products.length,2);
 for(let i=0;i<products.length;i++) await db.batch(priceStatements(db,products[i],10000+i,'mercadolivre','win-collector',Date.now(),undefined,true));
 const session=await login();
 const read=await req('/admin/erp-data',readErp,undefined,session);assert.equal(read.status,200);
 const [a,b]= (await read.json()).decisions.filter(x=>x.priceReview?.eligible);
 assert.ok(a&&b);const row={id:a.id,fingerprint:a.priceReview.fingerprint};
 const body={action:'approve_selected_pricing',confirmed:true,rows:[row]};
 const send=(value=body,headers=session)=>req('/admin/erp-data',erp,value,headers);
 assert.equal((await send({action:'approve_all_pricing'})).status,409);
 assert.equal((await send(body,{'x-sync-key':'fixture-sync-only'})).status,401);
 assert.equal((await send(body,basic)).status,403);
 assert.equal((await send({...body,confirmed:false})).status,400);
 assert.equal((await send({...body,rows:[{id:b.id,fingerprint:row.fingerprint}]})).status,409);
 assert.equal(sql.prepare('SELECT COUNT(*) n FROM erp_price_review_audit').get().n,0);
 assert.equal((await send()).status,200);
 assert.equal((await send()).status,409);
 const receipt=sql.prepare('SELECT actor FROM erp_price_review_audit').get();assert.match(receipt.actor,/^admin-session:[a-f0-9]{64}$/);
 assert.equal(sql.prepare('SELECT outcome_status FROM decision_logs WHERE id=?').get(b.id).outcome_status,'pending');
 await insertProposal(db,'seo-independent','update_seo',{fields:{seoTitle:'SEO de teste sem preço'}});
 const proposal=await reviewRepresentative(db,'seo-independent');
 const answer=await req('/admin/review-data',review,{id:proposal.id,approve:true,revision:(await readSite(db)).revision,reviewFingerprint:proposal.reviewFingerprint,reviewDecisionVersion:proposal.reviewDecisionVersion},session);
 assert.equal(answer.status,200,await answer.clone().text());
 const approved=await answer.json();assert.equal(approved.status,'reviewed');
 assert.notEqual((await readSite(db)).fields.seoTitle,'SEO de teste sem preço');
 const published=await req('/admin/site-release',publishSite,{id:approved.release.id,fingerprint:approved.release.fingerprint,action:'publish',confirmed:true},session);
 assert.equal(published.status,200,await published.clone().text());
 assert.equal((await readSite(db)).fields.seoTitle,'SEO de teste sem preço');
 assert.equal(sql.prepare('SELECT outcome_status FROM decision_logs WHERE id=?').get(b.id).outcome_status,'pending');
});
test('P3 Sala entry: unauthenticated, cross-origin, incomplete version and unapproved record cannot release',async t=>{
 const {db,req,login}=fixture(t);await ensureTeam(db);await insertProposal(db,'awaiting-story','organic_editorial',{productId:'lattafa-asad',caption:'Teste sem publicação'});
 const body={action:'prepare',id:'awaiting-story',version:'a'.repeat(64)};
 assert.equal((await req('/admin/review-publication',release,body)).status,401);
 const session=await login();
 assert.equal((await req('/admin/review-publication',release,body,{...session,Origin:'https://wrong.example'})).status,403);
 assert.equal((await req('/admin/review-publication',release,{...body,version:'bad'},session)).status,400);
 assert.equal((await req('/admin/review-publication',release,{...body,action:'record',confirmed:false},session)).status,400);
 assert.equal((await req('/admin/review-publication',release,body,session)).status,409);
 assert.equal((await req('/admin/review-publication',release,body,session,'https://meccartplace.pages.dev')).status,404);
});


test('C2 guide approval is private until second exact click; stale base/guide and replay are rejected',async t=>{
 const {db,req,login,sql}=fixture(t);await ensureTeam(db);
 sql.exec(readFileSync('infra/008-site-release-guard-preview.sql','utf8'));
 const session=await login();
 const site=await readSite(db), product=site.products.find(p=>p.visible);
 const draft=await generateSeoGuide({TRAFFIC_DB:db},product.id,{site,stage:true});
 const entry=await reviewRepresentative(db,draft.id);
 const body={id:entry.id,approve:true,revision:site.revision,reviewFingerprint:entry.reviewFingerprint,reviewDecisionVersion:entry.reviewDecisionVersion};
 const approve=value=>req('/admin/review-data',review,value,session);
 assert.equal((await approve({...body,revision:undefined})).status,409);
 assert.equal((await approve({...body,revision:site.revision+1})).status,409);
 sql.exec("CREATE TRIGGER silent_proposal_review BEFORE UPDATE ON ai_proposals WHEN NEW.status='reviewed' BEGIN SELECT RAISE(IGNORE); END;");
 const denied=await approve(body);assert.equal(denied.status,503);
 assert.equal(sql.prepare('SELECT count(*) n FROM site_release_requests').get().n,0);
 sql.exec('DROP TRIGGER silent_proposal_review');
 const response=await approve(body);assert.equal(response.status,200,await response.clone().text());
 const result=await response.json();assert.equal(result.status,'reviewed');
 assert.equal(sql.prepare('SELECT COUNT(*) AS n FROM seo_guides').get().n,0);
 assert.equal(sql.prepare('SELECT COUNT(*) AS n FROM site_versions').get().n,0);
 assert.equal((await approve(body)).status,409);
 const apply={id:result.release.id,fingerprint:result.release.fingerprint,action:'publish',confirmed:true};
 assert.equal((await req('/admin/site-release',publishSite,{...apply,fingerprint:'f'.repeat(64)},session)).status,409);
 sql.exec("CREATE TRIGGER silent_guide BEFORE INSERT ON seo_guides BEGIN SELECT RAISE(IGNORE); END;");
 assert.equal((await req('/admin/site-release',publishSite,apply,session)).status,503);
 assert.equal(sql.prepare('SELECT COUNT(*) AS n FROM seo_guides').get().n,0);
 assert.equal(sql.prepare('SELECT status FROM site_release_requests WHERE id=?').get(result.release.id).status,'approved');
 sql.exec('DROP TRIGGER silent_guide');
 const published=await req('/admin/site-release',publishSite,apply,session);
 assert.equal(published.status,200,await published.clone().text());
 assert.equal(sql.prepare('SELECT COUNT(*) AS n FROM seo_guides').get().n,1);
 assert.equal(sql.prepare('SELECT COUNT(*) AS n FROM site_versions').get().n,0);
 assert.equal(sql.prepare('SELECT status FROM ai_proposals WHERE id=?').get(entry.id).status,'applied');
 assert.equal((await req('/admin/site-release',publishSite,apply,session)).status,409);
});

test('C2 catalog approval preserves original state and second click revalidates CEO and site revision',async t=>{
 const {db,req,login,sql}=fixture(t);await ensureTeam(db);
 const site=await readSite(db), product=site.products.find(p=>p.visible);
 const session=await login();
 const decide=async(id,description)=>{
  await insertProposal(db,id,'update_product',{productId:product.id,changes:{description}});
  const row=await reviewRepresentative(db,id);
  const res=await req('/admin/review-data',review,{id,approve:true,revision:site.revision,reviewFingerprint:row.reviewFingerprint,reviewDecisionVersion:row.reviewDecisionVersion},session);
  assert.equal(res.status,200,await res.clone().text());return (await res.json()).release;
 };
 const a=await decide('release-a','Descrição de teste A');
 const b=await decide('release-b','Descrição de teste B');
 assert.equal((await readSite(db)).revision,site.revision);
 assert.equal(sql.prepare("SELECT COUNT(*) AS n FROM site_release_requests WHERE status='approved'").get().n,2);
 const apply=r=>req('/admin/site-release',publishSite,{id:r.id,fingerprint:r.fingerprint,action:'publish',confirmed:true},session);
 sql.prepare("UPDATE ai_executive_decisions SET outcome='veto' WHERE proposal_id='release-a'").run();
 assert.equal((await apply(a)).status,409);
 assert.equal((await readSite(db)).revision,site.revision);
 assert.equal((await apply(b)).status,200);
 assert.equal((await readSite(db)).revision,site.revision+1);
 assert.equal((await readSite(db)).products.find(p=>p.id===product.id).description,'Descrição de teste B');
 assert.equal((await apply(a)).status,409);
 assert.equal(sql.prepare("SELECT status FROM ai_proposals WHERE id='release-a'").get().status,'reviewed');
});

test('C2 proposals fail closed without migration and revalidate guide destination, content and approval',async t=>{
 const {db,req,login,sql}=fixture(t);await ensureTeam(db);
 const session=await login();
 const site=await readSite(db),product=site.products.find(p=>p.visible);
 const draft=await generateSeoGuide({TRAFFIC_DB:db},product.id,{site,stage:true});
 const before=await reviewRepresentative(db,draft.id),payload=JSON.parse(before.payload_json);
 const bodyFor=row=>({id:row.id,approve:true,revision:site.revision,reviewFingerprint:row.reviewFingerprint,reviewDecisionVersion:row.reviewDecisionVersion});
 const approve=row=>req('/admin/review-data',review,bodyFor(row),session);
 sql.exec('DROP TABLE site_release_requests');
 assert.equal((await approve(before)).status,503);
 assert.equal(sql.prepare('SELECT status FROM ai_proposals WHERE id=?').get(before.id).status,'awaiting_review');
 assert.equal(sql.prepare('SELECT COUNT(*) AS n FROM seo_guides').get().n,0);
 sql.exec(readFileSync('infra/005-site-release-preview.sql','utf8'));
 await insertProposal(db,'evil-guide','seo_guide',{...payload,bodyHtml:'<section><script>alert(1)</script></section>'});
 assert.equal((await approve(await reviewRepresentative(db,'evil-guide'))).status,409);
 const success=await approve(before);assert.equal(success.status,200,await success.clone().text());
 const result=(await success.json()).release;
 // Another guide has appeared at the same slug since approval; do not overwrite it.
 sql.prepare("INSERT INTO seo_guides(id,slug,title,summary,body_html,product_ids_json,faq_json,updated_at) VALUES(?,?,?,?,?,?,?,?)").run('other',payload.slug,'Conteúdo independente','Resumo','<p>Outra versão</p>','[]','[]',1);
 const apply=()=>req('/admin/site-release',publishSite,{id:result.id,fingerprint:result.fingerprint,action:'publish',confirmed:true},session);
 assert.equal((await apply()).status,409);
 assert.equal(sql.prepare('SELECT title FROM seo_guides WHERE slug=?').get(payload.slug).title,'Conteúdo independente');
 // Restore the test-only baseline; a mutation to original approval still prevents apply.
 sql.prepare('DELETE FROM seo_guides WHERE slug=?').run(payload.slug);
 sql.prepare('UPDATE ai_proposals SET votes_json=? WHERE id=?').run(JSON.stringify({newVote:true}),before.id);
 assert.equal((await apply()).status,409);
 assert.equal(sql.prepare('SELECT COUNT(*) AS n FROM seo_guides').get().n,0);
});

test('C2 reference-photo release revalidates local media and licensed feed record before application',async t=>{
 const {db,req,login,sql}=fixture(t);await ensureTeam(db);
 const {ensureMedia}=await import('../lib/media.js');
 const {ensureShopeeReference}=await import('../lib/shopee-reference.js');
 await ensureMedia(db);await ensureShopeeReference(db);
 const site=await readSite(db), product=site.products.find(p=>p.id==='redmi-buds-6-play');
 const mediaId='f'.repeat(64),imageUrl='/media/'+mediaId+'.webp',listing='https://shopee.com.br/product/1/2';
 const now=Date.now();
 sql.prepare("INSERT INTO media_library(id,name,size,created,bytes) VALUES(?,?,?,?,?)").run(mediaId,'fixture.webp',3,now,Buffer.from('abc'));
 const signature=JSON.stringify([product.id,product.name,product.category,product.description,product.link]);
 sql.prepare("INSERT INTO shopee_photo_reference(product_id,signature,listing,seller,title,models,images_json,collected_at,version,approved_image,rights,media) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)").run(product.id,signature,listing,'Loja teste',product.name,'','[]',now,2,'https://cf.shopee.com.br/file/test.jpg','Direito de uso por fixture',imageUrl);
 const payload={productId:product.id,sourceLink:product.link,imageUrl,imageUrls:[imageUrl],feedVersion:2,feedListing:listing};
 const id='feed-release';
 const votes=Object.fromEntries(['researcher','producthunter','priceintel','analyst','publisher'].map(v=>[v,{approve:true,reason:'Teste independente'}]));
 sql.prepare("INSERT INTO ai_proposals(id,created_at,author_id,kind,title,payload_json,votes_json,status) VALUES(?,?,'siteeditor','add_gallery_images',?,?,?,'awaiting_review')").run(id,now,'Nova imagem de referência',JSON.stringify(payload),JSON.stringify(votes));
 sql.prepare("INSERT INTO ai_executive_decisions VALUES(?,'support','OK','OK','{}',?)").run(id,now);
 const session=await login(),entry=await reviewRepresentative(db,id);
 const approve=await req('/admin/review-data',review,{id,approve:true,revision:site.revision,reviewFingerprint:entry.reviewFingerprint,reviewDecisionVersion:entry.reviewDecisionVersion},session);
 assert.equal(approve.status,200,await approve.clone().text());
 const r=(await approve.json()).release;
 assert.equal((await readSite(db)).revision,site.revision);
 const publish=()=>req('/admin/site-release',publishSite,{id:r.id,action:'publish',fingerprint:r.fingerprint,confirmed:true},session);
 sql.prepare("UPDATE shopee_photo_reference SET rights='' WHERE product_id=?").run(product.id);
 assert.equal((await publish()).status,409);
 sql.prepare("UPDATE shopee_photo_reference SET rights=? WHERE product_id=?").run('Direito de uso por fixture',product.id);
 sql.prepare('DELETE FROM media_library WHERE id=?').run(mediaId);
 assert.equal((await publish()).status,409);
 assert.equal((await readSite(db)).revision,site.revision);
 assert.equal(sql.prepare('SELECT status FROM ai_proposals WHERE id=?').get(id).status,'reviewed');
});
