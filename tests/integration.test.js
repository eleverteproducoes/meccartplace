import './maya-motion-cases.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { timingSafeEqual } from 'node:crypto';
import { readFileSync,readdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { initialSite } from '../lib/defaults.js';
import { validSite,readSite,hydrateSite } from '../lib/site.js';
import { reorderMain } from '../lib/page-layout.js';
import { validBrand,brandCSS,appearanceDefaults } from '../assets/brand-model.js';
import { parseCSV,assessImport } from '../assets/import-model.js';
import { backupOf,parseBackup,ensureAudit } from '../lib/security.js';
import { createEntry,transitionEntry,ensureFinance,financeData } from '../lib/finance.js';
import { summarize,cents,today } from '../assets/finance-model.js';
import { ensureMarketing,saveCampaign,recordCampaign,marketingData } from '../lib/marketing.js';
import { ensureJobs,setRule,runJob,jobStatus } from '../lib/jobs.js';
import { collect } from '../lib/intelligence.js';
import { onRequest as middleware,publicPath } from '../functions/_middleware.js';
import { onRequest as adminAuth } from '../functions/admin/_middleware.js';
import { onRequestPut } from '../functions/admin/site.js';
import { approvedGallery, scanOffers } from '../lib/offers.js';
import { decisionMemory, measureDecisionMemory } from '../lib/decision-memory.js';
import { publicProductPhotos, searchPublicGallery } from '../lib/public-gallery.js';
import { ensureTeam, runAgent, runAgentTask, runTeamRound, teamStatus, reviewAgentUpdate } from '../lib/ai-team.js';
import { instagramOffer } from '../assets/marketing-model.js';
import { ensureOfferHistory, priceHistory, recordPrice } from '../lib/offer-history.js';
import { oauthRedirect } from '../lib/meli-oauth.js';
import { onRequestGet as startOAuth } from '../functions/admin/oauth/start.js';
import { ensureSocial, listSocial, saveOAuthToken, socialAccessToken } from '../lib/social-oauth.js';
import { onRequestGet as startSocialOAuth } from '../functions/admin/social-data.js';
import { researchApprovedProduct, extractWebCitations } from '../lib/public-web-research.js';

function db(){
 const sqlite=new DatabaseSync(':memory:');
 sqlite.exec(readFileSync('infra/001-foundation.sql','utf8'));
 class Statement{
  constructor(sql,args=[]){this.sql=sql;this.args=args}
  bind(...args){return new Statement(this.sql,args)}
  async first(){return sqlite.prepare(this.sql).get(...this.args)??null}
  async all(){return {results:sqlite.prepare(this.sql).all(...this.args)}}
  async run(){return {meta:{changes:Number(sqlite.prepare(this.sql).run(...this.args).changes)}}}
 }
 return {prepare:s=>new Statement(s),async batch(stmts){sqlite.exec('BEGIN');try{const out=[];for(const s of stmts){const statement=sqlite.prepare(s.sql);out.push(/^\s*SELECT\b/i.test(s.sql)?{results:statement.all(...s.args)}:{meta:{changes:Number(statement.run(...s.args).changes)}});}sqlite.exec('COMMIT');return out}catch(e){sqlite.exec('ROLLBACK');throw e}},close:()=>sqlite.close()};
}
// Authorized, exact marketplace fixtures for Preview review tests. No network escapes the mock.
async function liveFixture(t,env,productId,{amount=159.90}={}){
 const product=(await readSite(env.TRAFFIC_DB)).products.find(x=>x.id===productId);
 const state={amount,available:1,catalogId:'MLB234567890',changed:false,calls:[]};
 const item='MLB123456789',seller=12345;
 env.MELI_ACCESS_TOKEN='test-review-token';
 env.MELI_AFFILIATE_OFFERS=JSON.stringify({[product.id]:{catalogId:state.catalogId,offers:[{itemId:item,link:product.link}]}});
 t.mock.method(globalThis,'fetch',async url=>{
  const u=new URL(url);assert.equal(u.origin,'https://api.mercadolibre.com');
  state.calls.push(u.pathname);
  if(u.pathname==='/users/'+seller)return Response.json({id:seller,seller_reputation:{level_id:'5_green'}});
  if(u.pathname==='/items/'+item+'/sale_price')return Response.json({amount:state.amount,currency_id:'BRL',
    conditions:{eligible:true,context_restrictions:['channel_marketplace']}});
  if(u.pathname==='/items/'+item+'/description')return Response.json({plain_text:product.description});
  if(u.pathname==='/items/'+item)return Response.json({id:item,catalog_product_id:state.changed?'MLB999999999':state.catalogId,
    status:'active',condition:'new',available_quantity:state.available,seller_id:seller,title:product.name});
  throw Error('Unexpected marketplace endpoint');
 });
 return {product,state};
}
async function allowFixtureReview(post,env,req,path,item){
 const res=await post({env,request:req(path,{id:item.id,action:'verify_live',reviewFingerprint:item.reviewFingerprint})});
 assert.equal(res.status,200,await res.clone().text());
 const body=await res.json();assert.equal(body.ok,true,JSON.stringify(body));
 return body.evidence.handle;
}

test('default catalog, brand and real template reorder',()=>{
 const site={revision:0,...initialSite};
 assert.ok(validSite(site));assert.ok(validBrand(site.fields));
 assert.ok(brandCSS(site.fields).includes('body[data-store-theme]'));
 const html=readFileSync('index.html','utf8'), reordered=reorderMain(html,'about,how,featured,catalog');
 assert.notEqual(reordered,html);
 assert.ok(reordered.indexOf('id="sobre"')<reordered.indexOf('id="categorias"'));
 assert.equal(reorderMain(html,'bad'),html);
});
test('banner and text controls preserve legacy drafts and validate contrast',()=>{
 const oldFields={...initialSite.fields};
 for(const key of Object.keys(appearanceDefaults))delete oldFields[key];
 const site=hydrateSite(3,{fields:oldFields,products:initialSite.products});
 assert.equal(site.fields.brandBanner,'split');
 assert.ok(validSite(site));
 const fields={...site.fields,brandTextMode:'custom',brandLightText:'#243144',brandDarkText:'#E7DFC7',brandBanner:'wide',brandBannerFocus:'bottom'};
 assert.ok(validSite({...site,fields}));
 assert.match(brandCSS(fields),/--banner-focus:bottom/);
 assert.match(brandCSS(fields),/color:#243144/);
 assert.match(brandCSS(fields),/color:#E7DFC7/);
 assert.equal(validBrand({...fields,brandLightText:'#FFFFFF'}),false);
 assert.equal(validBrand({...fields,brandDarkText:'#171719'}),false);
 assert.equal(validBrand({...fields,brandBanner:'unknown'}),false);
 assert.equal(validBrand({...fields,brandBannerFocus:'invalid'}),false);
});
test('CSV imports quoted fields and blocks duplicates',()=>{
 const rows=parseCSV('nome;categoria;descricao;imagem;link;visivel\nPerfume;;"Descrição; teste";https://images.unsplash.com/a;https://meli.la/abc;sim');
 assert.equal(rows[0].product.category,'Perfumes');
 assert.equal(assessImport(rows,[])[0].status,'ready');
 assert.equal(assessImport(rows,[rows[0].product])[0].status,'duplicate');
});
test('security: preserve route CSP and block repository paths',async()=>{
 assert.equal(publicPath('/lib/defaults.js'),false);
 assert.equal(publicPath('/wrangler.toml'),false);
 assert.equal(publicPath('/index-backup.html'),false);
 const policy="default-src 'self'; style-src 'self' 'unsafe-inline'";
 const r=await middleware({request:new Request('https://example.test/admin'),next:async()=>new Response('admin',{headers:{'Content-Security-Policy':policy}})});
 assert.equal(r.headers.get('Content-Security-Policy'),policy);
 const blocked=await middleware({request:new Request('https://example.test/lib/defaults.js'),next:()=>{throw Error('must not serve')}});
 assert.equal(blocked.status,404);
 const unauthorized=await adminAuth({request:new Request('https://example.test/admin'),env:{ADMIN_PASSWORD:'x'.repeat(40)},next:()=>{throw Error('must not serve')}});
 assert.equal(unauthorized.status,401);
});
test('site publication, audit and backup roundtrip',async()=>{
 const d=db();try{
 const site=await readSite(d);assert.equal(site.revision,0);
 const changed={...site,fields:{...site.fields,headline:'Teste de integração'}};
 const request=new Request('https://example.test/admin/site',{method:'PUT',headers:{Origin:'https://example.test','Content-Type':'application/json','Content-Length':String(Buffer.byteLength(JSON.stringify(changed)))},body:JSON.stringify(changed)});
 const result=await onRequestPut({request,env:{TRAFFIC_DB:d}});assert.equal(result.status,200);
 const current=await readSite(d);assert.equal(current.revision,1);
 assert.equal(current.fields.headline,'Teste de integração');
 assert.ok((await d.prepare('SELECT published_at FROM publication_audit WHERE revision=1').first()).published_at);
 assert.equal(parseBackup(backupOf(current),2).revision,2);
 }finally{d.close()}
});
test('finance: approval is not cash; paid and received are cash',async()=>{
 const d=db();try{await ensureFinance(d);const day=today(),month=day.slice(0,7),id=crypto.randomUUID();
 const commission={kind:'commission',category:'Mercado Livre',description:'Comissão',amount:cents('100,00'),status:'estimated',event_date:day,cash_date:null};
 assert.ok(await createEntry(d,commission,id));assert.ok(await transitionEntry(d,id,1,'approved',null));
 assert.equal(summarize((await financeData(d,month)).entries,month).received,0);
 assert.ok(await transitionEntry(d,id,2,'received',day));assert.equal(await transitionEntry(d,id,2,'cancelled',null),false);
 assert.ok(await createEntry(d,{kind:'expense',category:'Domínio',description:'Despesa',amount:2500,status:'paid',event_date:day,cash_date:day},crypto.randomUUID()));
 const data=await financeData(d,month);assert.equal(summarize(data.entries,month).net,7500);assert.equal(data.history.length,4);
 }finally{d.close()}
});
test('campaign attribution only for active campaigns',async()=>{
 const d=db();try{await ensureMarketing(d);
 const c={id:'c-'+'a'.repeat(24),name:'Teste',channel:'instagram',medium:'social',status:'active',date:today(),caption:'',target:'catalog'};
 assert.ok(await saveCampaign(d,c,0));await recordCampaign(d,c.id,'view');await recordCampaign(d,c.id,'lattafa-asad');
 assert.ok(await saveCampaign(d,{...c,status:'paused'},1));await recordCampaign(d,c.id,'view');
 const s=await marketingData(d,7);assert.equal(s.views,1);assert.equal(s.clicks,1);
 }finally{d.close()}
});
test('Instagram draft uses the verified price and remains a planned campaign',async()=>{
 const product=initialSite.products.find(p=>p.id==='lattafa-asad');
 const draft=instagramOffer(product,'149,90','2026-12-11');
 assert.match(draft.caption,/Lattafa Asad/);
 assert.match(draft.caption,/11\/12\/2026.*149,90/);
 assert.match(draft.caption,/link de afiliado/);
 assert.equal(instagramOffer(product,'0','2026-12-11'),null);
 assert.equal(instagramOffer(product,'149,90','2026-02-30'),null);
 assert.equal(instagramOffer({id:'invalid',name:'Teste'},'149,90','2026-12-11'),null);
 const d=db();
 try{
  await ensureMarketing(d);
  const campaign={id:'c-'+'c'.repeat(24),name:product.name,channel:'instagram',medium:'social',status:'planned',date:'2026-12-11',target:product.id,caption:draft.caption};
  assert.ok(await saveCampaign(d,campaign,0));
  await recordCampaign(d,campaign.id,'view');
  const result=await marketingData(d,7);
  assert.equal(result.items[0].caption,draft.caption);
  assert.equal(result.items[0].status,'planned');
  assert.equal(result.views,0);
 }finally{d.close()}
});
test('manual prices are idempotent and stay with the catalog affiliate link',async()=>{
 const d=db();
 const product=initialSite.products.find(p=>p.id==='lattafa-asad');
 const first={id:crypto.randomUUID(),amount:14990};
 try{
  assert.deepEqual(await priceHistory(d,product),[]);
  assert.ok(await recordPrice(d,product,first));
  assert.ok(await recordPrice(d,product,first));
  assert.equal((await priceHistory(d,product)).length,1);
  assert.equal(await recordPrice(d,product,{id:crypto.randomUUID(),amount:0}),false);
  assert.ok(await recordPrice(d,product,{id:crypto.randomUUID(),amount:12990}));
  assert.deepEqual((await priceHistory(d,product)).map(row=>row.amount).sort(),[12990,14990]);
  assert.deepEqual(await priceHistory(d,{...product,link:'https://meli.la/outro'}),[]);
 }finally{d.close()}
});
test('job rules, backup and executive report integrate with D1 schema',async()=>{
 const d=db(),env={TRAFFIC_DB:d};try{await ensureJobs(d);
 assert.ok(await setRule(d,'offers',false,30));
 assert.ok(await runJob(env,'catalog'));assert.ok(await runJob(env,'backup'));assert.ok(await runJob(env,'report'));
 const s=await jobStatus(d);assert.equal(s.backups.length,1);assert.equal(s.history.length,3);assert.ok(s.history.every(r=>r.status==='ok'));
 const result=await collect(env);assert.ok(result.available.catalog);assert.equal(result.catalog.total,initialSite.products.length);assert.ok(result.alerts.some(a=>a.id==='worker'));
 assert.equal((await d.prepare('SELECT COUNT(*) AS total FROM intelligence_reports').first()).total,1);
 }finally{d.close()}
});
test('every administrative module renders one active route and valid navigation destinations',async()=>{
 const pages=['index','inteligencia','editor','ofertas','equipe','revisoes','recomendacoes','sala',
  'marketing','conexoes','financeiro','erp','automacoes','seguranca','infraestrutura','criativos','publicacao','vitrine-criativos','parceiros'];
 const rendered=new Map();
 for(const name of pages){
  const {onRequestGet}=await import('../functions/admin/'+name+'.js');
  const html=await (await onRequestGet({env:{}})).text();
  const path=name==='index'?'/admin':'/admin/'+name;
  assert.ok(html.includes('class="sidebar"'),name);
  assert.ok(html.includes('admin-theme.js'),name);
  assert.equal([...html.matchAll(/aria-current="page"/g)].length,1,path);
  const active = name === 'editor' ? path + '#catalogo' : path;
  assert.ok(html.includes('href="'+active+'" aria-current="page"'),path);
  const ids=[...html.matchAll(/\sid="([^"]+)"/g)].map(match=>match[1]);
  assert.equal(new Set(ids).size,ids.length,'Duplicate IDs in '+path);
  rendered.set(path,{html,ids:new Set(ids)});
  for(const m of html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)){
   const assetPath=m[1].split('?')[0];
   assert.doesNotThrow(()=>readFileSync('.'+assetPath),name+': '+assetPath);
  }
 }
 for(const [path,{html}] of rendered){
  const sidebar=html.match(/<nav id="admin-navigation".*?<\/nav>/s)[0];
  const hrefs = [...sidebar.matchAll(/href="([^"]+)"/g)].map(match => match[1]);
  assert.equal(new Set(hrefs).size, hrefs.length, path);
  assert.deepEqual(new Set(hrefs.map(href => href.split('#')[0])), new Set(rendered.keys()), path);
  for(const m of html.matchAll(/<a\b[^>]*\shref="([^"]+)"/g)){
   const url=new URL(m[1],'https://preview.example.test'+path);
   if(url.origin!=='https://preview.example.test'||url.pathname==='/')continue;
   const target=rendered.get(url.pathname);
   if(!target){
    if(['/admin/logout','/links','/guia','/privacidade','/termos'].includes(url.pathname))continue;
    assert.ok(url.pathname.startsWith('/admin/'),url.pathname);
    assert.doesNotThrow(()=>readFileSync('functions'+url.pathname+'.js'),path+' → '+m[1]);
   }
   if(url.hash)assert.ok(target?.ids.has(url.hash.slice(1)),path+' → '+m[1]);
  }
 }
});

test('team starts independent roles together and prevents duplicate execution',async t=>{
 const d=db();
 const env={TRAFFIC_DB:d,GEMINI_API_KEY:'fixture'};
 const calls=[];
 const both=Promise.withResolvers();
 const release=Promise.withResolvers();
 t.mock.method(globalThis,'fetch',async(url,options)=>{
  const instruction=JSON.parse(options.body).systemInstruction.parts[0].text;
  calls.push(instruction);
  if(calls.length===2)both.resolve();
  await release.promise;
  return Response.json({candidates:[{content:{parts:[{text:JSON.stringify({title:'Concluído',summary:'Curadoria',detail:'Parcerias'})}]}}]});
 });
 let round;
 try{
  await ensureTeam(d);
  await d.prepare("UPDATE ai_agents SET enabled=0 WHERE id NOT IN ('researcher','partnerhunter')").run();
  round=runTeamRound(env);
  await Promise.race([both.promise,new Promise((_,reject)=>setTimeout(()=>reject(Error('As duas funções não começaram em paralelo')),1500).unref())]);
  assert.equal((await runAgent(env,'researcher')).status,'busy');
  assert.equal(calls.filter(text=>text.includes('Pesquisadora')).length,1);
  assert.equal(calls.filter(text=>text.includes('Caçador de Parcerias')).length,1);
  release.resolve();
  const results=await round;
  assert.deepEqual(results.map(r=>[r.id,r.status]).sort(),[['partnerhunter','ok'],['researcher','warning']]);
  assert.equal((await teamStatus(d)).logs.length,2);
  assert.deepEqual(await runTeamRound(env,'scheduled'),[]);
 }finally{
  release.resolve();
  await round?.catch(()=>{});
  d.close();
 }
});

test('event agents wait for work and a verified price produces only one draft',async()=>{
 const d=db(),env={TRAFFIC_DB:d};
 try{
  await ensureTeam(d);
  await d.prepare("UPDATE ai_agents SET enabled=0 WHERE id NOT IN ('copywriter','siteeditor','publisher','ceo')").run();
  assert.deepEqual(await runTeamRound(env,'scheduled'),[]);
  const product=initialSite.products.find(p=>p.id==='lattafa-asad');
  await recordPrice(d,{...product,link:'https://meli.la/other'},{id:crypto.randomUUID(),amount:14990});
  assert.deepEqual(await runTeamRound(env,'scheduled'),[]);
  await recordPrice(d,product,{id:crypto.randomUUID(),amount:12990});
  assert.deepEqual((await runTeamRound(env,'scheduled')).map(result=>[result.id,result.status]),[['copywriter','ok']]);
  assert.equal((await marketingData(d,30)).items.length,0);
  const draft=(await teamStatus(d)).proposals[0];
  assert.equal(draft.status,'awaiting_review');
  assert.deepEqual(await runTeamRound(env,'scheduled'),[]);
  assert.equal(await reviewAgentUpdate(env,draft.id,true),true);
  assert.equal(await reviewAgentUpdate(env,draft.id,true),false);
  const saved=(await marketingData(d,30)).items;
  assert.equal(saved.length,1);
  assert.equal(saved[0].status,'planned');
  assert.match(saved[0].caption,/129,90/);
  assert.deepEqual(await runTeamRound(env,'scheduled'),[]);
 }finally{d.close()}
});

test('Helena audits each new revision without publishing another one',async t=>{
 const d=db(),env={TRAFFIC_DB:d,GEMINI_API_KEY:'fixture'};
 const request=t.mock.method(globalThis,'fetch',async()=>Response.json({candidates:[{content:{parts:[{text:'{"reason":"Sugestão de SEO","seoTitle":"Título alternativo"}'}]}}]}));
 try{
  await ensureTeam(d);
  await d.prepare("UPDATE ai_agents SET enabled=0 WHERE id<>'publisher'").run();
  await d.prepare('INSERT INTO site_versions(revision,content) VALUES(1,?)').bind(JSON.stringify(initialSite)).run();
  assert.equal((await runTeamRound(env,'scheduled'))[0].status,'ok');
  assert.equal((await readSite(d)).revision,1);
  assert.deepEqual(await runTeamRound(env,'scheduled'),[]);
  assert.equal(request.mock.callCount(),1);
 }finally{d.close()}
});

test('photo council keeps all five votes and applies the approved revision once',async t=>{
 const d=db(),env={TRAFFIC_DB:d,GEMINI_API_KEY:'fixture'};
 t.mock.method(globalThis,'fetch',async(_url,options)=>{
  const body=JSON.parse(options.body);
  const instruction=body.systemInstruction.parts[0].text;
  const output=instruction.includes('três pareceres')?{advisers:{siteeditor:'Viável',copywriter:'Coerente',partnerhunter:'Aderente'}}:
   instruction.includes('cadeira de CEO')?{verdict:'support',rationale:'Consenso com evidência.',lesson:'Conferir a foto no anúncio.'}:
   {approve:true,reason:'Validada'};
  return Response.json({candidates:[{content:{parts:[{text:JSON.stringify(output)}]}}]});
 });
 try{
  await ensureTeam(d);
  await d.prepare("INSERT INTO ai_proposals(id,created_at,author_id,kind,title,payload_json) VALUES(?,1,'siteeditor','update_image',?,?)")
   .bind('fixture-photo','Atualizar visual',JSON.stringify({target:'banner',imageUrl:initialSite.fields.featuredImage})).run();
  await Promise.all([runAgentTask(env,'siteeditor','convene_council'),runAgentTask(env,'siteeditor','convene_council')]);
  const stored=(await teamStatus(d)).proposals[0];
  assert.equal(stored.status,'awaiting_review');
  assert.equal(stored.executive_outcome,'support');
  assert.equal(Object.keys(stored.executiveArguments.advisers).length,3);
  assert.equal((await readSite(d)).revision,0);
  assert.equal(await approveCatalogFixture(t,env,stored.id),true);
  assert.equal(Object.values(stored.votes).filter(vote=>vote.approve).length,5);
  const site=await readSite(d);
  assert.equal(site.revision,1);
  assert.equal(site.fields.banner,initialSite.fields.featuredImage);
 }finally{d.close()}
});

test('council skips an unchanged image and keeps strategic decisions out of publication',async t=>{
 const d=db(),env={TRAFFIC_DB:d};
 try{
  await ensureTeam(d);
  const insert=d.prepare("INSERT INTO ai_proposals(id,created_at,author_id,kind,title,payload_json,status) VALUES(?,1,'siteeditor',?,? ,?,'approved')");
  await insert.bind('same-photo','update_image','Foto repetida',JSON.stringify({target:'banner',imageUrl:initialSite.fields.banner})).run();
  await insert.bind('strategy','council_decision','Plano de parcerias','{}').run();
  await d.prepare("INSERT INTO ai_executive_decisions VALUES('same-photo','support','Foto confirmada','Rever depois','{}',1)").run();
  await runAgentTask(env,'siteeditor','convene_council');
  assert.equal((await readSite(d)).revision,0);
  assert.equal(await reviewAgentUpdate(env,'strategy',true),false);
  assert.equal(await approveCatalogFixture(t,env,'same-photo'),true);
  const {proposals}=await teamStatus(d);
  assert.equal(proposals.find(p=>p.id==='same-photo').status,'unchanged');
  assert.equal(proposals.find(p=>p.id==='strategy').status,'approved');
 }finally{d.close()}
});

test('gallery uses the same linked listing and preserves the primary photo',async t=>{
 const d=db(),product=initialSite.products.find(p=>p.id==='lattafa-asad');
 const picture='https://http2.mlstatic.com/D_Fixture.webp',mediaId='a'.repeat(64);
 const env={TRAFFIC_DB:d,MELI_ACCESS_TOKEN:'fixture',MELI_AFFILIATE_OFFERS:JSON.stringify({
  [product.id]:{catalogId:'MLB100',offers:[{itemId:'MLB101',link:product.link}]},
 })};
 let catalog='MLB100';
 const fetchMock=t.mock.method(globalThis,'fetch',async url=>{
  assert.equal(url,'https://api.mercadolibre.com/items/MLB101');
  return Response.json({id:'MLB101',catalog_product_id:catalog,status:'active',pictures:[
   {secure_url:picture},{secure_url:picture},{secure_url:'https://example.test/unverified.jpg'},
  ]});
 });
 try{
  assert.equal(await approvedGallery(env,{...product,link:'https://meli.la/other'}),null);
  assert.equal(fetchMock.mock.callCount(),0);
  assert.deepEqual(await approvedGallery(env,product),[picture]);
  catalog='MLB999';
  assert.equal(await approvedGallery(env,product),null);
  await ensureTeam(d);
  await d.prepare('CREATE TABLE IF NOT EXISTS media_library (id TEXT PRIMARY KEY, name TEXT NOT NULL, size INTEGER NOT NULL, created INTEGER NOT NULL, bytes BLOB NOT NULL)').run();
  await d.prepare('INSERT INTO media_library VALUES(?,?,?,?,?)').bind(mediaId,'Foto',1,1,new Uint8Array([0])).run();
  const photo='/media/'+mediaId+'.webp';
  await d.prepare("INSERT INTO ai_proposals(id,created_at,author_id,kind,title,payload_json,status) VALUES(?,1,'producthunter','add_gallery_images',?,?,'approved')")
   .bind('gallery-fixture','Foto adicional',JSON.stringify({productId:product.id,sourceLink:product.link,imageUrls:[photo,photo]})).run();
  await d.prepare("INSERT INTO ai_executive_decisions VALUES('gallery-fixture','support','Foto confirmada','Rever depois','{}',1)").run();
  await runAgentTask(env,'siteeditor','convene_council');
  assert.equal(await approveCatalogFixture(t,env,'gallery-fixture'),true);
  const saved=(await readSite(d)).products.find(p=>p.id===product.id);
  assert.equal(saved.image,product.image);
  assert.deepEqual(saved.images,[photo]);
 }finally{d.close()}
});

test('public gallery follows the featured product and uses only its structured photos',async t=>{
 const product=initialSite.products.find(p=>p.id==='lattafa-asad');
 const photo='https://http2.mlstatic.com/D_Fixture.webp';
 const listing='https://produto.mercadolivre.com.br/MLB-123456789';
 const profile='https://www.mercadolivre.com.br/social/fixture';
 const html=entry=>'<script type="application/ld+json">'+JSON.stringify(entry)+'</script>';
 const asad={'@type':'Product',name:'Perfume Lattafa Asad Eau de Parfum 100 ml',image:[photo,photo,'https://elsewhere.test/photo.png']};
 assert.deepEqual(publicProductPhotos(html(asad),product),[photo]);
 assert.deepEqual(publicProductPhotos(html({...asad,name:'Kit Lattafa Asad Eau de Parfum 100 ml'}),product),[]);
 assert.deepEqual(publicProductPhotos(html({...asad,name:'Lattafa Yara Eau de Parfum 100 ml'}),product),[]);
 const request=t.mock.method(globalThis,'fetch',async(url,options)=>{
  assert.equal(options.redirect,'manual');
  if(url===product.link)return Response.redirect(profile);
  if(url===profile)return new Response('<a href="'+listing+'">Ir para produto</a>',{headers:{'Content-Type':'text/html'}});
  assert.equal(url,listing);return new Response(html(asad),{headers:{'Content-Type':'text/html'}});
 });
 assert.deepEqual(await searchPublicGallery(product),[photo]);
 assert.equal(request.mock.callCount(),3);
 request.mock.mockImplementation(async()=>Response.redirect('https://elsewhere.test/listing'));
 assert.deepEqual(await searchPublicGallery(product),[]);
 assert.equal(request.mock.callCount(),4);
});

test('CEO backfills decisions once without changing their outcomes',async t=>{
 const d=db(),env={TRAFFIC_DB:d,GEMINI_API_KEY:'fixture'};
 const ids=['historic','future'];
 let call=0;
 const fetchMock=t.mock.method(globalThis,'fetch',async()=>Response.json({candidates:[{content:{parts:[{
  text:JSON.stringify({reviews:[{id:ids[call++],verdict:'attention',summary:'Conferir os votos.',recommendation:'Revisar os dados do anúncio.'}]}),
 }]}}]}));
 try{
  await ensureTeam(d);
  const decision=d.prepare("INSERT INTO ai_proposals(id,created_at,author_id,kind,title,payload_json,status) VALUES(?,1,'analyst','council_decision','Estratégia','{}','approved')");
  await decision.bind(ids[0]).run();
  assert.equal((await runAgent(env,'ceo')).status,'ok');
  assert.equal((await runAgent(env,'ceo')).status,'skipped');
  await decision.bind(ids[1]).run();
  assert.equal((await runAgent(env,'ceo')).status,'ok');
  const {proposals}=await teamStatus(d);
  assert.equal(fetchMock.mock.callCount(),2);
  assert.ok(proposals.every(p=>p.status==='approved'&&p.ceo_verdict==='attention'));
  assert.equal((await readSite(d)).revision,0);
 }finally{d.close()}
});

test('decision memory waits for complete windows and stores the measured result once',async()=>{
 const d=db();
 const minute=25000000;
 const publish=minute*60000;
 try{
  await ensureTeam(d);
  await d.prepare('INSERT INTO site_versions(revision,content) VALUES(1,?)').bind(JSON.stringify(initialSite)).run();
  await d.prepare('INSERT INTO publication_audit(revision,published_at) VALUES(1,?)').bind(publish).run();
  await d.prepare("INSERT INTO ai_proposals(id,created_at,author_id,kind,title,payload_json,status,detail) VALUES('photo-memory',?,'producthunter','update_image','Foto nova',?,'applied',?)")
   .bind(publish,JSON.stringify({productId:'lattafa-asad'}),'Publicada na Versão 1 após consenso do time.').run();
  const event=d.prepare('INSERT INTO traffic(minute,event,total) VALUES(?,?,?)');
  for(const row of [[minute-1,'view',40],[minute-1,'lattafa-asad',8],[minute,'view',99],[minute+1,'view',50],[minute+1,'lattafa-asad',15],[minute+1,'lattafa-yara',22]])await event.bind(...row).run();
  await measureDecisionMemory(d,(minute+1440)*60000);
  assert.equal((await decisionMemory(d,['photo-memory'])).get('photo-memory').status,null);
  await measureDecisionMemory(d,(minute+1441)*60000);
  const ready=(await decisionMemory(d,['photo-memory'])).get('photo-memory');
  assert.equal(ready.status,'comparable');
  assert.deepEqual([ready.before_views,ready.before_clicks,ready.after_views,ready.after_clicks],[40,8,50,15]);
  await event.bind(minute+2,'lattafa-asad',2).run();
  await measureDecisionMemory(d,(minute+1442)*60000);
  assert.deepEqual((await decisionMemory(d,['photo-memory'])).get('photo-memory'),ready);
 }finally{d.close()}
});

test('offers use official sale prices and preserve the selected affiliate link',async t=>{
 const d=db();
 const env={
  TRAFFIC_DB:d,
  MELI_ACCESS_TOKEN:'fixture-token',
  MELI_AFFILIATE_OFFERS:JSON.stringify({
   'lattafa-asad':{catalogId:'MLB100',offers:[
    {itemId:'MLB101',link:'https://meli.la/fixture1'},
    {itemId:'MLB102',link:'https://meli.la/fixture2'},
    {itemId:'MLB103',link:'https://meli.la/fixture3'},
   ]},
  }),
 };
 const active={catalog_product_id:'MLB100',status:'active',condition:'new',available_quantity:1,seller_id:77};
 const responses={
  '/items/MLB101':{...active,id:'MLB101',price:1},
  '/items/MLB102':{...active,id:'MLB102',price:900},
  '/items/MLB103':{...active,id:'MLB103',available_quantity:0},
  '/users/77':{seller_reputation:{level_id:'3_yellow'}},
  '/items/MLB101/sale_price?context=channel_marketplace':{amount:100,currency_id:'BRL'},
  '/items/MLB102/sale_price?context=channel_marketplace':{amount:90,currency_id:'BRL'},
 };
 let status=200;
 const request=t.mock.method(globalThis,'fetch',async(url,options)=>{
  const parsed=new URL(url), path=parsed.pathname+parsed.search;
  assert.equal(parsed.origin,'https://api.mercadolibre.com');
  assert.equal(options.headers.Authorization,'Bearer fixture-token');
  assert.ok(Object.hasOwn(responses,path),path);
  if(status!==200)return new Response(null,{status});
  return Response.json(responses[path]);
 });
 try{
  assert.deepEqual(await scanOffers(env),{'lattafa-asad':{price:90,link:'https://meli.la/fixture2'}});
  assert.equal(request.mock.calls.filter(call=>call.arguments[0].endsWith('/users/77')).length,1);
  status=404;
  assert.deepEqual(await scanOffers(env),{});
  for(const code of [401,403,429,503]){
   status=code;
   await assert.rejects(scanOffers(env),{message:'MELI_API_HTTP_'+code});
  }
  await assert.rejects(scanOffers({...env,MELI_AFFILIATE_OFFERS:'[]'}),{message:'Configuração de ofertas inválida'});
 }finally{d.close()}
});

test('OAuth Preview requires an explicit origin and uses the same canonical callback',async()=>{
 const preview='https://feature-control-theme.meccartplace.pages.dev';
 const production='https://meccartplace.pages.dev';
 const request=new Request(preview+'/admin/oauth/start',{headers:{Cookie:'mc_admin_session=fixture.session'}});
 const env={MELI_OAUTH_ORIGIN:preview};
 assert.equal(oauthRedirect(request,{}),null);
 assert.equal(oauthRedirect(new Request(production),{}),production+'/admin/oauth/callback');
 assert.equal(oauthRedirect(new Request(production),env),null);
 assert.equal(oauthRedirect(new Request('https://abcdef12.meccartplace.pages.dev'),env),null);
 assert.equal(oauthRedirect(new Request(preview+'/admin/oauth/callback'),env),preview+'/admin/oauth/callback');
 assert.equal((await startOAuth({request,env:{}})).status,400);
 const d=db();
 try{
  const result=await startOAuth({request,env:{...env,TRAFFIC_DB:d,MELI_CLIENT_ID:'123',MELI_CLIENT_SECRET:'fixture',MELI_TOKEN_KEY:'A'.repeat(43),MELI_EXPECTED_USER_ID:'123456789012'}});
  assert.equal(result.status,302);
  const location=new URL(result.headers.get('Location'));
  assert.equal(location.origin,'https://auth.mercadolivre.com.br');
  assert.equal(location.searchParams.get('redirect_uri'),preview+'/admin/oauth/callback');
  assert.equal(location.searchParams.get('code_challenge_method'),'S256');
  assert.equal(location.searchParams.get('scope'),'read offline_access');
  assert.match(result.headers.get('Set-Cookie'),/HttpOnly; SameSite=Lax/);
 }finally{d.close()}
});

test('offer health reports matching official checks, history and expired prices', async()=>{
 const database=db();
 const {onRequestGet:health}=await import('../functions/admin/offer-health.js');
 const {onRequestGet:publicOffers}=await import('../functions/api/offers.js');
 const {state}=await import('../lib/automation.js');
 const {products}=await readSite(database);
 const [first,second]=products.filter(p=>p.visible);
 try {
  await state(database);
  const timestamp=Date.now();
  const offers={
   [first.id]:{price:129.90,link:first.link},
   [second.id]:{price:30,link:'https://meli.la/Other'},
  };
  await database.prepare("UPDATE automation_state SET status='ok',offers=?,finished=? WHERE id=1").bind(JSON.stringify(offers),timestamp).run();
  await ensureTeam(database);
  await ensureMarketing(database);
  await database.prepare("INSERT INTO ai_proposals(id,created_at,author_id,kind,title,payload_json,status) VALUES('p',?,'producthunter','update_image','Foto avaliada',?,'rejected')").bind(timestamp,JSON.stringify({productId:first.id})).run();
  await database.prepare("INSERT INTO marketing_campaigns(id,name,channel,medium,status,date,caption,target,created,updated) VALUES('c','Instagram','instagram','social','planned',?,'',?,?,?)").bind(today(),first.id,timestamp,timestamp).run();
  const context={env:{TRAFFIC_DB:database}};
  const result=await health(context);
  assert.equal(result.status,200);
  const body=await result.json();
  const confirmed=body.offers.find(item=>item.id===first.id);
  assert.equal(confirmed.amount,12990);
  assert.equal(confirmed.checkedAt,timestamp);
  assert.equal(confirmed.campaigns[0].status,'planned');
  assert.equal(confirmed.decisions[0].status,'rejected');
  assert.match(body.offers.find(item=>item.id===second.id).reason,/difere/);
  assert.equal((await (await publicOffers(context)).json()).offers[first.id].checkedAt,timestamp);
  await database.prepare('UPDATE automation_state SET finished=? WHERE id=1').bind(timestamp-3600000).run();
  assert.deepEqual((await (await publicOffers(context)).json()).offers,{});
  assert.equal((await (await health(context)).json()).offers[0].reason,'Verificação expirada.');
 } finally { database.close(); }
});

test('admin login sends same-origin policy and rejects a foreign login origin', async t=>{
 if(!crypto.subtle.timingSafeEqual){
  Object.defineProperty(crypto.subtle,'timingSafeEqual',{configurable:true,value:(a,b)=>timingSafeEqual(Buffer.from(a),Buffer.from(b))});
  t.after(()=>{delete crypto.subtle.timingSafeEqual;});
 }
 const origin='https://preview.example.test';
 const env={ADMIN_PASSWORD:'local-test-password'.repeat(3)};
 const next=()=>{throw Error('must not serve')};
 const form=await adminAuth({request:new Request(origin+'/admin/ofertas'),env,next});
 assert.equal(form.headers.get('Referrer-Policy'),'same-origin');
 const post=(from,password)=>adminAuth({request:new Request(origin+'/admin/login',{
  method:'POST',headers:{Origin:from},body:new URLSearchParams({password,next:'/admin/ofertas'}),
 }),env,next});
 assert.equal((await post('null',env.ADMIN_PASSWORD)).status,403);
 assert.equal((await post('https://external.example.test',env.ADMIN_PASSWORD)).status,403);
 const invalid=await post(origin,'wrong');
 assert.equal(invalid.status,401);
 assert.equal(invalid.headers.get('Referrer-Policy'),'same-origin');
 const signedIn=await post(origin,env.ADMIN_PASSWORD);
 assert.equal(signedIn.status,303);
 assert.equal(signedIn.headers.get('Location'),origin+'/admin/ofertas');
});

test('social OAuth encrypts tokens, migrates legacy rows and requests only read scopes',async()=>{
 const d=db(),secret=Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString('base64url');
 const env={TRAFFIC_DB:d,MELI_TOKEN_KEY:secret};
 try{
  await ensureSocial(d);
  await saveOAuthToken(d,'instagram','MECCARTPLACE','meta-token-secret',env);
  const stored=await d.prepare("SELECT access_token FROM social_connections WHERE id='instagram'").first();
  assert.match(stored.access_token,/^v1\./);
  assert.ok(!stored.access_token.includes('meta-token-secret'));
  assert.equal(await socialAccessToken(env,'instagram'),'meta-token-secret');
  assert.equal((await listSocial(d)).find(row=>row.id==='instagram').has_token,true);

  await d.prepare("UPDATE social_connections SET access_token='legacy-meta-token' WHERE id='instagram'").run();
  assert.equal(await socialAccessToken(env,'instagram'),'legacy-meta-token');
  const migrated=await d.prepare("SELECT access_token FROM social_connections WHERE id='instagram'").first();
  assert.match(migrated.access_token,/^v1\./);
  assert.ok(!migrated.access_token.includes('legacy-meta-token'));

  const start=await startSocialOAuth({
   request:new Request('https://preview.example.test/admin/social-data?action=start'),
   env:{...env,META_APP_ID:'123456789',META_APP_SECRET:'unused-test-secret'},
  });
  const authUrl=new URL(start.headers.get('Location'));
  assert.equal(authUrl.hostname,'www.facebook.com');
  assert.equal(authUrl.pathname,'/v27.0/dialog/oauth');
  const scopes=authUrl.searchParams.get('scope').split(',');
  assert.deepEqual(scopes,['pages_show_list','pages_read_engagement','instagram_basic','instagram_manage_comments']);
  assert.ok(!scopes.includes('pages_manage_posts'));
  assert.ok(!scopes.includes('instagram_content_publish'));

  await assert.rejects(()=>saveOAuthToken(d,'tiktok','MECCARTPLACE','must-not-persist',{TRAFFIC_DB:d}),/SOCIAL_TOKEN_KEY_UNAVAILABLE/);
  assert.equal((await d.prepare("SELECT access_token FROM social_connections WHERE id='tiktok'").first()).access_token,'');
  await assert.rejects(()=>socialAccessToken({TRAFFIC_DB:d},'instagram'),/SOCIAL_TOKEN_KEY_UNAVAILABLE/);
 }finally{d.close()}
});

test('review API highlights enabled blocked agents and rejects a cross-origin decision',async()=>{
 const d=db(),env={TRAFFIC_DB:d};
 const api=await import('../functions/admin/review-data.js');
 const url='https://preview.example.test/admin/review-data';
 try{
  await ensureTeam(d);
  await d.prepare("UPDATE ai_agents SET status='blocked' WHERE id='ceo'").run();
  await d.prepare("UPDATE ai_agents SET enabled=0,status='error' WHERE id='analyst'").run();
  const data=await (await api.onRequestGet({env,request:new Request(url+'?alerts')})).json();
  assert.deepEqual(data.alerts.map(item=>item.id),['ceo']);
  const approval=origin=>api.onRequestPost({env,request:new Request(url,{
   method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},
   body:JSON.stringify({id:'unknown',approve:true}),
  })});
  assert.equal((await approval('https://external.example.test')).status,403);
  assert.equal((await approval('https://preview.example.test')).status,409);
 }finally{d.close()}
});

test('Instagram inbox keeps tokens private and queues a reply to a verified comment for manual review', async t=>{
 const d=db();
 const env={TRAFFIC_DB:d,MELI_TOKEN_KEY:Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString('base64url')};
 t.after(()=>d.close());
 await saveOAuthToken(d,'instagram','Test account','test-user-token',env);
 const origin='https://preview.example.test';
 const api=await import('../functions/admin/social-data.js');
 const get=query=>api.onRequestGet({env,request:new Request(origin+'/admin/social-data?'+query)});
 const draft=(comment,from=origin)=>api.onRequestPost({env,request:new Request(origin+'/admin/social-data',{
  method:'POST',headers:{Origin:from,'Content-Type':'application/json'},
  body:JSON.stringify({action:'draft',account:'10',media:'20',comment,reply:'Resposta preparada no painel.'}),
 })});
 const calls=[];
 t.mock.method(globalThis,'fetch',async(href,options)=>{
  const url=new URL(href);
  calls.push([url.origin,url.pathname,options.method,url.searchParams.get('access_token')]);
  const data={
   '/v27.0/me/accounts':{data:[{name:'Page',access_token:'test-page-token',instagram_business_account:{id:'10',username:'store'}}]},
   '/v27.0/10/media':{data:[{id:'20',media_type:'IMAGE',caption:'Produto',permalink:'https://www.instagram.com/p/sample/'}],
    paging:{next:'https://graph.facebook.com/?access_token=test-page-token',cursors:{after:'cursor-only'}}},
   '/v27.0/20':{id:'20',owner:{id:'10'},permalink:'https://www.instagram.com/p/sample/'},
   '/v27.0/20/comments':{data:[{id:'30',text:'Qual o preço?',username:'visitor'}]},
   '/v27.0/30':{id:'30',text:'Qual o preço?',media:{id:'20'}},
   '/v27.0/31':{id:'31',text:'Outra publicação',media:{id:'22'}},
  }[url.pathname];
  return Response.json(data || {error:true},{status:data?200:404});
 });
 assert.deepEqual((await (await get('action=accounts')).json()).accounts,[{id:'10',name:'@store'}]);
 const media=await (await get('action=media&account=10')).json();
 assert.equal(media.next,'cursor-only');
 assert.equal(media.items[0].url,'https://www.instagram.com/p/sample/');
 assert.equal((await get('action=comments&account=11&media=20')).status,404);
 const thread=()=>get('action=comments&account=10&media=20').then(r=>r.json());
 assert.equal((await thread()).items[0].status,'');
 assert.equal((await draft('30','https://external.example.test')).status,403);
 assert.equal((await draft('31')).status,404);
 assert.equal((await draft('30')).status,201);
 assert.equal((await draft('30')).status,409);
 assert.equal((await thread()).items[0].status,'awaiting_review');
 assert.equal(await reviewAgentUpdate(env,'ig-reply-30',true),true);
 assert.equal((await thread()).items[0].status,'reviewed');
 assert.ok(calls.every(([host,path,method,auth])=>
  host==='https://graph.facebook.com' && !method &&
  auth===(path.endsWith('/me/accounts')?'test-user-token':'test-page-token')));
});

test('social team keeps briefings attributed to their agents and produces only reviewable channel-specific drafts', async t => {
 const d=db(), env={TRAFFIC_DB:d};
 t.after(()=>d.close());
 const request = await import('../functions/admin/social-team-data.js');
 const url = 'https://preview.example.test/admin/social-team-data';
 const post = (body, from=new URL(url).origin) => request.onRequestPost({env,request:new Request(url,{
   method:'POST',headers:{Origin:from,'Content-Type':'application/json'},body:JSON.stringify(body),
 })});
 const input={action:'request',agent:'researcher',product:'lattafa-asad',channel:'facebook',format:'reel',brief:'Apresentar o perfume e direcionar para a vitrine.'};
 assert.equal((await post(input,'https://invalid.example')).status,403);
 assert.equal((await post({...input,agent:'unknown'})).status,400);
 assert.equal((await post({...input,product:'desconhecido'})).status,409);
 const first=await post(input);
 assert.equal(first.status,201);
 const id=(await first.json()).result.id;
 assert.equal((await (await post(input)).json()).result.id,id);
 assert.equal((await (await post({...input,agent:'analyst'})).json()).result.id,id);

 const before=await (await request.onRequestGet({env})).json();
 assert.equal(before.agents.length,9);
 assert.equal(before.agents.find(agent=>agent.id==='researcher').activity.at(-1).total,1);
 assert.deepEqual(new Set(before.requests.find(row=>row.id===id).contributors),new Set(['researcher','analyst']));
 const rejected=await post({action:'publish',id});
 assert.equal(rejected.status,400);
 const firstPrepare=await post({action:'prepare',id});
 assert.equal(firstPrepare.status,201);
 const prepared=(await firstPrepare.json()).result;
 assert.equal((await post({action:'prepare',id})).status,409);
 const creative=await d.prepare('SELECT format,status FROM ai_creatives WHERE id=?').bind(prepared.id).first();
 assert.deepEqual({...creative},{format:'reel',status:'pending_review'});
 const campaign=await d.prepare('SELECT channel,status FROM marketing_campaigns WHERE id=?').bind(prepared.campaignId).first();
 assert.deepEqual({...campaign},{channel:'facebook',status:'planned'});
 const after=await (await request.onRequestGet({env})).json();
 assert.equal(after.requests.find(row=>row.id===id).creativeId,prepared.id);
 assert.equal(after.requests.find(row=>row.id===id).status,'prepared');
});

test('Maya drafts only comments that belong to the selected Instagram publication', async t => {
 const d=db();
 t.after(()=>d.close());
 const env={TRAFFIC_DB:d,GEMINI_API_KEY:'mock',MELI_TOKEN_KEY:Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString('base64url')};
 await saveOAuthToken(d,'instagram','Test account','user-token',env);
 const requests=[];
 t.mock.method(globalThis,'fetch',async(href,options={})=>{
   const url=new URL(href);
   requests.push({host:url.hostname,path:url.pathname,method:options.method,body:options.body});
   if(url.hostname==='generativelanguage.googleapis.com')return Response.json({candidates:[{content:{parts:[{text:'{"reply":"Confira os detalhes na vitrine!"}'}]}}]});
   const fixtures={
     '/v27.0/me/accounts':{data:[{access_token:'page-token',instagram_business_account:{id:'10',username:'store'}}]},
     '/v27.0/20':{id:'20',owner:{id:'10'},permalink:'https://www.instagram.com/p/exemplo/'},
     '/v27.0/30':{id:'30',media:{id:'20'},text:'Onde encontro? Meu e-mail é teste@example.com.',username:'cliente'},
     '/v27.0/31':{id:'31',media:{id:'99'},text:'Outra publicação'},
   };
   return Response.json(fixtures[url.pathname] || {error:true},{status:fixtures[url.pathname]?200:404});
 });
 const {onRequestPost}=await import('../functions/admin/social-data.js');
 const origin='https://preview.example.test';
 const request=comment=>onRequestPost({env,request:new Request(origin+'/admin/social-data',{
   method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify({action:'agent_draft',account:'10',media:'20',comment}),
 })});
 assert.equal((await request('31')).status,404);
 assert.equal(requests.filter(item=>item.host==='generativelanguage.googleapis.com').length,0);
 const result=await request('30');
 assert.equal(result.status,201);
 assert.equal((await result.json()).id,'ig-reply-30');
 assert.equal((await request('30')).status,409);
 const prompts=requests.filter(item=>item.host==='generativelanguage.googleapis.com');
 assert.equal(prompts.length,1);
 assert.doesNotMatch(prompts[0].body,/teste@example\.com|cliente/);
 assert.ok(requests.filter(item=>item.host==='graph.facebook.com').every(item=>!item.method));
 const stored=await d.prepare("SELECT author_id,status,payload_json FROM ai_proposals WHERE id='ig-reply-30'").first();
 assert.equal(stored.author_id,'copywriter');
 assert.equal(stored.status,'awaiting_review');
 assert.equal(JSON.parse(stored.payload_json).url,'https://www.instagram.com/p/exemplo/');
});

test('weekly operation separates attributed clicks, confirmed commissions and cash dates',async()=>{
 const d=db();
 const {reconcileCommission}=await import('../lib/finance.js');
 const {weeklyOperation}=await import('../lib/weekly-operation.js');
 const now=Date.parse('2026-12-12T02:30:00Z');
 const id=crypto.randomUUID(), duplicate=crypto.randomUUID(), unlinked=crypto.randomUUID(), forecast=crypto.randomUUID();
 const campaign='c-'+'a'.repeat(24);
 const income={kind:'commission',category:'Mercado Livre',description:'Comissão reportada',
  amount:1850,status:'approved',event_date:'2026-12-01',cash_date:null};
 try{
  await ensureFinance(d);
  await ensureMarketing(d);
  assert.ok(await saveCampaign(d,{id:campaign,name:'Instagram',channel:'instagram',medium:'social',status:'active',date:'2026-12-10',caption:'',target:'catalog'},0));
  for(const rowId of [id,duplicate,unlinked])assert.ok(await createEntry(d,income,rowId));
  assert.ok(await createEntry(d,{...income,amount:700,status:'estimated',event_date:'2026-12-09'},forecast));
  assert.equal(await reconcileCommission(d,id,1,'ML-100','c-'+'b'.repeat(24)),false);
  assert.equal(await reconcileCommission(d,id,1,'ML-100',campaign),true);
  assert.equal(await reconcileCommission(d,id,1,'ML-101',campaign,1),true);
  assert.equal(await reconcileCommission(d,id,1,'ML-102',campaign,1),false);
  assert.equal(await reconcileCommission(d,duplicate,1,'ML-101',null),false);
  assert.equal(await reconcileCommission(d,forecast,1,'ML-200',null),true);
  assert.equal(await reconcileCommission(d,unlinked,1,'ML-300',null),true);
  for(const rowId of [id,duplicate,unlinked])await d.prepare(
   "UPDATE finance_entries SET status='received',cash_date='2026-12-11' WHERE id=?"
  ).bind(rowId).run();
  await d.prepare('INSERT INTO marketing_metrics VALUES(?,?,?,?)').bind('2026-12-12',campaign,'lattafa-asad',7).run();
  await d.prepare('INSERT INTO marketing_metrics VALUES(?,?,?,?)').bind('2026-12-13',campaign,'lattafa-asad',9).run();
  const week=await weeklyOperation(d,{products:initialSite.products},now);
  assert.equal(week.day,'2026-12-11');
  assert.equal(week.utc,'2026-12-12');
  assert.equal(week.campaigns[0].clicks,7);
  assert.deepEqual(week.finance,{estimated:700,approved:0,received:3700,unattributed:1850,byCampaign:{[campaign]:1850}});
  assert.ok(week.offers.some(p=>p.id==='lattafa-asad'));
  assert.equal((await financeData(d,'2026-12')).entries.find(e=>e.id===id).campaign_id,campaign);
 }finally{d.close()}
});

test('per-agent productivity survives log pruning and groups days in São Paulo',async()=>{
 const d=db();
 const {agentActivity}=await import('../lib/agent-productivity.js');
 try{
  await ensureTeam(d);
  const now=new Date();
  now.setUTCHours(4,0,0,0);
  if(+now>Date.now())now.setUTCDate(now.getUTCDate()-1);
  const insert=(id,agent,time,status)=>d.prepare('INSERT INTO ai_logs VALUES(?,?,?,?,?,?,?)')
   .bind(id,agent,+time,status,'Atividade','',200).run();
  await insert('first','researcher',+now-2*3600000,'ok');
  await insert('second','researcher',now,'blocked');
  await insert('third','analyst',now,'warning');
  await ensureTeam(d);
  await d.prepare("DELETE FROM ai_logs WHERE id='first'").run();
  const data=await agentActivity(d,+now);
  assert.equal(data.byAgent.researcher.days.at(-2).ok,1);
  assert.equal(data.byAgent.researcher.days.at(-1).failed,1);
  assert.equal(data.byAgent.analyst.days.at(-1).warning,1);
  assert.deepEqual(data.byAgent.researcher.logs.map(log=>log.id),['second']);
 }finally{d.close()}
});

test('daily queue ranks offer demand and exposes only actionable reviews and active failures',async()=>{
 const d=db(),now=Date.now();
 const {dailyQueue}=await import('../lib/operator-queue.js');
 const {onRequestGet:reviewList}=await import('../functions/admin/review-data.js');
 try{
  await ensureTeam(d);
  const minute=Math.floor(now/60000);
  await d.prepare('INSERT INTO traffic VALUES(?,?,?)').bind(minute,'lattafa-asad',9).run();
  await d.prepare('INSERT INTO traffic VALUES(?,?,?)').bind(minute-10080,'apple-usb-c-20w',100).run();
  const proposal=d.prepare("INSERT INTO ai_proposals(id,created_at,author_id,kind,title,payload_json,status) VALUES(?,?, 'copywriter','social_reply',?,'{}',?)");
  await proposal.bind('first',now-2000,'Primeira','awaiting_review').run();
  await proposal.bind('second',now-1000,'Segunda','awaiting_review').run();
  await proposal.bind('done',now-5000,'Liberada','reviewed').run();
  await d.prepare("UPDATE ai_agents SET status='blocked' WHERE id='ceo'").run();
  await d.prepare("UPDATE ai_agents SET enabled=0,status='error' WHERE id='analyst'").run();
  const q=await dailyQueue(d,now);
  assert.equal(q.offers.items[0].id,'lattafa-asad');
  assert.equal(q.offers.items[0].clicks,9);
  assert.deepEqual(q.reviews.items.map(x=>x.id),['first','second']);
  assert.deepEqual(q.agents.items.map(x=>x.id),['ceo']);
  const focused=await reviewList({env:{TRAFFIC_DB:d},request:new Request('https://example.test/admin/review-data?id=second')});
  assert.equal((await focused.json()).items[0].id,'second');
 }finally{d.close()}
});

test('campaign agent chooses higher interest only among recently verified offers',async()=>{
 const d=db(),now=Date.now(),site={products:initialSite.products};
 const {campaignOffer}=await import('../lib/agent-policy.js');
 try{
  await ensureTeam(d);
  for(const id of ['lattafa-asad','lattafa-yara']){
   const product=site.products.find(p=>p.id===id);
   assert.equal(await recordPrice(d,product,{id:crypto.randomUUID(),amount:12990}),true);
  }
  const minute=Math.floor(now/60000);
  await d.prepare('INSERT INTO traffic VALUES(?,?,?)').bind(minute,'apple-usb-c-20w',80).run();
  await d.prepare('INSERT INTO traffic VALUES(?,?,?)').bind(minute,'lattafa-asad',19).run();
  const offer=await campaignOffer(d,site,Date.now());
  assert.equal(offer.product.id,'lattafa-asad');
  const out=await runAgent({TRAFFIC_DB:d},'copywriter');
  assert.equal(out.status,'ok');
  assert.equal((await teamStatus(d)).proposals[0].status,'awaiting_review');
  assert.equal((await campaignOffer(d,site,Date.now())).product.id,'lattafa-yara');
 }finally{d.close()}
});

test('CEO veto blocks publication, and executive support cannot replace photo unanimity',async t=>{
 const d=db(),env={TRAFFIC_DB:d,GEMINI_API_KEY:'fixture'};
 let verdict='veto',oneDissent=false,priorDecisions=[];
 t.mock.method(globalThis,'fetch',async(_url,options)=>{
  const body=JSON.parse(options.body);
  const instruction=body.systemInstruction.parts[0].text;
  let response;
  if(instruction.includes('três pareceres'))response={advisers:{siteeditor:'Vitrine',copywriter:'Marketing',partnerhunter:'Parcerias'}};
  else if(instruction.includes('cadeira de CEO')){
   const input=JSON.parse(body.contents[0].parts[0].text);
   assert.equal(Object.keys(input.arguments.votes).length,5);
   assert.equal(Object.keys(input.arguments.advisers).length,3);
   priorDecisions=input.memory.decisions;
   response={verdict,rationale:'Risco de curadoria observado.',lesson:'Verificar o anúncio e medir após aprovação.'};
  }else response={approve:!(oneDissent&&instruction.includes('Pesquisadora')),reason:'Parecer conferido'};
  return Response.json({candidates:[{content:{parts:[{text:JSON.stringify(response)}]}}]});
 });
 try{
  await ensureTeam(d);
  const insert=d.prepare(`INSERT INTO ai_proposals(id,created_at,author_id,kind,title,payload_json,status)
   VALUES(?,1,'siteeditor','update_image',?,? ,?)`);
  const payload=JSON.stringify({target:'banner',imageUrl:initialSite.fields.featuredImage});
  await insert.bind('veto-case','Foto em análise',payload,'awaiting_review').run();
  await assert.rejects(()=>reviewAgentUpdate(env,'veto-case',true),/decisão favorável do CEO/);
  await runAgentTask(env,'siteeditor','convene_council');
  assert.equal((await teamStatus(d)).proposals.find(p=>p.id==='veto-case').status,'vetoed');
  assert.equal(await reviewAgentUpdate(env,'veto-case',true),false);
  verdict='support';oneDissent=true;
  await insert.bind('missing-unanimity','Foto com ressalva',payload,'voting').run();
  await runAgentTask(env,'siteeditor','convene_council');
  const next=(await teamStatus(d)).proposals.find(p=>p.id==='missing-unanimity');
  assert.equal(next.status,'rejected');
  assert.equal(next.executive_outcome,'council_rejected');
  assert.ok(priorDecisions.some(p=>p.outcome==='veto'&&p.lesson));
  assert.equal((await readSite(d)).revision,0);
 }finally{d.close();}
});

test('strategic Council records eight perspectives and a separate CEO veto',async t=>{
 const d=db(),env={TRAFFIC_DB:d,GEMINI_API_KEY:'fixture'};
 const {runCouncilRoom}=await import('../lib/ai-team.js');
 const roles=['researcher','producthunter','priceintel','siteeditor','copywriter','publisher','analyst','partnerhunter'];
 let complete=false;
 const mock=t.mock.method(globalThis,'fetch',async(_url,options)=>{
  const body=JSON.parse(options.body);
  const ceo=body.systemInstruction.parts[0].text.includes('cadeira de CEO');
  if(ceo)assert.equal(Object.keys(JSON.parse(body.contents[0].parts[0].text).arguments.votes).length,8);
  const output=ceo?{verdict:'veto',rationale:'Faltam dados de conversão.',lesson:'Testar uma campanha antes de expandir.'}:
   {title:'Testar uma campanha',summary:'Medir comissões conciliadas.',debate:roles.slice(0,complete?8:7).map(agentId=>({agentId,approve:true,reason:'Argumento de '+agentId}))};
  return Response.json({candidates:[{content:{parts:[{text:JSON.stringify(output)}]}}]});
 });
 try{
  await assert.rejects(()=>runCouncilRoom(env,'Vamos testar?'),/Faltou um argumento/);
  assert.equal(mock.mock.callCount(),1);
  complete=true;
  const result=await runCouncilRoom(env,'Vamos testar?');
  assert.equal(result.outcome,'veto');
  assert.equal(result.approvals,8);
  const team=await teamStatus(d);
  assert.ok(team.messages.some(message=>message.from_agent==='ceo'));
  assert.equal(team.proposals[0].status,'vetoed');
  assert.equal((await readSite(d)).revision,0);
 }finally{d.close();}
});

test('experiment scopes clicks and reconciled amounts to its dates and cannot activate a campaign',async()=>{
 const d=db();
 const {experiments,saveExperiment,experimentEvidence}=await import('../lib/experiments.js');
 const {reconcileCommission}=await import('../lib/finance.js');
 const id=crypto.randomUUID(),commission=crypto.randomUUID(),campaign='c-'+'a'.repeat(24);
 const input={id,action:'create',campaign,name:'Piloto de produto',hypothesis:'Medir interesse e conciliar comissões.',starts:'2026-12-01',ends:'2026-12-07'};
 try{
  await ensureMarketing(d);
  const row={id:campaign,name:'Piloto',channel:'instagram',medium:'social',status:'planned',date:'2026-12-01',caption:'',target:'lattafa-asad'};
  assert.equal(await saveCampaign(d,row,0),true);
  assert.equal(await saveExperiment(d,input),true);
  assert.equal(await saveExperiment(d,{...input,id:crypto.randomUUID()}),false);
  for(const [day,event,count] of [['2026-12-01','view',21],['2026-12-07','lattafa-asad',8],['2026-12-07','lattafa-yara',17],['2026-12-08','lattafa-asad',30]]){
   await d.prepare('INSERT INTO marketing_metrics VALUES(?,?,?,?)').bind(day,campaign,event,count).run();
  }
  await ensureFinance(d);
  await createEntry(d,{kind:'commission',category:'Mercado Livre',description:'Relatório',amount:840,status:'approved',event_date:'2026-12-06'},commission);
  assert.equal(await reconcileCommission(d,commission,1,'TESTE-01',campaign),true);
  const close={action:'close',id,decision:'repeat',conclusion:'Repetir com outra oferta verificada.'};
  assert.equal(await saveExperiment(d,close,Date.parse('2026-12-07')),false);
  assert.equal(await saveExperiment(d,close,Date.parse('2026-12-08')),true);
  assert.equal(await saveExperiment(d,close,Date.parse('2026-12-08')),false);
  const [experiment]=await experiments(d);
  assert.deepEqual([experiment.clicks,experiment.views,experiment.confirmed,experiment.decision],[8,21,840,'repeat']);
  assert.equal((await experimentEvidence(d))[0].confirmedCents,840);
  assert.equal((await d.prepare('SELECT status FROM marketing_campaigns WHERE id=?').bind(campaign).first()).status,'planned');
 }finally{d.close();}
});

test('Maya reuses campaign drafts and only exports material after administrative review',async()=>{
 const d=db(),env={TRAFFIC_DB:d};
 const {requestCreative,approvedCreative}=await import('../lib/social-creative.js');
 const api=await import('../functions/admin/creative-data.js');
 const campaign='c-'+'a'.repeat(24),origin='https://preview.example.test';
 const row={id:campaign,name:'Asad',channel:'instagram',medium:'social',status:'planned',
  date:'2026-12-13',caption:'',target:'lattafa-asad'};
 const request=source=>api.onRequestPost({env,request:new Request(origin+'/admin/creative-data',{
  method:'POST',headers:{Origin:source,'Content-Type':'application/json','Content-Length':String(JSON.stringify({campaign}).length)},
  body:JSON.stringify({campaign}),
 })});
 try{
  await ensureTeam(d);
  await ensureMarketing(d);
  assert.ok(await saveCampaign(d,row,0));
  assert.equal((await request('https://external.example.test')).status,403);
  const result=await (await request(origin)).json();
  assert.equal(result.status,'created');
  const duplicate=await requestCreative(d,{campaignId:campaign,requester:'researcher'});
  assert.deepEqual(duplicate,{id:result.id,status:'existing'});
  assert.equal(await approvedCreative(d,result.id,origin),null);
  const {proposals}=await teamStatus(d);
  assert.equal(proposals[0].status,'awaiting_review');
  assert.equal(proposals[0].payload.scenes.length,3);
  assert.match(proposals[0].payload.caption,/Publicidade/);
  assert.doesNotMatch(proposals[0].payload.caption,/R\$/);
  assert.ok(await reviewAgentUpdate(env,result.id,true));
  const asset=await approvedCreative(d,result.id,origin);
  const url=new URL(asset.shareUrl);
  assert.equal(url.searchParams.get('mc_campaign'),campaign);
  assert.equal(url.hash,'#lattafa-asad');
  assert.equal((await d.prepare('SELECT status FROM marketing_campaigns WHERE id=?').bind(campaign).first()).status,'planned');
  await d.prepare("UPDATE marketing_campaigns SET status='paused' WHERE id=?").bind(campaign).run();
  assert.equal(await approvedCreative(d,result.id,origin),null);
 }finally{d.close();}
});

test('Lucas routes a verified offer to Maya and a repeated experiment can request a new version',async()=>{
 const d=db(),env={TRAFFIC_DB:d},campaign='c-'+'b'.repeat(24);
 const {requestCreative}=await import('../lib/social-creative.js');
 try{
  await ensureTeam(d);
  await ensureMarketing(d);
  const product=initialSite.products.find(p=>p.id==='lattafa-asad');
  assert.ok(await saveCampaign(d,{id:campaign,name:'Asad',channel:'instagram',medium:'social',status:'planned',
   date:'2026-12-13',caption:'',target:product.id},0));
  await runAgent(env,'priceintel');
  assert.equal((await teamStatus(d)).proposals.length,0);
  await recordPrice(d,product,{id:crypto.randomUUID(),amount:12990});
  await runAgent(env,'priceintel');
  const [first]=(await teamStatus(d)).proposals;
  assert.equal(first.kind,'social_creative');
  assert.match(first.payload.source,/Lucas/);
  await d.prepare("UPDATE ai_agents SET enabled=0 WHERE id='copywriter'").run();
  const input={campaignId:campaign,requester:'experiment',reference:crypto.randomUUID()};
  assert.equal((await requestCreative(d,input)).status,'paused');
  await d.prepare("UPDATE ai_agents SET enabled=1 WHERE id='copywriter'").run();
  const variant=await requestCreative(d,input);
  assert.equal(variant.status,'created');
  assert.notEqual(variant.id,first.id);
  assert.equal((await requestCreative(d,input)).status,'existing');
 }finally{d.close();}
});

test('Maya Studio exports only the approved revision and keeps scheduling and Meta writes blocked', async t => {
 const d = db(), env = {TRAFFIC_DB:d};
 const {onRequestPost} = await import('../functions/admin/team-data.js');
 const request = body => onRequestPost({
  env,
  request: new Request('https://preview.example.test/admin/team-data', {
   method:'POST', headers:{ Origin:'https://preview.example.test', 'Content-Type':'application/json' },
   body: JSON.stringify(body),
  }),
 });
 const external = t.mock.method(globalThis,'fetch', () => { throw Error('Unexpected network request'); });
 try {
  const create = await request({action:'creative_save_manual', creative:{
   productId:'lattafa-asad', title:'Story da Maya', status:'approved',
   imageUrl:'https://http2.mlstatic.com/test.webp', caption:'Confira a vitrine. Divulgação de afiliado.',
   priceLabel:'R$ 1,00',
  }});
  assert.equal(create.status,200);
  const initial = (await create.json()).creatives[0];
  const id = initial.id, version = initial.updated_at;
  const decide = (action, status, revision = version) => request({action, id, version:revision, status});
  assert.equal(initial.status,'pending_review');
  assert.equal(initial.price_label,'');
  await d.prepare("UPDATE ai_creatives SET status='approved' WHERE id=?").bind(id).run();
  assert.equal((await decide('creative_export')).status,409,'Legacy status alone must not grant export');
  assert.equal((await decide('creative_status','approved',version-1)).status,409);
  assert.equal((await decide('creative_status','published')).status,409);
  assert.equal((await decide('creative_status','approved')).status,200);
  const approved = await (await request({action:'creative_export', id, version, caption:'Cliente adulterado'})).json();
  assert.equal(approved.creative.caption,initial.caption);
  const dryRun = await (await request({action:'creative_test_publish', creative:{id,version,caption:'Legenda do formulário'}})).json();
  assert.equal(dryRun.testResult.readyToPublish,true);
  assert.equal(dryRun.testResult.payloadPreview.caption,initial.caption);
  assert.equal((await request({action:'creative_publish_social', creative:{id,version}})).status,403);
  assert.equal((await request({action:'creative_schedule', creative:{id,version}})).status,403);
  await d.prepare("INSERT INTO ai_publish_queue(id,created_at,scheduled_at,target,payload_json) VALUES('legacy',1,2,'instagram_story','{}')").run();
  assert.equal((await teamStatus(d)).publishQueue[0].status,'held');
  assert.equal((await request({action:'creative_schedule_cancel',id:'legacy'})).status,200);
  assert.equal((await teamStatus(d)).publishQueue[0].status,'cancelled');
  assert.equal((await decide('creative_status','published')).status,200);
  const change = {id,version,status:'published',title:'Story editado',imageUrl:initial.image_url};
  const edit = await request({action:'creative_save_manual',creative:change});
  assert.equal(edit.status,200);
  const edited = (await edit.json()).creatives[0];
  assert.equal(edited.status,'pending_review');
  assert.ok(edited.updated_at > version);
  assert.equal((await request({action:'creative_save_manual',creative:change})).status,400);
  assert.equal((await decide('creative_export')).status,409);
  assert.equal((await decide('creative_export',null,edited.updated_at)).status,409);
  assert.equal((await decide('creative_status','approved',edited.updated_at)).status,200);
  assert.equal((await decide('creative_export',null,edited.updated_at)).status,200);
  assert.equal(external.mock.callCount(),0);
 } finally { d.close(); }
});

test('Rafaela receives weekly campaign clicks and reconciled receipts through the agent entry point', async t => {
 const d = db();
 const prompts = [];
 t.mock.method(globalThis, 'fetch', async (url, options) => {
  assert.equal(new URL(url).hostname, 'generativelanguage.googleapis.com');
  prompts.push(JSON.parse(JSON.parse(options.body).contents[0].parts[0].text));
  return Response.json({candidates:[{content:{parts:[{text:JSON.stringify({
   title:'Resumo da Rafaela',briefing:'Revisar resultados da campanha.',
  })}]}}]});
 });
 try {
  const day = today();
  const utc = new Date().toISOString().slice(0, 10);
  const campaign = 'c-' + 'a'.repeat(24);
  const entry = crypto.randomUUID();
  const {reconcileCommission} = await import('../lib/finance.js');
  await ensureMarketing(d);
  await ensureFinance(d);
  assert.ok(await saveCampaign(d,{id:campaign,name:'Instagram',channel:'instagram',medium:'social',status:'active',date:day,caption:'',target:'catalog'},0));
  await d.prepare('INSERT INTO marketing_metrics VALUES(?,?,?,?)').bind(utc,campaign,'lattafa-asad',7).run();
  assert.ok(await createEntry(d,{kind:'commission',category:'Mercado Livre',description:'Comissão reportada',amount:1850,status:'approved',event_date:day,cash_date:null},entry));
  assert.ok(await reconcileCommission(d,entry,1,'ML-RAFAELA',campaign));
  await d.prepare("UPDATE finance_entries SET status='received', cash_date=? WHERE id=?").bind(day,entry).run();

  assert.equal((await runAgent({TRAFFIC_DB:d,GEMINI_API_KEY:'fixture'}, 'analyst')).status, 'ok');
  assert.deepEqual(prompts[0].campaigns,[{channel:'instagram',clicks:7}]);
  assert.equal(prompts[0].reconciledReceived,1850);
  const message = await d.prepare("SELECT message FROM ai_messages WHERE from_agent='analyst' AND topic='Resumo Diário'").first();
  assert.match(message.message,/Revisar resultados da campanha/);
 } finally {
  d.close();
 }
});

test('council and review scopes omit unrelated data and distinguish advisory decisions from site changes', async () => {
 const d = db();
 const {onRequestGet} = await import('../functions/admin/team-data.js');
 const {matchesDecision} = await import('../assets/decision-model.js');
 try {
  await ensureTeam(d);
  const insert = d.prepare('INSERT INTO ai_proposals(id,created_at,author_id,kind,title,payload_json,votes_json,status) VALUES(?,?,?,?,?,?,?,?)');
  await insert.bind('historic-photo',1,'producthunter','update_image','Foto publicada','{}','{}','applied').run();
  for (let index=2; index<70; index++) {
   await insert.bind('debate-'+index,index,'analyst','council_decision','Debate sobre fotos',JSON.stringify({topic:'Trocar fotos'}),
    JSON.stringify({copywriter:{approve:true,reason:'Revisar o anúncio'}}),'approved').run();
  }
  await insert.bind('campaign',75,'copywriter','campaign_draft','Rascunho registrado','{}','{}','applied').run();
  await insert.bind('vote',76,'producthunter','add_gallery_images','Votação de galeria','{}','{}','voting').run();

  const queries = [];
  const queryLog = { ...d, prepare(sql) { queries.push(sql); return d.prepare(sql); } };
  await ensureTeam(queryLog);
  queries.length = 0;
  const request = scope => onRequestGet({env:{TRAFFIC_DB:queryLog},request:new Request('https://preview.example.test/admin/team-data?scope='+scope)});
  const council = await (await request('council')).json();
  assert.deepEqual(Object.keys(council).sort(),['agents','configured','messages','proposals']);
  assert.equal(queries.some(sql=>/ai_creatives|seo_guides|site_versions|ai_logs/.test(sql)), false);
  assert.ok(council.proposals.some(row=>row.id==='historic-photo' && matchesDecision(row,{status:'applied',impact:'media'})));
  assert.equal(council.proposals.some(row=>row.id==='campaign' && matchesDecision(row,{status:'applied'})), false);
  assert.ok(council.proposals.some(row=>row.id.startsWith('debate-') && matchesDecision(row,{agent:'copywriter',status:'debate',impact:'media'})));
  assert.ok(council.proposals.some(row=>row.id==='vote' && matchesDecision(row,{status:'voting',impact:'media'})));
  assert.ok(council.proposals.every(row=>!Object.hasOwn(row,'payload_json')));
  queries.length = 0;
  assert.deepEqual(Object.keys(await (await request('reviews')).json()).sort(),['alerts','configured','items']);
  assert.equal(queries.some(sql=>/ai_creatives|seo_guides|traffic|site_versions/.test(sql)), false);
  const summary = await (await request('summary')).json();
  assert.ok(summary.agents.length);
  assert.ok(!Object.hasOwn(summary,'creatives') && !Object.hasOwn(summary.insights,'catalog'));
  assert.ok(!Object.hasOwn(await (await request('creatives')).json(),'proposals'));
  const indexNames = (await d.prepare("SELECT name FROM sqlite_master WHERE type='index'").all()).results.map(row=>row.name);
  for (const name of ['ai_logs_created_at','ai_creatives_status_updated_at','ai_proposals_status_created_at','ai_publish_queue_status_scheduled_at','traffic_event_minute'])
   assert.ok(indexNames.includes(name),name);
 } finally { d.close(); }
});

test('review previews show live images and SEO, and prevent applying a stale comparison', async t => {
 const d = db();
 const env = {TRAFFIC_DB:d};
 const {onRequestGet,onRequestPost} = await import('../functions/admin/review-data.js');
 const url = 'https://preview.example.test/admin/review-data';
 const cookie=await v4Session(t,env);
 const review = async body => {
  const {reviewRepresentative}=await import('../lib/review-preview.js');
  const entry=await reviewRepresentative(d,body.id);
  const request=v4Post('review-data',{...body,reviewFingerprint:entry?.reviewFingerprint},{Cookie:cookie});
  const data={};
  return adminAuth({env,request,data,next:()=>onRequestPost({env,request,data})});
 };
 try {
  await ensureTeam(d);
  const current = await readSite(d);
  const product = current.products.find(item=>item.id==='lattafa-asad');
  const image = 'https://http2.mlstatic.com/photo-review.webp';
  const proposal = d.prepare("INSERT INTO ai_proposals(id,created_at,author_id,kind,title,payload_json,status) VALUES(?,1,'publisher',?,?,?,'awaiting_review')");
  await proposal.bind('photo','update_image','Foto do produto',JSON.stringify({productId:product.id,sourceLink:product.link,imageUrl:image})).run();
  await proposal.bind('seo','update_seo','Título global',JSON.stringify({fields:{seoTitle:'Novo título para aprovação'}})).run();
  const imported = {name:'Colônia do anúncio',description:'Descrição fornecida pelo vendedor',category:'Perfumes',image,link:'https://meli.la/Proposta123',visible:true};
  await proposal.bind('new-product','create_product','Importação',JSON.stringify({
    product:imported, source:{title:imported.name,description:imported.description,imageOrigin:'listing'},
  })).run();
  await proposal.bind('historic-product','create_product','Importação anterior',JSON.stringify({
    product:{...imported,image:current.fields.banner,link:'https://mercadolivre.com.br.example.invalid/oferta'},
  })).run();
  const checked = Date.now();
  await d.prepare("UPDATE automation_state SET offers=?,finished=?,enabled=1,status='ok' WHERE id=1")
    .bind(JSON.stringify({[product.id]:{price:145.9,link:product.link}}),checked).run();
  await proposal.bind('unsupported-price','update_product','Sugestão de preço',JSON.stringify({productId:product.id,changes:{price:'R$ 99,90'}})).run();
  for(const id of ['photo','seo','unsupported-price','new-product','historic-product'])
   await d.prepare("INSERT INTO ai_executive_decisions VALUES(?,'support','Apoiado','Lição','{}',1)").bind(id).run();

  const list = await (await onRequestGet({env,request:new Request(url)})).json();
  const photo = list.items.find(item=>item.id==='photo');
  assert.equal(photo.preview.siteUrl,'/#lattafa-asad');
  assert.deepEqual(photo.preview.changes[0].before,[product.image]);
  assert.deepEqual(photo.preview.changes[0].after,[image]);
  assert.equal(photo.preview.product.title,product.name);
  assert.equal(photo.preview.product.image,image);
  assert.equal(photo.preview.product.listing,product.link);
  assert.equal(photo.preview.product.price?.checkedAt,checked);
  const proposed = list.items.find(item=>item.id==='new-product').preview.product;
  assert.equal(proposed.title,imported.name);
  assert.equal(proposed.source.description,imported.description);
  assert.equal(proposed.image,imported.image);
  assert.equal(proposed.price,null);
  const historical = list.items.find(item=>item.id==='historic-product').preview.product;
  assert.equal(historical.image,null);
  assert.equal(historical.listing,null);
  assert.match(historical.imageNote,/ilustrativa/);
  assert.equal(list.items.find(item=>item.id==='seo').preview.changes[0].before,current.fields.seoTitle);
  assert.equal(list.items.find(item=>item.id==='unsupported-price').actionable,false);
  assert.equal((await review({id:'unsupported-price',approve:true,revision:0})).status,409);

  const changed = {...current,fields:{...current.fields,seoDescription:'Descrição alterada no editor'}};
  await d.prepare('INSERT INTO site_versions VALUES(?,?)').bind(1,JSON.stringify(changed)).run();
  assert.equal((await review({id:'seo',approve:true,revision:0})).status,409);
  assert.equal((await d.prepare("SELECT status FROM ai_proposals WHERE id='seo'").first()).status,'awaiting_review');
  const response = await review({id:'seo',approve:true,revision:1});
  assert.equal(response.status,200);
  assert.equal((await response.json()).status,'applied');
  const final = await readSite(d);
  assert.equal(final.revision,2);
  assert.equal(final.fields.seoTitle,'Novo título para aprovação');
  assert.equal(final.fields.seoDescription,'Descrição alterada no editor');
 } finally { d.close(); }
});

test('link import does not propose catalogue placeholders when the listing provides no image', async t => {
 const d = db();
 try {
  const { importProductFromLink } = await import('../lib/ai-team.js');
  const fetch = t.mock.method(globalThis,'fetch',async () => new Response('<meta property="og:title" content="Produto do anúncio">'));
  await assert.rejects(importProductFromLink({TRAFFIC_DB:d,GEMINI_API_KEY:'test'},'https://meli.la/Ficticio123'), /não forneceu título e foto/);
  assert.equal(fetch.mock.callCount(),1);
  assert.equal((await d.prepare("SELECT COUNT(*) AS total FROM ai_proposals WHERE kind='create_product'").first()).total,0);
 } finally { d.close(); }
});

test('offer link audit reuses fresh successful inspections and rechecks expired exact URLs', async t => {
 const d = db();
 let calls = 0;
 t.mock.method(globalThis,'fetch',async () => {
  calls++;
  return new Response('<meta property="product:price:amount" content="120.50">');
 });
 try {
  const env = { TRAFFIC_DB:d };
  const original = (await readSite(d)).products;
  const count = new Set(original.filter(p=>p.visible).slice(0,10).map(p=>p.link)).size;
  assert.equal((await runAgentTask(env,'priceintel','audit_all_links')).status,'ok');
  assert.equal(calls,count);
  await runAgentTask(env,'priceintel','audit_all_links');
  assert.equal(calls,count);
  const first = original.find(p=>p.visible);
  await d.prepare('UPDATE ai_offer_checks SET checked_at=? WHERE link=?').bind(Date.now()-21*60000,first.link).run();
  await runAgentTask(env,'priceintel','audit_all_links');
  assert.equal(calls,count+1);
  const changed = original.map(p=>p.id===first.id?{...p,link:'https://meli.la/newExactLink'}:p);
  await d.prepare('INSERT INTO site_versions VALUES(?,?)').bind(1,JSON.stringify({products:changed})).run();
  await runAgentTask(env,'priceintel','audit_all_links');
  assert.equal(calls,count+2);
 } finally { d.close(); }
});

test('automation health separates manual triggers from scheduled Worker runs', async () => {
 const d = db();
 const { automationHealth, runTeamRound } = await import('../lib/ai-team.js');
 try {
  await ensureTeam(d);
  await d.prepare('UPDATE ai_agents SET enabled=0').run();
  await runTeamRound({ TRAFFIC_DB: d }, 'manual');
  const afterManual = await automationHealth(d);
  assert.equal(afterManual.lastScheduled.status, 'never');
  assert.ok(afterManual.lastManual);
  await d.prepare("INSERT INTO ai_worker_runs(id,started_at,finished_at,source,status,detail,outcomes_json) VALUES('sched-1',1000,2000,'scheduled','empty','Nenhuma tarefa elegível','[]')").run();
  const afterSched = await automationHealth(d, 2500);
  assert.equal(afterSched.lastScheduled.status, 'empty');
  assert.equal(afterSched.lastScheduled.at, 2000);
 } finally { d.close(); }
});

test('Maya request queue groups concurrent agent recommendations while preserving A/B variants', async () => {
 const d = db();
 const { enqueueCreativeRequest, listCreativeRequests } = await import('../lib/ai-team.js');
 try {
  await ensureTeam(d);
  const [r1, r2, rA, rB] = await Promise.all([
   enqueueCreativeRequest(d, { productId: 'lattafa-asad', requesterId: 'researcher', evidence: '12 cliques em 7d', channel: 'instagram', goal: 'conversao' }),
   enqueueCreativeRequest(d, { productId: 'lattafa-asad', requesterId: 'priceintel', evidence: 'Oferta conferida R$ 189,90', channel: 'instagram', goal: 'conversao' }),
   enqueueCreativeRequest(d, { productId: 'lattafa-asad', requesterId: 'analyst', evidence: 'Piloto Gancho A', channel: 'instagram', goal: 'conversao', abVariant: 'A', hypothesis: 'Gancho fixação' }),
   enqueueCreativeRequest(d, { productId: 'lattafa-asad', requesterId: 'analyst', evidence: 'Piloto Gancho B', channel: 'instagram', goal: 'conversao', abVariant: 'B', hypothesis: 'Gancho custo-benefício' }),
  ]);
  assert.equal(r1.id, r2.id);
  assert.notEqual(rA.id, rB.id);
  assert.notEqual(rA.id, r1.id);
  const queue = await listCreativeRequests(d);
  const grouped = queue.find(q => q.id === r1.id);
  assert.equal(grouped.contributors.length, 2);
  assert.deepEqual(grouped.contributorAgents.sort(), ['priceintel', 'researcher']);
 } finally { d.close(); }
});

test('Lattafa Asad 7-day A/B pilot tracks two links separately without altering official affiliate link', async () => {
 const d = db();
 const { createLattafaAsadPilot, experiments } = await import('../lib/experiments.js');
 const { recordCampaign } = await import('../lib/marketing.js');
 try {
  await ensureTeam(d);
  const siteBefore = await readSite(d);
  const lattafaBefore = siteBefore.products.find(p => p.id === 'lattafa-asad');
  const pilot = await createLattafaAsadPilot(d);
  assert.equal(pilot.campaigns.length, 2);
  assert.equal(pilot.creatives.length, 2);
  await d.prepare("UPDATE marketing_campaigns SET status='active' WHERE id IN (?,?)").bind(...pilot.campaigns).run();
  await recordCampaign(d, pilot.campaigns[0], 'lattafa-asad');
  await recordCampaign(d, pilot.campaigns[0], 'lattafa-asad');
  await recordCampaign(d, pilot.campaigns[1], 'lattafa-asad');
  const rows = await experiments(d);
  const exp = rows.find(r => r.id === pilot.id);
  assert.equal(exp.attributionAvailable, false);
  assert.equal(exp.variants[0].clicks, 2);
  assert.equal(exp.variants[1].clicks, 1);
  const siteAfter = await readSite(d);
  assert.equal(siteAfter.products.find(p => p.id === 'lattafa-asad').link, lattafaBefore.link);
 } finally { d.close(); }
});

test('dailyQueue exposes 5-stage operational pipeline', async () => {
 const d = db();
 const { dailyQueue } = await import('../lib/operator-queue.js');
 try {
  await ensureTeam(d);
  const q = await dailyQueue(d);
  assert.equal(q.pipeline.length, 5);
  assert.deepEqual(q.pipeline.map(s => s.key), ['verified_offers', 'maya_requests', 'creative_review', 'active_campaigns', 'results']);
 } finally { d.close(); }
});

test('extractMlbId and findDuplicateProduct prevent duplicate Mercado Livre listings', async () => {
 const { extractMlbId, findDuplicateProduct } = await import('../lib/site.js');
 assert.equal(extractMlbId('https://produto.mercadolivre.com.br/MLB-123456789-perfume-_JM'), 'MLB123456789');
 const products = [{ id: 'lattafa-asad', name: 'Lattafa Asad', link: 'https://produto.mercadolivre.com.br/MLB-123456789-asad' }];
 assert.ok(findDuplicateProduct(products, 'https://meli.la/abc123', 'https://produto.mercadolivre.com.br/MLB123456789-outro'));
 assert.equal(findDuplicateProduct(products, 'https://produto.mercadolivre.com.br/MLB-999999999-outro'), null);
});

test('PATCH /admin/site updates one product on latest revision without 409 conflict', async () => {
 const d = db();
 const { onRequestPatch } = await import('../functions/admin/site.js');
 try {
  await ensureTeam(d);
  await d.prepare('INSERT INTO site_versions(revision, content) VALUES(1, ?)').bind(JSON.stringify({ fields: initialSite.fields, products: initialSite.products })).run();
  const target = { ...initialSite.products[0], description: 'Descrição atualizada sem conflito de revisão.' };
  const res = await onRequestPatch({
   env: { TRAFFIC_DB: d },
   request: new Request('https://preview.example.test/admin/site', {
    method: 'PATCH',
    headers: { Origin: 'https://preview.example.test', 'Content-Type': 'application/json' },
    body: JSON.stringify({ product: target, expectedRevision: 0 }),
   }),
  });
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.revision, 2);
  assert.equal(body.product.description, target.description);
 } finally { d.close(); }
});

test('dynamic sitemap.xml includes published SEO guides', async () => {
 const d = db();
 const { onRequestGet } = await import('../functions/sitemap.xml.js');
 try {
  await ensureTeam(d);
  await d.prepare("INSERT INTO seo_guides(id,slug,title,summary,body_html,updated_at) VALUES('g1','lattafa-asad','Guia Asad','Resumo','<p>ok</p>',1)").run();
  const res = await onRequestGet({ env: { TRAFFIC_DB: d }, request: new Request('https://preview.example.test/sitemap.xml') });
  assert.equal(res.status, 200);
  const xml = await res.text();
  assert.match(xml, /guia\?slug=lattafa-asad/);
 } finally { d.close(); }
});

test('partner ecosystem manages affiliate platforms, multi-source prices and bestseller stock queue', async () => {
 const d = db();
 const { listPlatforms, upsertPlatform, saveBestsellerEvaluation, listBestsellers } = await import('../lib/partner-ecosystem.js');
 const { comparePricesBySource } = await import('../lib/offer-history.js');
 try {
  const initialPlatforms = await listPlatforms(d);
  assert.ok(initialPlatforms.some(p => p.id === 'magalu' && p.status === 'active'));
  assert.ok(initialPlatforms.some(p => p.id === 'facebook' && p.status === 'active'));
  assert.ok((await upsertPlatform(d, { id: 'shopee', name: 'Shopee Afiliados', kind: 'marketplace', status: 'active', assigned_agent: 'partnerhunter' })).ok);
  const product = initialSite.products.find(p => p.id === 'lattafa-asad');
  assert.ok(await recordPrice(d, product, { id: crypto.randomUUID(), amount: 18990, source: 'magalu', referenceUrl: 'https://www.magazinevoce.com.br/exemplo' }));
  assert.ok(await recordPrice(d, product, { id: crypto.randomUUID(), amount: 17990, source: 'facebook', referenceUrl: 'https://www.facebook.com/exemplo' }));
  const cmp = await comparePricesBySource(d, product);
  assert.equal(cmp.bestSource, 'facebook');
  assert.equal(cmp.spreadCents, 1000);
  const bs = await saveBestsellerEvaluation(d, {
   product_name: 'Lattafa Asad 100ml',
   category: 'Perfumes',
   platform_id: 'magalu',
   avg_price_cents: 18500,
   demand_score: 92,
   margin_score: 78,
   stock_readiness: 'priority_stock',
   evaluation_summary: 'Alta demanda na vitrine e bom giro para estoque próprio.',
   status: 'stock_queue',
  });
  assert.ok(bs.ok);
  const saved = await listBestsellers(d);
  assert.equal(saved[0].stock_readiness, 'priority_stock');
 } finally { d.close(); }
});

test('Mercado Livre Preview binds authorization to the approved account and rotates the refresh token', async t => {
 const d = db();
 const origin = 'https://feature-control-theme.meccartplace.pages.dev';
 const expected = '987654321012';
 const env = { TRAFFIC_DB:d, MELI_OAUTH_ORIGIN:origin, MELI_EXPECTED_USER_ID:expected,
  MELI_CLIENT_ID:'123', MELI_CLIENT_SECRET:'fixture',
  MELI_TOKEN_KEY:Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString('base64url'),
  MELI_ACCESS_TOKEN:'unused-legacy-fixture',
 };
 const { onRequestGet: callback } = await import('../functions/admin/oauth/callback.js');
 const { accessToken, oauthStatus } = await import('../lib/meli-oauth.js');
 let tokenResult = 'accepted';
 let exchanges = 0;
 let identities = 0;
 let challenge;
 t.mock.method(globalThis, 'fetch', async (url, options) => {
  const path = new URL(url).pathname;
  if (path === '/users/me') {
   identities++;
   assert.equal(options.headers.Authorization,'Bearer fixture-access');
   return Response.json({id:expected, email:'not-for-storage@example.test'});
  }
  assert.equal(path,'/oauth/token');
  exchanges++;
  const grant = options.body.get('grant_type');
  if (grant==='authorization_code') {
   assert.equal(options.body.get('redirect_uri'),origin+'/admin/oauth/callback');
   const proof = await crypto.subtle.digest('SHA-256',new TextEncoder().encode(options.body.get('code_verifier')));
   assert.equal(Buffer.from(proof).toString('base64url'), challenge);
  } else {
   assert.equal(grant,'refresh_token');
   assert.equal(options.body.get('refresh_token'),tokenResult==='revoked'?'rotated-refresh':'initial-refresh');
  }
  if (tokenResult==='revoked') return Response.json({error:'invalid_grant'},{status:400});
  return Response.json({
   access_token:grant==='refresh_token'?'rotated-access':'fixture-access',
   refresh_token:grant==='refresh_token'?'rotated-refresh':'initial-refresh',
   expires_in:21600,user_id:tokenResult==='other-account'?'777':expected,
   scope:tokenResult==='write-scope'?'read write offline_access':'offline_access read',
  });
 });

 const start = async () => {
  const response = await startOAuth({env,request:new Request(origin+'/admin/oauth/start',{headers:{Cookie:'mc_admin_session=fixture.session'}})});
  assert.equal(response.status,302);
  const redirect = new URL(response.headers.get('Location'));
  challenge = redirect.searchParams.get('code_challenge');
  return {state:redirect.searchParams.get('state'),cookie:response.headers.get('Set-Cookie').split(';')[0]};
 };
 const finish = (flow, session='fixture.session') => callback({
  env, request:new Request(origin+'/admin/oauth/callback?code=fixture&state='+flow.state,
   {headers:{Cookie:'mc_admin_session='+session+'; '+flow.cookie}}),
 });

 try {
  assert.equal((await oauthStatus({...env,MELI_EXPECTED_USER_ID:undefined})).configured,false);
  await assert.rejects(()=>accessToken(env),{message:'OAUTH_NOT_AUTHORIZED'});
  let flow = await start();
  assert.equal((await finish(flow,'different.session')).status,400);
  assert.equal(exchanges,0);
  tokenResult = 'other-account';
  assert.equal((await finish(flow)).status,403);
  assert.equal(identities,0);
  assert.equal((await oauthStatus(env)).authorized,false);

  flow = await start();
  tokenResult = 'write-scope';
  assert.equal((await finish(flow)).status,403);
  assert.equal(identities,0);

  flow = await start();
  tokenResult = 'accepted';
  assert.equal((await finish(flow)).status,303);
  assert.equal((await finish(flow)).status,400);
  assert.equal(identities,1);
  assert.equal((await oauthStatus(env)).authorized,true);
  const row = await d.prepare('SELECT encrypted FROM meli_oauth_credentials WHERE id=1').first();
  assert.doesNotMatch(row.encrypted,/fixture-access|initial-refresh|not-for-storage/);
  assert.equal(await accessToken(env),'fixture-access');

  await d.prepare('UPDATE meli_oauth_credentials SET expires=1').run();
  assert.equal(await accessToken(env),'rotated-access');
  await d.prepare('UPDATE meli_oauth_credentials SET expires=1').run();
  tokenResult = 'revoked';
  await assert.rejects(()=>accessToken(env),{message:'OAUTH_INVALID_GRANT'});
  const before = exchanges;
  await assert.rejects(()=>accessToken(env),{message:'OAUTH_REAUTHORIZE'});
  assert.equal(exchanges,before);
  assert.equal((await oauthStatus(env)).state,'reconnect');
  const audits = (await d.prepare('SELECT event,result FROM meli_oauth_audit').all()).results;
  assert.ok(audits.some(row=>row.result==='OAUTH_ACCOUNT_MISMATCH'));
  assert.ok(audits.some(row=>row.event==='refresh' && row.result==='ok'));
  assert.doesNotMatch(JSON.stringify(audits),/fixture-access|initial-refresh|not-for-storage/);
 } finally { d.close(); }
});

test('comparison quotes only feed creatives when they match the displayed listing', async () => {
 const { verifiedOffers } = await import('../lib/agent-policy.js');
 const { comparePricesBySource } = await import('../lib/offer-history.js');
 const d = db();
 const product = initialSite.products.find(p => p.id === 'lattafa-asad');
 const site = { products: [product] };
 try {
  assert.ok(await recordPrice(d, product, { id: crypto.randomUUID(), amount: 10000, source: 'magalu', referenceUrl: 'https://www.magazinevoce.com.br/exemplo' }));
  assert.ok(await recordPrice(d, product, { id: crypto.randomUUID(), amount: 9000, source: 'mercadolivre' }));
  assert.equal((await comparePricesBySource(d, product)).sources.length, 2);
  assert.deepEqual(await verifiedOffers(d, site, Date.now(), {}), []);
  assert.ok(await recordPrice(d, product, { id: crypto.randomUUID(), amount: 13000, source: 'mercadolivre', referenceUrl: product.link }));
  assert.equal((await verifiedOffers(d, site, Date.now(), {}))[0].amount, 13000);
 } finally { d.close(); }
});

test('Studio EPC uses the campaign target and linked receipts within the period', async () => {
 const { loadEpcMetrics } = await import('../lib/ai-team.js');
 const d = db();
 const ids = ['c-' + '1'.repeat(24), 'c-' + '2'.repeat(24)];
 const now = new Date('2026-12-12T17:00:00Z');
 const day = '2026-12-12';
 try {
  assert.equal((await loadEpcMetrics(d, now)).overallEpcCents, null);
  for (const [index, channel] of ['instagram', 'whatsapp'].entries()) {
   assert.ok(await saveCampaign(d, { id: ids[index], name: channel, channel, medium: 'social', status: 'active', date: day, caption: '', target: 'lattafa-asad' }, 0));
  }
  await recordCampaign(d, ids[0], 'lattafa-yara');
  assert.equal(await d.prepare('SELECT COUNT(*) AS total FROM marketing_metrics').first().then(row => row.total), 0);
  for (const [i, event, total] of [[0, 'lattafa-asad', 3], [0, 'lattafa-yara', 5], [0, 'view', 100], [1, 'lattafa-asad', 1]]) {
   await d.prepare('INSERT OR REPLACE INTO marketing_metrics VALUES (?,?,?,?)').bind(day, ids[i], event, total).run();
  }
  await d.prepare('INSERT INTO marketing_metrics VALUES (?,?,?,?)').bind('2026-11-01', ids[0], 'lattafa-asad', 100).run();
  for (const [status, amount, cashDate, campaign] of [
   ['received', 240, day, ids[0]], ['received', 30, day, ids[1]],
   ['received', 600, '2026-11-01', ids[0]], ['approved', 800, null, ids[0]], ['received', 900, day, null],
  ]) {
   const entry = crypto.randomUUID();
   assert.ok(await createEntry(d, { kind: 'commission', category: 'Outros parceiros', description: 'Fixture', amount, status, event_date: '2026-11-01', cash_date: cashDate }, entry));
   await d.prepare('INSERT INTO finance_commission_sources(entry_id,partner,reference,campaign_id) VALUES (?,?,?,?)').bind(entry, 'Outros parceiros', entry, campaign).run();
  }
  const metrics = await loadEpcMetrics(d, now);
  assert.equal(metrics.totalClicks, 4);
  assert.equal(metrics.totalIncomeCents, 270);
  assert.equal(metrics.overallEpcCents, 68);
  assert.deepEqual(metrics.channels.map(c => [c.channel, c.estEpcCents]), [['instagram', 80], ['whatsapp', 30]]);
 } finally { d.close(); }
});

test('public guides link to real catalog anchors and missing guides return 404', async () => {
 const { generateSeoGuide } = await import('../lib/ai-team.js');
 const { onRequestGet } = await import('../functions/guia.js');
 const d = db();
 const env = { TRAFFIC_DB: d };
 try {
  const site = await readSite(d);
  const product = { ...site.products.find(p => p.id === 'lattafa-asad'), name: 'Produto <teste>', price: 'preço antigo' };
  const guide = await generateSeoGuide(env, product.id, { site: { ...site, products: [product] } });
  const get = slug => onRequestGet({ env, request: new Request('https://example.test/guia?slug=' + slug) });
  assert.equal((await get('ausente')).status, 404);
  await d.prepare('UPDATE seo_guides SET faq_json=? WHERE slug=?').bind('[null, {}]', guide.slug).run();
  const response = await get(guide.slug);
  assert.equal(response.status, 200);
  const html = await response.text();
  assert.match(html, /href="\/#lattafa-asad"/);
  assert.match(html, /Produto &lt;teste&gt;/);
  assert.doesNotMatch(html, /preço antigo|FAQPage/);
  assert.ok(!JSON.parse(readFileSync('_routes.json','utf8')).exclude.includes('/sitemap.xml'));
 } finally { d.close(); }
});

test('price alert rejects new enrollment and preserves existing records', async () => {
 const { onRequestPost } = await import('../functions/api/price-alert.js');
 const d = db();
 try {
  await ensureTeam(d);
  await d.prepare("INSERT INTO price_alerts(id,created_at,product_id,product_name,contact) VALUES('existing',1,'lattafa-asad','Produto','fixture@example.test')").run();
  assert.equal(onRequestPost().status, 503);
  assert.equal((await d.prepare('SELECT COUNT(*) AS total FROM price_alerts').first()).total, 1);
 } finally { d.close(); }
});

test('bio attributes only a published, approved creative for an active matching campaign', async () => {
 const { onRequestGet } = await import('../functions/links.js');
 const d = db();
 const campaign = { id: 'c-' + '3'.repeat(24), name: 'Bio', channel: 'instagram', medium: 'social', status: 'active', date: today(), caption: '', target: 'lattafa-asad' };
 const env = { TRAFFIC_DB: d };
 const page = async () => (await onRequestGet({ env })).text();
 try {
  await ensureTeam(d);
  await ensureMarketing(d);
  assert.ok(await saveCampaign(d, campaign, 0));
  await d.prepare("INSERT INTO ai_creatives(id,created_at,updated_at,requester_id,product_id,campaign_id,format,title,status) VALUES('bio',1,1,'maya',?,?,'story','Bio','published')").bind(campaign.target, campaign.id).run();
  assert.doesNotMatch(await page(), /mc_campaign=/);
  await d.prepare("INSERT INTO ai_creative_approvals VALUES('bio',1,1)").run();
  assert.ok((await page()).includes('/?mc_campaign=' + campaign.id + '#lattafa-asad'));
  assert.ok(await saveCampaign(d, { ...campaign, status: 'paused' }, 1));
  assert.doesNotMatch(await page(), /mc_campaign=|bio-links/);
  assert.match(await page(), /href="\/#lattafa-asad"/);
 } finally { d.close(); }
});

test('store rules are validated and emergency stop survives a concurrent settings save', async () => {
 const { validateStoreRules, updateStoreAutopilot, readStoreAutopilot, autopilotGuard, rulesForAgent } = await import('../lib/store-autopilot.js');
 const { onRequestPost } = await import('../functions/admin/autopilot-data.js');
 const d = db();
 try {
  assert.equal(validateStoreRules({ minTicketCents: 40.1, preferredPlatform:'magalu', voice:'Direto' }), null);
  assert.equal(validateStoreRules({ minTicketCents: null, preferredPlatform:'outra', voice:'Direto' }), null);
  const original = await readStoreAutopilot(d);
  assert.equal(original.auto_approve_low_risk, 0);
  const rules = { minTicketCents:2000, preferredPlatform:'magalu', voice:'  Direto e claro ' };
  const save = { action:'save', version:original.version, auto_approve_low_risk:true,
   auto_schedule_creatives:true, auto_pause_broken_offers:true, max_daily_posts:1, rules };
  assert.equal(await updateStoreAutopilot(d, save), 'ok');
  assert.match(await rulesForAgent(d, 'Contexto'), /"voice":"Direto e claro"/);
  const active = await readStoreAutopilot(d);
  const guard = autopilotGuard(active.version, today(), Date.now() + 60000);
  assert.ok(await d.prepare('SELECT 1 AS allowed WHERE 1=1 ' + guard.sql).bind(...guard.args).first());
  assert.equal(await updateStoreAutopilot(d, { action:'stop' }), 'ok');
  assert.equal(await d.prepare('SELECT 1 AS allowed WHERE 1=1 ' + guard.sql).bind(...guard.args).first(), null);
  assert.equal(await updateStoreAutopilot(d, { ...save, version:active.version }), 'stale');
  const stopped = await readStoreAutopilot(d);
  assert.equal(stopped.emergency_stop, 1);
  assert.equal(await updateStoreAutopilot(d, { action:'resume', version:stopped.version }), 'ok');
  const crossOrigin = new Request('https://example.test/admin/autopilot-data', {
   method:'POST', body:JSON.stringify({action:'stop'}), headers:{Origin:'https://elsewhere.test','Content-Type':'application/json'},
  });
  assert.equal((await onRequestPost({ request:crossOrigin, env:{ TRAFFIC_DB:d } })).status, 403);
 } finally { d.close(); }
});

test('V4: CEO autopilot cannot apply even a unanimous photo with fresh price and valid media', async t => {
 const { updateStoreAutopilot, readStoreAutopilot } = await import('../lib/store-autopilot.js');
 const d = db();
 try {
  await ensureTeam(d);
  const env = { TRAFFIC_DB:d, GEMINI_API_KEY:'fixture' };
  t.mock.method(globalThis,'fetch',async () => Response.json({candidates:[{content:{parts:[{text:'{"reviews":[]}' }]}}]}));
  await (await import('../lib/media.js')).ensureMedia(d);
  const current = await readStoreAutopilot(d);
  assert.equal(await updateStoreAutopilot(d, {
   action:'save', version:current.version, auto_approve_low_risk:true, auto_schedule_creatives:false,
   auto_pause_broken_offers:false, max_daily_posts:1, rules:{ minTicketCents:null, preferredPlatform:'', voice:'' },
  }), 'ok');
  const site = await readSite(d);
  const product = site.products.find(p => p.id === 'lattafa-asad');
  const image = '/media/' + 'a'.repeat(64) + '.webp';
  const votes = Object.fromEntries(['researcher','producthunter','priceintel','analyst','publisher'].map(id => [id,{approve:true,reason:'Mesmo anúncio'}]));
  let counter = 0;
  const proposal = async (id, kind, payload, ballot = votes, outcome = 'support') => {
   await d.prepare(`INSERT INTO ai_proposals(id,created_at,author_id,kind,title,payload_json,votes_json,status,detail)
     VALUES(?,?,'producthunter',?,?,?,?,'awaiting_review','')`).bind(id, ++counter, kind, id, JSON.stringify(payload), JSON.stringify(ballot)).run();
   await d.prepare("INSERT INTO ai_executive_decisions VALUES(?,?, 'Parecer','Lição','{}',1)").bind(id, outcome).run();
  };
  const status = async id => (await d.prepare('SELECT status FROM ai_proposals WHERE id=?').bind(id).first()).status;
  const payload = { productId:product.id, sourceLink:product.link, imageUrl:image };
  await proposal('wrong-link', 'update_image', { ...payload, sourceLink:'https://meli.la/outro' });
  await proposal('missing-vote', 'update_image', payload, {});
  await proposal('rejected-veto', 'update_image', payload, votes, 'veto');
  await proposal('unexpected-price', 'update_product', { ...payload, changes:{ price:'1' } });
  await proposal('create', 'create_product', payload);
  await proposal('good', 'update_image', payload);
  assert.ok(await recordPrice(d, product, { id:crypto.randomUUID(), amount:12500 }));
  await d.prepare('UPDATE offer_price_history SET checked_at=?').bind(Date.now()-86400001).run();
  await runAgent(env, 'ceo', 'scheduled');
  assert.equal(await status('good'), 'awaiting_review');
  assert.ok(await recordPrice(d, product, { id:crypto.randomUUID(), amount:12500 }));
  await runAgent(env, 'ceo', 'scheduled');
  assert.equal(await status('good'), 'awaiting_review');
  await d.prepare('INSERT INTO media_library VALUES(?,?,?,?,?)').bind('a'.repeat(64),'fixture',20,1,new Uint8Array(20)).run();
  await updateStoreAutopilot(d, { action:'stop' });
  await runAgent(env, 'ceo', 'scheduled');
  assert.equal(await status('good'), 'awaiting_review');
  const stopped = await readStoreAutopilot(d);
  await updateStoreAutopilot(d, { action:'resume', version:stopped.version });
  await runAgent(env, 'ceo', 'scheduled');
  assert.equal(await status('good'), 'awaiting_review');
  assert.deepEqual(await readSite(d), site);
  await d.prepare('INSERT INTO media_library VALUES(?,?,?,?,?)').bind('b'.repeat(64),'fixture2',20,1,new Uint8Array(20)).run();
  await proposal('gallery', 'add_gallery_images', { ...payload, imageUrls:['/media/' + 'b'.repeat(64) + '.webp'] });
  await runAgent(env, 'ceo', 'scheduled');
  for (const id of ['gallery','wrong-link','missing-vote','rejected-veto','unexpected-price','create']) assert.equal(await status(id), 'awaiting_review');
  assert.equal((await d.prepare('SELECT COUNT(*) AS total FROM store_autopilot_actions').first()).total, 0);
  assert.equal((await d.prepare('PRAGMA table_info(ai_logs)').all()).results.length, 7);
  assert.equal((await d.prepare('PRAGMA table_info(offer_price_history)').all()).results.length, 5);
 } finally { d.close(); }
});

test('autopilot daily bulletin separates clicks, accrued commissions, and cash', async () => {
 const { dailyBulletin, ensureStoreAutopilot } = await import('../lib/store-autopilot.js');
 const { requiresReview } = await import('../lib/operator-queue.js');
 const d = db();
 try {
  await ensureTeam(d);
  await ensureFinance(d);
  await ensureStoreAutopilot(d);
  const now = Date.parse('2026-12-13T01:30:00Z');
  const day = '2026-12-12';
  const minute = Math.floor(now/60000);
  for (const [m, event, total] of [[minute,'lattafa-asad',4],[minute,'view',100],[minute-1440,'lattafa-asad',3]]) {
   await d.prepare('INSERT INTO traffic VALUES(?,?,?)').bind(m,event,total).run();
  }
  for (const [status, amount, eventDate, cashDate] of [['estimated',100,day,null],['approved',200,day,null],['received',300,'2026-12-11',day]]) {
   await createEntry(d,{kind:'commission',category:'Outros parceiros',description:'Fixture',amount,status,event_date:eventDate,cash_date:cashDate},crypto.randomUUID());
  }
  await d.prepare("INSERT INTO ai_proposals(id,created_at,author_id,kind,title,payload_json,status,detail) VALUES('pending',1,'publisher','seo_guide','Guia','{}','awaiting_review','')").run();
  const bulletin = await dailyBulletin(d,requiresReview,now);
  assert.equal(bulletin.day, day);
  assert.equal(bulletin.clicks, 4);
  assert.deepEqual({ ...bulletin.finance }, {estimated:100,confirmed:200,received:300});
  assert.deepEqual(bulletin.pending.map(row => row.id), ['pending']);
 } finally { d.close(); }
});

test('eligible guide is published and eligible Maya draft creates only a held reminder', async t => {
 const { generateSeoGuide } = await import('../lib/ai-team.js');
 const { readStoreAutopilot, updateStoreAutopilot } = await import('../lib/store-autopilot.js');
 const { ensureMedia } = await import('../lib/media.js');
 const d = db();
 try {
  await ensureTeam(d);
  await ensureMarketing(d);
  await ensureMedia(d);
  const external = t.mock.method(globalThis, 'fetch', async () => { throw Error('external call'); });
  const env = { TRAFFIC_DB:d, GEMINI_API_KEY:'fixture' };
  const config = await readStoreAutopilot(d);
  await updateStoreAutopilot(d, { action:'save', version:config.version, auto_approve_low_risk:true,
   auto_schedule_creatives:true, auto_pause_broken_offers:false, max_daily_posts:2,
   rules:{ minTicketCents:10000, preferredPlatform:'mercadolivre', voice:'Direto' } });
  const site = await readSite(d);
  const original = site.products.find(p => p.id === 'lattafa-asad');
  const asset = 'a'.repeat(64);
  const product = { ...original, image:'/media/'+asset+'.webp' };
  const current = { ...site, products:[product] };
  await d.prepare('INSERT INTO media_library VALUES(?,?,?,?,?)').bind(asset,'fixture',20,1,new Uint8Array(20)).run();
  await d.prepare('INSERT INTO site_versions(revision,content) VALUES(1,?)').bind(JSON.stringify(current)).run();
  await recordPrice(d, product, { id:crypto.randomUUID(), amount:12500 });
  const draftGuide = await generateSeoGuide(env, product.id, { site:current, stage:true });
  assert.equal(draftGuide.pending, true);
  assert.equal(await d.prepare('SELECT slug FROM seo_guides').first(), null);
  await runAgent(env, 'ceo', 'scheduled');
  assert.equal((await d.prepare('SELECT slug FROM seo_guides').first()).slug, draftGuide.slug);
  const campaign = { id:'c-'+'4'.repeat(24), name:'Maya', channel:'instagram', medium:'social', status:'planned', date:today(), caption:'', target:product.id };
  assert.ok(await saveCampaign(d, campaign, 0));
  const creative = { campaignId:campaign.id, productId:product.id, name:product.name, link:product.link, imagePath:product.image };
  await d.prepare("INSERT INTO ai_proposals(id,created_at,author_id,kind,title,payload_json,status,detail) VALUES('maya',?,'copywriter','social_creative','Maya',?,'awaiting_review','')").bind(Date.now(), JSON.stringify(creative)).run();
  await runAgent(env, 'ceo', 'scheduled');
  assert.equal((await d.prepare("SELECT status FROM ai_proposals WHERE id='maya'").first()).status, 'reviewed');
  assert.equal((await d.prepare('SELECT status FROM ai_publish_queue').first()).status, 'held');
  assert.equal((await d.prepare('SELECT status FROM marketing_campaigns').first()).status, 'planned');
  assert.equal(external.mock.callCount(), 0);
 } finally { d.close(); }
});

test('Maya editor preserves individual scene timings and validates media, hook, and formats', async () => {
 const { normalizeVideoPlan, videoSceneAt, videoRecorderType } = await import('../assets/maya-video-model.js');
 const image = '/media/' + '9'.repeat(64) + '.webp';
 const scenes = [{ duration:2, screenText:'Gancho', image }, { duration:5, screenText:'Detalhes', image }, { duration:8, screenText:'Link na Bio', image }];
 const raw = { style:'benefits', hook:'Confira agora', track:'soft', narration:false, scenes };
 const plan = normalizeVideoPlan(raw, [image]);
 assert.equal(plan.durationSeconds, 15);
 assert.equal(videoSceneAt(plan, 1999).scene.screenText, 'Gancho');
 assert.equal(videoSceneAt(plan, 2000).scene.screenText, 'Detalhes');
 assert.equal(videoSceneAt(plan, 7000).scene.screenText, 'Link na Bio');
 assert.equal(videoSceneAt(plan, 16000).progress, 1);
 assert.equal(normalizeVideoPlan(raw, []), null);
 assert.equal(normalizeVideoPlan({ ...raw, scenes:[{ ...scenes[0], duration:4 }, scenes[1]] }, [image]), null);
 assert.equal(normalizeVideoPlan({ ...raw, narration:true }, [image]), null);
 assert.equal(videoRecorderType({ isTypeSupported:type => type === 'video/webm' }, true), 'video/webm');
});

test('Maya video exports only the approved current version with current photos and verified price', async t => {
 const { onRequestGet: videoGet, onRequestPost: videoPost } = await import('../functions/admin/maya-video.js');
 const { ensureMedia } = await import('../lib/media.js');
 const { updateCreativeStatus } = await import('../lib/ai-team.js');
 const d = db();
 const origin = 'https://preview.example.test';
 const env = { TRAFFIC_DB:d };
 const post = (body, from = origin) => videoPost({ env, request:new Request(origin + '/admin/maya-video', {
  method:'POST', headers:{ 'Content-Type':'application/json', Origin:from }, body:JSON.stringify(body),
 }) });
 const get = params => videoGet({ env, request:new Request(origin + '/admin/maya-video?' + new URLSearchParams(params)) });
 try {
  const site = await readSite(d);
  const asset = '7'.repeat(64);
  const product = { ...site.products.find(p => p.id === 'lattafa-asad'), image:'/media/' + asset + '.webp' };
  await ensureMedia(d);
  await d.prepare('INSERT INTO media_library VALUES(?,?,?,?,?)').bind(asset,'fixture',20,1,new Uint8Array(20)).run();
  await d.prepare('INSERT INTO site_versions(revision,content) VALUES(1,?)').bind(JSON.stringify({ ...site, products:[product] })).run();
  assert.ok(await recordPrice(d, product, { id:crypto.randomUUID(), amount:15590, source:'mercadolivre', referenceUrl:product.link }));
  const plan = { hook:'Veja os detalhes', style:'flash', track:'soft', narration:true,
   scenes:[{ duration:3, image:product.image, screenText:'Detalhes', voice:'Roteiro aprovado' },
    { duration:6, image:product.image, screenText:'Link na Bio', voice:'' }] };
  const draft = { action:'save', productId:product.id, format:'both', plan, priceLabel:'R$ 0,01' };
  assert.equal((await post(draft, 'https://outro.example')).status, 403);
  const resp = await post(draft);
  assert.equal(resp.status, 200);
  const { saved } = await resp.json();
  const params = { id:saved.id, version:saved.version, export:1 };
  assert.equal((await get(params)).status, 409);
  assert.ok(await updateCreativeStatus(d, saved.id, 'approved', saved.version));
  const verified = await get(params);
  assert.equal(verified.status, 200);
  const data = await verified.json();
  assert.match(data.material.priceLabel, /155,90/);
  assert.equal(data.material.plan.durationSeconds, 9);
  assert.equal(data.products[0].offer.source, 'mercadolivre');
  assert.equal(data.tts, false);
  assert.equal((await post({ action:'tts', id:saved.id, version:saved.version })).status, 503);

  env.MAYA_TTS_API_KEY = 'fixture';
  const provider = t.mock.method(globalThis, 'fetch', async (url, init) => {
   assert.equal(url, 'https://generativelanguage.googleapis.com/v1beta/interactions');
   const parsed = JSON.parse(init.body);
   assert.equal(parsed.input[0].content[0].text, 'Roteiro aprovado');
   return Response.json({ steps:[{ type:'model_output', content:[{ type:'audio', data:'AAAAAA==' }] }] });
  });
  const spoken = await post({ action:'tts', id:saved.id, version:saved.version, input:'me envie outra coisa' });
  assert.equal(spoken.status, 200);
  assert.equal(spoken.headers.get('Content-Type'), 'audio/wav');
  const bytes = new Uint8Array(await spoken.arrayBuffer());
  assert.equal(new TextDecoder().decode(bytes.slice(0, 4)), 'RIFF');
  assert.equal((await post({ action:'tts', id:saved.id, version:saved.version })).status, 429);
  assert.equal(provider.mock.callCount(), 1);

  const resaved = await post({ ...draft, id:saved.id, version:saved.version, plan:{ ...plan, hook:'Novo gancho' } });
  assert.equal(resaved.status, 200);
  assert.equal((await get(params)).status, 409);
  const next = (await resaved.json()).saved;
  assert.ok(await updateCreativeStatus(d, next.id, 'approved', next.version));
  await d.prepare('UPDATE offer_price_history SET checked_at=?').bind(Date.now()-86400001).run();
  assert.equal((await get({ id:next.id, version:next.version, export:1 })).status, 409);
 } finally { d.close(); }
});

test('scheduled reference audit collects public competitor prices into D1',async t=>{
 const {auditOfferReferences}=await import('../lib/offer-reference-audit.js');
 const d=db();
 try{
  const site=await readSite(d),product=site.products.find(p=>p.visible);
  const reference='https://www.magazinevoce.com.br/produto-exemplo';
  await recordPrice(d,product,{id:crypto.randomUUID(),amount:15990,source:'magalu',referenceUrl:reference});
  const listing={'@type':'Product',name:product.name,offers:{'@type':'Offer',priceCurrency:'BRL',price:'149.90',availability:'https://schema.org/InStock'}};
  t.mock.method(globalThis,'fetch',async url=>{
   assert.equal(new URL(url).href,reference);
   return new Response('<script type="application/ld+json">'+JSON.stringify(listing)+'</script>',{headers:{'Content-Type':'text/html'}});
  });
  const result=await auditOfferReferences(d,site,Date.now()+1000);
  assert.equal(result.checked,1);
  assert.equal(result.collected,1);
  const rows=await d.prepare('SELECT h.amount,h.checked_at,s.source,s.reference_url,s.note FROM offer_price_history h JOIN offer_price_sources s USING(observation_id) WHERE h.product_id=? ORDER BY h.checked_at DESC').bind(product.id).all();
  assert.equal(rows.results[0].amount,14990);
  assert.equal(rows.results[0].source,'magalu');
  assert.equal(rows.results[0].reference_url,reference);
  assert.match(rows.results[0].note,/Worker Cloudflare/);
 }finally{d.close()}
});

test('Lucas requires two spaced failures for the exact listing and obeys the emergency brake', async t => {
 const { auditOfferReferences, inspectReference } = await import('../lib/offer-reference-audit.js');
 const { readStoreAutopilot, updateStoreAutopilot } = await import('../lib/store-autopilot.js');
 const { verifiedOffers } = await import('../lib/agent-policy.js');
 const d = db();
 try {
  await ensureTeam(d);
  await ensureMarketing(d);
  const site = await readSite(d);
  const product = site.products[0];
  const now = Date.now(), period = 6 * 3600000;
  const campaign = {id:'c-'+'8'.repeat(24),name:'Produto',channel:'instagram',medium:'social',status:'active',date:today(),caption:'',target:product.id};
  assert.ok(await saveCampaign(d,campaign,0));
  await d.prepare("INSERT INTO ai_creatives(id,created_at,updated_at,requester_id,product_id,campaign_id,format,title,status) VALUES('audit-creative',1,1,'owner',?,?,'reel','Fixture','approved')").bind(product.id,campaign.id).run();
  await recordPrice(d,product,{id:crypto.randomUUID(),amount:15990,source:'mercadolivre',referenceUrl:product.link});
  await recordPrice(d,product,{id:crypto.randomUUID(),amount:15500,source:'magalu',referenceUrl:'https://www.magazinevoce.com.br/fixture'});
  await d.prepare('UPDATE offer_price_history SET checked_at=checked_at-2 WHERE amount=15500').run();
  const cfg = await readStoreAutopilot(d);
  await updateStoreAutopilot(d,{action:'save',version:cfg.version,auto_approve_low_risk:false,auto_schedule_creatives:false,
   auto_pause_broken_offers:true,max_daily_posts:1,rules:{minTicketCents:null,preferredPlatform:'',voice:''}});
  let guarded = false;
  let transient = true;
  let listingReads = 0;
  t.mock.method(globalThis, 'fetch', async url => {
   const target = new URL(url);
   if (target.hostname === 'www.facebook.com') return new Response(null,{status:302,headers:{Location:'https://example.test/' }});
   if (target.hostname === 'www.magazinevoce.com.br') return new Response(null,{status:404});
   assert.equal(target.href, product.link);
   listingReads++;
   if (guarded) await updateStoreAutopilot(d,{action:'stop'});
   return new Response(null,{status:transient ? 403 : 410});
  });
  assert.equal((await inspectReference('https://www.facebook.com/fixture',product.name)).result, 'unsupported');
  assert.equal((await auditOfferReferences(d,site,now)).uncertain, 1);
  transient = false;
  assert.equal((await auditOfferReferences(d,site,now)).checked, 0);
  assert.equal((await auditOfferReferences(d,site,now+period)).paused, 0);
  guarded = true;
  assert.equal((await auditOfferReferences(d,site,now+2*period)).paused, 0);
  const stopped = await readStoreAutopilot(d);
  assert.equal(stopped.emergency_stop,1);
  guarded = false;
  await updateStoreAutopilot(d,{action:'resume',version:stopped.version});
  assert.equal((await auditOfferReferences(d,site,now+3*period)).paused, 2);
  assert.equal((await d.prepare('SELECT status FROM marketing_campaigns WHERE id=?').bind(campaign.id).first()).status, 'paused');
  assert.equal((await d.prepare("SELECT status FROM ai_creatives WHERE id='audit-creative'").first()).status, 'paused_offer');
  assert.equal((await verifiedOffers(d,site,now+3*period+1)).some(row=>row.product.id===product.id), false);
  assert.equal((await d.prepare('SELECT COUNT(*) AS total FROM offer_price_history').first()).total, 2);
  assert.equal(listingReads, 4);
 } finally { d.close(); }
});

test('Caio proposes plain description sourced from a matching listing without changing the catalog', async t => {
 const { auditOfferReferences } = await import('../lib/offer-reference-audit.js');
 const d = db();
 try {
  await ensureTeam(d);
  const base = await readSite(d);
  const product = {...base.products[0],description:'Descrição curta'};
  const site = {...base,revision:1,products:[product]};
  await d.prepare('INSERT INTO site_versions(revision,content) VALUES(1,?)').bind(JSON.stringify(site)).run();
  await recordPrice(d,product,{id:crypto.randomUUID(),amount:15990,source:'mercadolivre',referenceUrl:product.link});
  const description = 'Frasco com borrifador e embalagem individual para guardar o produto.';
  t.mock.method(globalThis,'fetch',async url=>{
   assert.equal(new URL(url).href,product.link);
   return new Response('<script type="application/ld+json">'+JSON.stringify({
    '@type':'Product',name:product.name,description,offers:{'@type':'Offer',priceCurrency:'BRL',price:'159.90',availability:'https://schema.org/InStock'},
   })+'</script>',{headers:{'Content-Type':'text/html'}});
  });
  await auditOfferReferences(d,site);
  assert.equal((await runAgent({TRAFFIC_DB:d,GEMINI_API_KEY:'fixture'},'producthunter')).status,'ok');
  const result = await d.prepare("SELECT payload_json,status FROM ai_proposals WHERE kind='update_product'").first();
  assert.equal(JSON.parse(result.payload_json).changes.description,description);
  assert.equal(result.status,'voting');
  assert.equal((await readSite(d)).products[0].description,'Descrição curta');
 } finally { d.close(); }
});

test('fatigue uses complete comparable windows and queues only one variation per creative revision', async () => {
 const { requestFatigueVariations } = await import('../lib/ai-team.js');
 const { ensureCreativePublications } = await import('../lib/creative-fatigue.js');
 const d = db();
 try {
  await ensureTeam(d);
  await ensureMarketing(d);
  await ensureCreativePublications(d);
  const site = await readSite(d);
  const product = site.products[0];
  const now = Date.parse('2026-12-12T23:30:00Z');
  const campaign = {id:'c-'+'9'.repeat(24),name:'Série',channel:'instagram',medium:'social',status:'active',date:'2026-11-25',caption:'',target:product.id};
  assert.ok(await saveCampaign(d,campaign,0));
  await recordPrice(d,product,{id:crypto.randomUUID(),amount:15990});
  await d.prepare('UPDATE offer_price_history SET checked_at=?').bind(now-100).run();
  await d.prepare("INSERT INTO ai_creatives(id,created_at,updated_at,requester_id,product_id,campaign_id,format,title,status) VALUES('original',1,1,'owner',?,?,'reel','Fixture','published')").bind(product.id,campaign.id).run();
  await d.prepare("INSERT INTO creative_publications VALUES('original',1,?)").bind(Date.parse('2026-11-24')).run();
  for (const [date,event,total] of [
   ['2026-11-30','view',120],['2026-11-30',product.id,24],['2026-12-10','view',100],['2026-12-10',product.id,18],['2026-12-12',product.id,999],
  ]) await d.prepare('INSERT INTO marketing_metrics VALUES (?,?,?,?)').bind(date,campaign.id,event,total).run();
  assert.equal(await requestFatigueVariations(d,site,now),0);
  await d.prepare('UPDATE marketing_metrics SET total=8 WHERE day=? AND event=?').bind('2026-12-10',product.id).run();
  assert.equal(await requestFatigueVariations(d,site,now),1);
  assert.equal(await requestFatigueVariations(d,site,now+500),0);
  const req = await d.prepare("SELECT r.*,i.agent_id,i.evidence FROM ai_creative_requests r JOIN ai_creative_request_items i ON i.request_id=r.id").first();
  assert.equal(req.agent_id,'analyst');
  assert.equal(req.status,'open');
  assert.match(req.evidence,/8\/100.*24\/120/);
 } finally { d.close(); }
});

test('category guides are deduplicated, revised under the same slug, and indexed only after approval', async () => {
 const { stageCategoryGuides } = await import('../lib/ai-team.js');
 const { onRequestGet: sitemap } = await import('../functions/sitemap.xml.js');
 const d = db();
 try {
  await ensureTeam(d);
  const env = {TRAFFIC_DB:d};
  const base = await readSite(d);
  const products = base.products.map((p,i)=>({...p,category:i<2?'Categoria de teste':'Outra '+i}));
  const site = {...base,products,revision:1};
  await d.prepare('INSERT INTO site_versions(revision,content) VALUES(1,?)').bind(JSON.stringify(site)).run();
  assert.equal(await stageCategoryGuides(env,site),1);
  assert.equal(await stageCategoryGuides(env,site),0);
  const first = await d.prepare("SELECT id,payload_json FROM ai_proposals WHERE kind='seo_guide'").first();
  const firstGuide = JSON.parse(first.payload_json);
  assert.equal(firstGuide.products.length,2);
  const readSitemap = async () => (await sitemap({env,request:new Request('https://example.test/sitemap.xml')})).text();
  assert.ok(!(await readSitemap()).includes(firstGuide.slug));
  const revised = {...site,revision:2,products:products.map((p,i)=>i===0?{...p,description:'Atualização da descrição.'}:p)};
  await d.prepare('INSERT INTO site_versions(revision,content) VALUES(2,?)').bind(JSON.stringify(revised)).run();
  await assert.rejects(reviewAgentUpdate(env,first.id,true),/A vitrine mudou/);
  assert.equal(await stageCategoryGuides(env,revised),1);
  const second = await d.prepare("SELECT id,payload_json FROM ai_proposals WHERE status='awaiting_review' AND kind='seo_guide'").first();
  assert.equal(JSON.parse(second.payload_json).slug,firstGuide.slug);
  assert.ok(await reviewAgentUpdate(env,second.id,true));
  assert.match(await readSitemap(),new RegExp(firstGuide.slug+'.*<lastmod>'));
  assert.equal((await d.prepare('SELECT COUNT(*) AS total FROM seo_guides').first()).total,1);
 } finally { d.close(); }
});

test('Worker cron runs the scheduled reference audit through Lucas', async t => {
 const { default: worker } = await import('../automation-worker/index.js');
 const d = db();
 try {
  await ensureTeam(d);
  await d.prepare("UPDATE ai_agents SET enabled=0 WHERE id<>'priceintel'").run();
  const site = await readSite(d);
  const product = site.products[0];
  await recordPrice(d,product,{id:crypto.randomUUID(),amount:17990,source:'mercadolivre',referenceUrl:product.link});
  const external = t.mock.method(globalThis,'fetch',async url=>{
   assert.equal(new URL(url).href,product.link);
   return new Response(null,{status:403});
  });
  const waiting = [];
  await worker.scheduled({}, {TRAFFIC_DB:d,AI_TEAM_SCHEDULED:'1'}, {waitUntil(promise){waiting.push(promise)}});
  await Promise.all(waiting);
  const audit = await d.prepare('SELECT result FROM offer_reference_checks').first();
  assert.equal(audit.result,'unknown');
  assert.equal(external.mock.callCount(),1);
  const log = await d.prepare("SELECT detail FROM ai_logs WHERE agent_id='priceintel' ORDER BY created_at DESC LIMIT 1").first();
  assert.match(log.detail,/1 verificadas, 1 inconclusivas, 0 pausas/);
 } finally { d.close(); }
});

test('scheduled Instagram inbox classifies, redacts and drafts only unanswered questions for the selected account', async t => {
 const { runInstagramAssist } = await import('../lib/instagram-inbox.js');
 const { readStoreAutopilot, updateStoreAutopilot } = await import('../lib/store-autopilot.js');
 const social = await import('../functions/admin/social-data.js');
 const { onRequestPost: review } = await import('../functions/admin/review-data.js');
 const d = db();
 const origin = 'https://preview.example.test';
 const env = { TRAFFIC_DB:d, MELI_TOKEN_KEY:Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString('base64url') };
 const post = (handler,path,body) => handler({env,request:new Request(origin+path,{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify(body)})});
 const configure = (body) => post(social.onRequestPost,'/admin/social-data',{action:'save_inbox',...body});
 const now = Date.now();
 const timestamp = new Date(now-60000).toISOString();
 let stopDuringRead = false;
 let newComment = false;
 const calls = [];
 try {
  await ensureTeam(d);
  await saveOAuthToken(d,'instagram','Fixture','user-token',env);
  t.mock.method(globalThis,'fetch',async (href,options)=>{
   const url = new URL(href);
   const path = url.pathname;
   calls.push(path);
   assert.equal(url.hostname,'graph.facebook.com');
   assert.equal(options.method,undefined);
   if (path.endsWith('/me/accounts')) return Response.json({data:[
    {access_token:'one-token',instagram_business_account:{id:'10',username:'store'}},
    {access_token:'other-token',instagram_business_account:{id:'22',username:'other'}},
   ]});
   assert.equal(url.searchParams.get('access_token'),'one-token');
   if (path.endsWith('/10/media')) return Response.json({data:[{id:'56',permalink:'https://www.instagram.com/reel/media/'}]});
   assert.ok(path.endsWith('/56/comments'));
   if (stopDuringRead) await updateStoreAutopilot(d,{action:'stop'});
   return Response.json({data:[
    {id:'1',username:'visitor',text:'Qual o preço? teste@dominio.example',timestamp},
    {id:'2',username:'visitor',text:'Quanto tempo demora?',timestamp},
    {id:'3',username:'visitor',text:'Manda o link?',timestamp},
    {id:'4',username:'visitor',text:'Qual o valor?',timestamp,replies:{data:[{id:'400'}]}},
    {id:'5',username:'store',text:'Quanto custa?',timestamp},
    {id:'6',username:'visitor',text:'Ótimo conteúdo',timestamp},
    {id:'7',username:'visitor',text:'Qual o preço?',timestamp:new Date(now-4*86400000).toISOString()},
    {id:'8',username:'visitor',text:'Qual o preço?',timestamp,hidden:true},
    ...(newComment ? [{id:'9',username:'visitor',text:'Tem link?',timestamp}] : []),
   ]});
  });
  assert.equal((await runInstagramAssist(env,now)).status,'disabled');
  assert.equal(calls.length,0);
  assert.equal((await configure({enabled:true,account:'99',version:1,destination:'bio'})).status,404);
  assert.equal((await configure({enabled:true,account:'10',version:1,destination:'whatsapp'})).status,409);
  assert.equal((await configure({enabled:true,account:'10',version:1,destination:'bio'})).status,200);
  assert.equal((await runInstagramAssist(env,now)).drafted,3);
  assert.equal((await runInstagramAssist(env,now+1000)).status,'waiting');
  assert.equal((await runInstagramAssist(env,now+1800000)).drafted,0);
  const {results} = await d.prepare("SELECT id,payload_json,status FROM ai_proposals WHERE kind='social_reply' ORDER BY id").all();
  assert.deepEqual(results.map(r=>JSON.parse(r.payload_json).topic),['price','delivery','link']);
  assert.ok(results.every(r=>r.status==='awaiting_review' && JSON.parse(r.payload_json).url.includes('/reel/media/')));
  assert.doesNotMatch(results[0].payload_json,/teste@dominio/);
  assert.equal((await post(review,'/admin/review-data',{id:'ig-reply-1',action:'record_reply_sent'})).status,409);
  assert.ok(await reviewAgentUpdate(env,'ig-reply-1',true));
  assert.equal((await post(review,'/admin/review-data',{id:'ig-reply-1',action:'record_reply_sent'})).status,200);
  assert.equal((await d.prepare("SELECT status FROM ai_proposals WHERE id='ig-reply-1'").first()).status,'sent');
  stopDuringRead = true;
  newComment = true;
  assert.equal((await runInstagramAssist(env,now+3600000)).drafted,0);
  assert.equal(await d.prepare("SELECT id FROM ai_proposals WHERE id='ig-reply-9'").first(),null);
  const stopped = await readStoreAutopilot(d);
  assert.equal(stopped.emergency_stop,1);
  assert.equal((await configure({enabled:false})).status,200);
  assert.equal((await runInstagramAssist(env,now+5400000)).status,'disabled');
 } finally { d.close(); }
});

test('assisted publication requires approval, listing media and fresh price and records only the manual confirmation', async () => {
 const { onRequestPost } = await import('../functions/admin/publication-handoff.js');
 const { ensureMedia } = await import('../lib/media.js');
 const { saveManualCreative, updateCreativeStatus } = await import('../lib/ai-team.js');
 const d = db();
 const origin = 'https://preview.example.test';
 const env = {TRAFFIC_DB:d};
 const url = origin+'/admin/publication-handoff';
 const call = (action,id,version,from=origin) => onRequestPost({env,request:new Request(url,{method:'POST',
  headers:{Origin:from,'Content-Type':'application/json'},body:JSON.stringify({action,id,version}),
 })});
 try {
  await ensureTeam(d);
  await ensureMedia(d);
  await ensureMarketing(d);
  const original = await readSite(d);
  const asset = '7'.repeat(64);
  const product = {...original.products[0],image:'/media/'+asset+'.webp'};
  const site = {...original,revision:1,products:[product]};
  await d.prepare('INSERT INTO site_versions(revision,content) VALUES(1,?)').bind(JSON.stringify(site)).run();
  await d.prepare('INSERT INTO media_library VALUES(?,?,?,?,?)').bind(asset,'fixture',20,1,new Uint8Array(20)).run();
  await recordPrice(d,product,{id:crypto.randomUUID(),amount:14990});
  const campaign = {id:'c-'+'5'.repeat(24),name:'Campanha',channel:'facebook',medium:'social',status:'planned',date:today(),caption:'',target:product.id};
  assert.ok(await saveCampaign(d,campaign,0));
  const draft = await saveManualCreative(d,{productId:product.id,imageUrl:product.image,campaignId:campaign.id,
   priceLabel:(149.9).toLocaleString('pt-BR',{style:'currency',currency:'BRL'}),caption:'Publicidade · link de afiliado.'},{site});
  assert.equal((await call('prepare',draft.id,draft.version,'https://outro.example')).status,403);
  assert.equal((await call('prepare',draft.id,draft.version)).status,409);
  assert.ok(await updateCreativeStatus(d,draft.id,'approved',draft.version));
  const base = (await (await call('prepare',draft.id,draft.version)).json()).packet;
  assert.equal(base.destination,'https://business.facebook.com/');
  assert.equal(base.tracked,false);
  assert.equal(base.shareUrl,origin+'/#'+product.id);
  assert.ok(await saveCampaign(d,{...campaign,status:'active'},1));
  const active = (await (await call('prepare',draft.id,draft.version)).json()).packet;
  assert.equal(new URL(active.shareUrl).searchParams.get('mc_campaign'),campaign.id);
  assert.equal((await call('record_published',draft.id,draft.version)).status,200);
  assert.equal((await call('record_published',draft.id,draft.version)).status,200);
  assert.equal((await d.prepare('SELECT version FROM creative_publications WHERE creative_id=?').bind(draft.id).first()).version,draft.version);
  await d.prepare('UPDATE offer_price_history SET checked_at=?').bind(Date.now()-86400001).run();
  assert.equal((await call('prepare',draft.id,draft.version)).status,409);
 } finally { d.close(); }
});

test('product price evaluation uses collector history without paid search',async()=>{
 const d=db();let calls=0;
 const now=Date.now();
 const product={id:'approved-product',name:'Approved product',category:'Eletrônicos',visible:true,link:'https://meli.la/abc123'};
 try{
  await ensureOfferHistory(d);
  for(const [offset,amount,url] of [
   [6,12900,'https://loja-a.example/produto'],
   [5,12500,'https://loja-b.example/produto'],
   [4,12300,'https://loja-a.example/produto'],
   [3,12200,'https://loja-b.example/produto'],
   [0,10900,'https://loja-a.example/produto'],
  ]){
   const id=crypto.randomUUID(),checked=now-offset*86400000;
   await d.prepare('INSERT INTO offer_price_history(product_id,affiliate_link,observation_id,amount,checked_at) VALUES(?,?,?,?,?)').bind(product.id,product.link,id,amount,checked).run();
   await d.prepare('INSERT INTO offer_price_sources(observation_id,source,reference_url,note,updated_at) VALUES(?,?,?,?,?)').bind(id,'manual',url,'collector',checked).run();
  }
  const result=await researchApprovedProduct({GEMINI_API_KEY:'not-used'},d,[product],{now,fetchImpl:async()=>{calls++;throw Error('network API must not be called')}});
  assert.equal(calls,0);
  assert.equal(result.status,'ok');
  assert.equal(result.product,product.name);
  assert.equal(result.verdict,'favoravel');
  assert.equal(result.sources.length,2);
  assert.match(result.summary,/coletor/);
  const stored=await d.prepare('SELECT product_id,score,verdict,sources_json FROM ai_product_research').first();
  assert.equal(stored.product_id,product.id);
  assert.equal(stored.verdict,'favoravel');
  assert.equal(JSON.parse(stored.sources_json).length,2);
 }finally{d.close()}
});
test('approved product without collector history reports insufficient data',async()=>{
 const d=db();let calls=0;
 try{
  const result=await researchApprovedProduct({},d,[{id:'approved',name:'Approved product',link:'https://meli.la/abc123',visible:true}],{
   fetchImpl:async()=>{calls++;throw Error('must not call an API')}
  });
  assert.equal(result.status,'warning');
  assert.equal(result.verdict,'dados_insuficientes');
  assert.equal(calls,0);
  assert.equal((await d.prepare('SELECT COUNT(*) AS total FROM ai_product_research').first()).total,1);
 }finally{d.close()}
});
test('web citations reject unsafe or non-HTTPS URLs',()=>{
 const sources=extractWebCitations({steps:[{content:[{annotations:[
  {type:'url_citation',url:'https://reviews.example/item'},
  {type:'url_citation',url:'http://reviews.example/item'},
  {type:'url_citation',url:'https://127.0.0.1/private'},
  {type:'other',url:'https://ignored.example/'},
 ]}]}]});
 assert.deepEqual(sources.map(source=>source.url),['https://reviews.example/item']);
});

test('scheduled Worker compares matching offers in admin without Gemini or publishing', async t => {
 const { default: worker }=await import('../automation-worker/index.js');
 const { onRequestGet: health }=await import('../functions/admin/offer-health.js');
 const d=db();
 try {
  await ensureTeam(d);
  await d.prepare("UPDATE ai_agents SET enabled=0 WHERE id<>'priceintel'").run();
  const {products}=await readSite(d);
  const product=products.find(p=>p.visible);
  const magalu='https://www.magazineluiza.com.br/exemplo';
  const meli='https://produto.mercadolivre.com.br/exemplo';
  await recordPrice(d,product,{id:crypto.randomUUID(),amount:18000,source:'magalu',referenceUrl:magalu});
  await recordPrice(d,product,{id:crypto.randomUUID(),amount:17000,source:'mercadolivre',referenceUrl:meli});
  t.mock.method(globalThis,'fetch',async url=>{
   const price = new Map([[magalu,149.90],[meli,159.90]]).get(new URL(url).href);
   assert.ok(price, 'only the registered public references, no paid search');
   const data={'@type':'Product',name:product.name,gtin13:'4006381333931',offers:{
    '@type':'Offer',priceCurrency:'BRL',price,availability:'https://schema.org/InStock',
    priceSpecification:{priceCurrency:'BRL',price,paymentMethod:'Pix'},
   }};
   return new Response('<script type="application/ld+json">'+JSON.stringify(data)+'</script>',{headers:{'Content-Type':'text/html'}});
  });
  const waiting=[],env={TRAFFIC_DB:d,AI_TEAM_SCHEDULED:'1'};
  await worker.scheduled({},env,{waitUntil(promise){waiting.push(promise)}});
  await Promise.all(waiting);
  const response=await health({env});
  assert.equal(response.status,200);
  const review=(await response.json()).offers.find(row=>row.id===product.id).cloudReview;
  assert.equal(review.status,'cross_store');
  assert.equal(review.current.amount,14990);
  assert.equal(review.current.referenceUrl,magalu);
  assert.equal(review.current.payment,'Pix');
  assert.ok(review.current.checkedAt>0);
  assert.equal(review.offers.length,2);
  assert.equal((await d.prepare("SELECT COUNT(*) AS count FROM ai_creatives WHERE status='published'").first()).count,0);
  await d.prepare("UPDATE offer_reference_checks SET result='gone' WHERE reference_url=?").bind(magalu).run();
  const after=await health({env});
  assert.equal((await after.json()).offers.find(row=>row.id===product.id).cloudReview.status,'insufficient');
 } finally { d.close(); }
});

test('cloud price review rejects stale, incompatible, and ambiguous cross-store evidence', async()=>{
 const {evaluateCloudPrices,comparisonIdentity}=await import('../lib/cloud-price-review.js');
 const now=Date.now(), t=now-1000, DAY=86400000;
 const a={checked_at:t,last_checked:t,last_result:'available',provider:'magalu',
  amount:10000,gtin:'04006381333931',payment:'Pix',reference_url:'https://magazineluiza.com.br/a'};
 const b={...a,provider:'mercadolivre',amount:9000,reference_url:'https://mercadolivre.com.br/a'};
 assert.equal(evaluateCloudPrices([a,b],now).status,'cross_store');
 for(const ineligible of [
  {...b,payment:'Boleto'}, {...b,payment:''}, {...b,gtin:''}, {...b,gtin:'00000000000017'},
  {...b,checked_at:now-DAY-1,last_checked:now-DAY-1}, {...b,last_result:'unavailable'},
  {...b,checked_at:now+1,last_checked:now+1}, {...b,provider:'magalu'},
 ]) assert.equal(evaluateCloudPrices([a,ineligible],now).status,'insufficient');
 const history=evaluateCloudPrices([a,{...a,checked_at:t-DAY,amount:12000}],now);
 assert.equal(history.status,'history_only');
 assert.equal(history.deltaCents,-2000);
 assert.equal(comparisonIdentity({gtin13:'4006381333932'},{price:100,acceptedPaymentMethod:'Pix'}).gtin,'');
 assert.equal(comparisonIdentity({gtin13:'4006381333931'},{price:100,acceptedPaymentMethod:'Pix'}).payment,'');
 assert.equal(comparisonIdentity({gtin13:'4006381333931'},{price:100,priceSpecification:{
  paymentMethod:'Pix',price:100,priceCurrency:'BRL',eligibleQuantity:{minValue:2}
 }}).payment,'');
});

test('Preview sync script rejects any other API host before asking for a key', async()=>{
 const {spawnSync}=await import('node:child_process');
 for(const target of ['https://meccartplace.pages.dev','https://feature-control-theme.meccartplace.pages.dev.example.net','', 'https://feature-control-theme.meccartplace.pages.dev@meccartplace.pages.dev']){
  const run=spawnSync(process.execPath,['sync-precos.mjs','--url='+target],{encoding:'utf8',timeout:2000});
  assert.equal(run.status,2);
  assert.match(run.stderr,/aceita somente/);
 }
});

test('Preview panels are absent from production and reconciliation CSV is portable', async()=>{
 const preview='https://feature-control-theme.meccartplace.pages.dev', prod='https://meccartplace.pages.dev';
 const panels=[['marketing','conciliacao'],['ofertas','fontes-alternativas'],['sala','fila-de-decisoes']];
 for(const [page,id] of panels){
  const {onRequestGet}=await import('../functions/admin/'+page+'.js');
  assert.match(await onRequestGet({request:new Request(preview+'/admin/'+page)}).text(),new RegExp('id="'+id+'"'));
  assert.doesNotMatch(await onRequestGet({request:new Request(prod+'/admin/'+page)}).text(),new RegExp('id="'+id+'"'));
 }
 const {readManualRows}=await import('../assets/affiliate-reconciliation-ui.js');
 const text='parceiro;etiqueta;referencia;situacao;centavos;data\nmercadolivre;asad-a;linha-01;aprovada;1200;2026-12-14';
 assert.deepEqual(readManualRows(text),[{partner:'mercadolivre',label:'asad-a',reference:'linha-01',status:'approved',amountCents:1200,reportedOn:'2026-12-14'}]);
 assert.throws(()=>readManualRows(text.replace('1200','12,00')));
 assert.throws(()=>readManualRows(text.replace('mercadolivre','offsite')));
});

test('affiliate reconciliation links actual reports and drives human-only Council queue', async()=>{
 const {PREVIEW,onRequestGet:get,onRequestPost:post,ensureAffiliateReconciliation}=await import('../functions/admin/affiliate-reconciliation.js');
 const {onRequestGet:council}=await import('../functions/admin/council-action-data.js');
 const {ensureCloudPriceReview}=await import('../lib/cloud-price-review.js');
 const {ensureReferenceAudit}=await import('../lib/offer-reference-audit.js');
 const d=db(),env={TRAFFIC_DB:d,ADMIN_PASSWORD:'x'.repeat(40)},path='/admin/affiliate-reconciliation';
 const id1='c-'+'b'.repeat(24),id2='c-'+'c'.repeat(24),day=new Date().toISOString().slice(0,10);
 const req=(body,origin=PREVIEW,host=PREVIEW)=>new Request(host+path,{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify(body)});
 const send=body=>post({env,request:req(body)});
 const read=async()=>await (await get({env,request:new Request(PREVIEW+path)})).json();
 try{
  const site=await readSite(d),product=site.products.find(x=>x.visible);
  const councilStates=async()=>{const response=await council({env,request:new Request(PREVIEW+'/admin/council-action-data')});assert.equal(response.status,200);return (await response.json()).items.find(x=>x.productId===product.id).actions.map(x=>x.status);};
  assert.deepEqual(await councilStates(),['review','hold','hold']);
  assert.equal((await council({env,request:new Request('https://meccartplace.pages.dev/admin/council-action-data')})).status,404);
  await ensureAffiliateReconciliation(d);
  await ensureFinance(d);
  const ledgerBefore=(await d.prepare("SELECT COUNT(*) AS n FROM finance_entries").first()).n;
  for(const id of [id1,id2])await d.prepare(`INSERT INTO marketing_campaigns(id,name,channel,medium,status,date,caption,target,created,updated)
   VALUES(?,'Asad Reel','instagram','social','active',?,'',?,1,1)`).bind(id,day,product.id).run();
  assert.equal((await adminAuth({request:new Request(PREVIEW+path,{headers:{Accept:'application/json'}}),env,next:()=>get({env,request:new Request(PREVIEW+path)})})).status,401);
  const map={action:'link',partner:'mercadolivre',label:'asad-a',campaignId:id1};
  assert.equal((await post({env,request:req(map,PREVIEW,'https://meccartplace.pages.dev')})).status,404);
  assert.equal((await post({env,request:req(map,'https://outside.example')})).status,403);
  assert.equal((await send(map)).status,200);
  assert.equal((await send({...map,campaignId:id2})).status,409);
  assert.equal((await send({...map,label:'asad-b',campaignId:id2})).status,200);
  const row={partner:map.partner,label:map.label,reference:'stable-01',status:'pending',amountCents:1200,reportedOn:day};
  const imp=(...rows)=>send({action:'import',rows});
  assert.equal((await imp(row,{...row,reference:'unknown',label:'not-mapped'})).status,409);
  assert.equal((await d.prepare('SELECT COUNT(*) AS n FROM affiliate_commissions').first()).n,0);
  assert.deepEqual(await (await imp(row)).json(),{applied:1,ignored:0});
  assert.deepEqual(await (await imp(row)).json(),{applied:0,ignored:1});
  const approve={...row,status:'approved'};
  assert.deepEqual(await (await imp(approve)).json(),{applied:1,ignored:0});
  assert.deepEqual(await (await imp(row)).json(),{applied:0,ignored:1});
  assert.deepEqual(await councilStates(),['review','hold','hold']);
  const second={...approve,label:'asad-b',reference:'stable-02'};
  await imp(second);
  assert.equal((await read()).totals.approvedCents,2400);
  const {affiliateEvidence,evidenceBrief}=await import('../lib/affiliate-evidence.js');
  const rollup=await affiliateEvidence(d);
  assert.equal(rollup.length,2);
  assert.equal(rollup.reduce((n,x)=>n+x.approvedCents,0),2400);
  assert.match(evidenceBrief(rollup),/2 aprovada/);
  assert.deepEqual(await councilStates(),['review','hold','review']);
  await imp({...second,status:'reversed'});
  assert.deepEqual(await councilStates(),['review','hold','hold']);
  assert.equal((await read()).totals.reversedCents,1200);
  assert.match((await d.prepare('SELECT reference_hash FROM affiliate_commissions').first()).reference_hash,/^[a-f0-9]{64}$/);
  assert.equal((await d.prepare('SELECT COUNT(*) AS n FROM finance_entries').first()).n,ledgerBefore);
  await Promise.all([ensureCloudPriceReview(d),ensureReferenceAudit(d)]);
  const asOf=Date.now()-1000;
  const observe=async(link,at)=>{
   await d.prepare('INSERT INTO offer_cloud_comparisons VALUES(?,?,?,?,?,?,?,?,?)').bind(product.id,product.link,product.name,link,'mercadolivre',at,15990,'04006381333931','Pix').run();
   await d.prepare('INSERT OR REPLACE INTO offer_reference_checks(product_id,reference_url,observation_id,checked_at,result,amount,streak) VALUES(?,?,?,?,?,?,?)')
    .bind(product.id,link,'test',at,'available',15990,1).run();
  };
  await observe('https://www.mercadolivre.com.br/alternate',asOf);
  await observe(product.link,asOf-86400000);
  assert.deepEqual(await councilStates(),['review','hold','hold']);
  await observe(product.link,asOf);
  assert.deepEqual(await councilStates(),['review','review','hold']);
  await d.prepare("UPDATE offer_reference_checks SET result='unavailable' WHERE reference_url=?").bind(product.link).run();
  assert.deepEqual(await councilStates(),['review','hold','hold']);
 }finally{d.close();}
});

test('Preview fallback waits for checkpoint, keeps original links, and invalidates disabled evidence',async t=>{
 const {onRequestPost, onRequestGet}=await import('../functions/admin/offer-fallback-data.js');
 const {FALLBACK_AFTER,PREVIEW_ORIGIN}=await import('../lib/offer-fallback.js');
 const {auditOfferReferences}=await import('../lib/offer-reference-audit.js');
 const d=db(),env={TRAFFIC_DB:d};
 try{
  const site=await readSite(d), product=site.products.find(p=>p.visible);
  const url='https://www.magazineluiza.com.br/asad-100ml/p/ac3d8d250a/pf/ppfm/';
  const post=body=>onRequestPost({env,request:new Request(PREVIEW_ORIGIN+'/admin/offer-fallback-data',{method:'POST',headers:{Origin:PREVIEW_ORIGIN,'Content-Type':'application/json'},body:JSON.stringify(body)})});
  const data={productId:product.id,url,authorized:true};
  assert.equal((await post({...data,authorized:false})).status,400);
  assert.equal((await post({...data,url:'https://meli.la/example'})).status,400);
  assert.equal((await onRequestGet({env,request:new Request('https://meccartplace.pages.dev/admin/offer-fallback-data')})).status,404);
  assert.equal((await post(data)).status,200);
  const fetch=t.mock.method(globalThis,'fetch',async target=>{
   assert.equal(String(target),url);
   const item={'@type':'Product',name:product.name,offers:{'@type':'Offer',priceCurrency:'BRL',price:'149.90',availability:'https://schema.org/InStock'}};
   return new Response('<script type="application/ld+json">'+JSON.stringify(item)+'</script>',{headers:{'Content-Type':'text/html'}});
  });
  assert.equal((await auditOfferReferences(d,site,FALLBACK_AFTER-1,{fallback:true})).checked,0);
  assert.equal((await auditOfferReferences(d,site,FALLBACK_AFTER)).checked,0);
  assert.equal(fetch.mock.callCount(),0);
  assert.equal((await auditOfferReferences(d,site,FALLBACK_AFTER,{fallback:true})).collected,1);
  assert.equal((await auditOfferReferences(d,site,FALLBACK_AFTER+300000,{fallback:true})).checked,0);
  assert.equal((await d.prepare('SELECT COUNT(*) AS n FROM offer_price_history').first()).n,0);
  assert.equal((await d.prepare('SELECT amount FROM offer_cloud_comparisons').first()).amount,14990);
  assert.equal((await readSite(d)).products.find(p=>p.id===product.id).link,product.link);
  assert.equal((await post({productId:product.id,url,action:'disable'})).status,200);
  assert.equal((await d.prepare('SELECT result FROM offer_reference_checks WHERE reference_url=?').bind(url).first()).result,'unsupported');
  assert.equal((await auditOfferReferences(d,site,FALLBACK_AFTER+86400000,{fallback:true})).checked,0);
 }finally{d.close();}
});

test('Preview action desk opens the Asad evidence and keeps visual/action widgets off bare production',async()=>{
 const {buildDesk}=await import('../assets/admin-workdesk.js');
 const {onRequestGet:panel}=await import('../functions/admin/index.js');
 const {onRequestGet:offers}=await import('../functions/admin/ofertas.js');
 const {onRequestGet:data}=await import('../functions/admin/workdesk-data.js');
 const preview='https://feature-control-theme.meccartplace.pages.dev',prod='https://meccartplace.pages.dev';
 const d=db(),env={TRAFFIC_DB:d};
 try{
  const view=buildDesk({reviews:{items:[{title:'Revisar Story'}]}},{items:[
   {productId:'lattafa-yara',productName:'Yara',actions:[{kind:'price_claim',status:'hold',reason:'Vencida.'}]},
   {productId:'lattafa-asad',productName:'Asad',actions:[{kind:'price_claim',status:'hold',reason:'Inconclusiva.'}]}]},{entries:[]});
  assert.equal(view.review[0].title,'Revisar Story');
  assert.equal(view.blocked[0].path,'/admin/ofertas?produto=lattafa-asad&origem=acoes#comparativo');
  const markup=await panel({request:new Request(preview+'/admin')}).text();
  assert.ok(markup.indexOf('id="acoes"')<markup.indexOf('id="comando"'));
  assert.match(markup,/O que está bloqueado/);
  assert.doesNotMatch(await panel({request:new Request(prod+'/admin')}).text(),/id="acoes"/);
  assert.match(await offers({request:new Request(preview+'/admin/ofertas')}).text(),/Voltar à fila de ações/);
  assert.equal((await data({env,request:new Request(prod+'/admin/workdesk-data')})).status,404);
  const utc=Date.now()-4000;
  await ensureAudit(d);
  await ensureTeam(d);
  await d.prepare('INSERT INTO publication_audit(revision,published_at) VALUES(?,?)').bind(24,utc).run();
  await d.prepare("INSERT INTO ai_logs(id,agent_id,created_at,status,title,detail) VALUES('recent','priceintel',?,'ok','4/4 ofertas com preço conferido','Referências: 0 verificadas, 0 inconclusivas, 0 pausas, 0 preços coletados.')").bind(utc+1).run();
  const response=await data({env,request:new Request(preview+'/admin/workdesk-data')});
  const {entries}=await response.json();
  assert.deepEqual(entries,[{kind:'revision',title:'Revisão 24 da vitrine',time:utc}]);
 }finally{d.close();}
});

test('Preview groups exact review occurrences at entry and fences stale or repeated decisions',async()=>{
 const {REVIEW_PREVIEW,ensureReviewDedupe,claimReview,releaseReview}=await import('../lib/review-dedupe.js');
 const {onRequestGet:get,onRequestPost:post,onRequestDelete:del}=await import('../functions/admin/review-data.js');
 const {onRequestGet:operator}=await import('../functions/admin/operator-data.js');
 const d=db(),env={TRAFFIC_DB:d},path='/admin/review-data',t=Date.now()-10000;
 const votes=JSON.stringify({ceo:{approve:false,reason:'Pedir conferência.'}});
 const insert=(id,time,payload,kind='campaign_draft',name='Asad Story',agent='copywriter',v='{}')=>
  d.prepare("INSERT INTO ai_proposals(id,created_at,kind,title,payload_json,author_id,votes_json,status) VALUES(?,?,?,?,?,?,?,'awaiting_review')")
   .bind(id,t+time,kind,name,typeof payload==='string'?payload:JSON.stringify(payload),agent,v).run();
 const read=async id=>{
  const response=await get({env,request:new Request(REVIEW_PREVIEW+path+(id?'?id='+encodeURIComponent(id):''))});
  assert.equal(response.status,200,await response.clone().text());
  const data=await response.json();
  return [...data.items,...data.held];
 };
 const req=(method,data)=>new Request(REVIEW_PREVIEW+path,{method,headers:{Origin:REVIEW_PREVIEW,'Content-Type':'application/json'},body:JSON.stringify(data)});
 const review=(id,reviewFingerprint)=>post({env,request:req('POST',{id,approve:false,reviewFingerprint})});
 const payload={productId:'lattafa-asad',link:'https://meli.la/direct',amount:15990,caption:'Texto A',day:'2026-12-14'};
 try{
  await ensureTeam(d);
  await insert('a-primary',1,payload);
  await insert('b-legacy-copy',2,{day:payload.day,caption:payload.caption,amount:payload.amount,link:payload.link,productId:payload.productId},'campaign_draft','Asad Story','analyst',votes);
  let items=await read('b-legacy-copy');
  assert.equal(items.length,1);
  assert.equal(items[0].id,'a-primary');
  assert.equal(items[0].selected_match,1);
  assert.equal(items[0].duplicateCount,1);
  assert.equal(items[0].occurrences[0].votes.ceo.reason,'Pedir conferência.');
  await insert('c-new-copy',3,payload);
  assert.equal((await d.prepare('SELECT COUNT(*) AS n FROM review_exact_index').first()).n,3);
  items=await read();
  assert.equal(items[0].duplicateCount,2);
  const status=await operator({env,request:new Request(REVIEW_PREVIEW+'/admin/operator-data')});
  assert.equal((await status.json()).reviews.total,1);
  assert.equal((await del({env,request:req('DELETE',{id:'b-legacy-copy'})})).status,409);
  const token=items[0].reviewFingerprint;
  assert.equal((await review('b-legacy-copy',token)).status,409);
  assert.equal((await review('a-primary','stale')).status,409);
  const key=(await d.prepare('SELECT exact_key FROM review_exact_index WHERE proposal_id=?').bind('a-primary').first()).exact_key;
  const lock=await claimReview(d,'a-primary',key);
  assert.ok(lock);
  assert.equal((await review('a-primary',token)).status,409);
  await releaseReview(d,key,lock,false);
  assert.equal((await review('a-primary',token)).status,200);
  assert.equal((await read()).length,0);
  assert.equal((await d.prepare('SELECT COUNT(*) AS n FROM ai_proposals').first()).n,3);
  assert.equal((await d.prepare('SELECT votes_json FROM ai_proposals WHERE id=?').bind('b-legacy-copy').first()).votes_json,votes);
  await insert('d-repeat-after',4,payload);
  assert.equal((await read()).length,0);
  await insert('e-price-change',5,{...payload,amount:14990});
  items=await read();
  assert.equal(items.length,1);
  assert.equal(items[0].id,'e-price-change');
  assert.ok(items[0].versionChanges.includes('Preço'));
  assert.notEqual(items[0].reviewFingerprint,token);
  await d.prepare('UPDATE ai_proposals SET payload_json=? WHERE id=?').bind(JSON.stringify({...payload,amount:14500,caption:'Texto B'}),'e-price-change').run();
  assert.equal((await review('e-price-change',items[0].reviewFingerprint)).status,409);
  items=await read();
  assert.ok(items[0].versionChanges.includes('Legenda'));
 }finally{d.close();}
});

test('review exact key preserves different reply destinations, source, image and array order',async()=>{
 const {ensureReviewDedupe}=await import('../lib/review-dedupe.js');
 const d=db();
 try{
  await ensureTeam(d);await ensureReviewDedupe(d);
  const base={productId:'lattafa-asad',imageUrls:['photo-a','photo-b'],sourceLink:'https://meli.la/source',target:'product'};
  const entries=[
   ['one','update_image',base],['two','update_image',{...base,imageUrls:['photo-b','photo-a']}],
   ['three','update_image',{...base,sourceLink:'https://meli.la/other'}],
   ['four','update_image',{...base,target:'banner'}],
   ['ig-reply-101','social_reply',{reply:'Obrigado!',url:'https://instagram.com/p/post'}],
   ['ig-reply-102','social_reply',{reply:'Obrigado!',url:'https://instagram.com/p/post'}],
  ];
  for(const [id,kind,payload] of entries) await d.prepare("INSERT INTO ai_proposals(id,created_at,author_id,kind,title,payload_json,status) VALUES(?,1,'copywriter',?,'Mesmo título',?,'awaiting_review')")
   .bind(id,kind,JSON.stringify(payload)).run();
  assert.equal((await d.prepare('SELECT COUNT(DISTINCT exact_key) AS n FROM review_exact_index').first()).n,6);
 }finally{d.close();}
});

test('Preview review board separates pending and history, exposes version diffs, and audits explicit archiving',async()=>{
 const {REVIEW_PREVIEW}=await import('../lib/review-dedupe.js');
 const {onRequestGet:get,onRequestPost:post}=await import('../functions/admin/review-data.js');
 const {onRequestGet:page}=await import('../functions/admin/revisoes.js');
 const d=db(),env={TRAFFIC_DB:d},path='/admin/review-data',now=Date.now()-12000;
 const vote=JSON.stringify({ceo:{approve:true,reason:'Mantenha o texto.'}});
 const payload={productId:'lattafa-asad',link:'https://meli.la/original',amount:15990,caption:'Leg A',day:'2026-12-14'};
 const put=(id,delta,p,status='awaiting_review')=>d.prepare("INSERT INTO ai_proposals(id,kind,title,author_id,created_at,status,payload_json,votes_json,detail) VALUES(?,'campaign_draft','Asad Story','copywriter',?,?,?,?,?)")
  .bind(id,now+delta,status,JSON.stringify(p),vote,'Contexto original preservado.').run();
 const view=async name=>{
  const response=await get({env,request:new Request(REVIEW_PREVIEW+path+'?view='+name)});
  assert.equal(response.status,200,await response.clone().text());
  const data=await response.json();
  if(name==='pending')assert.equal(data.items.length,0);
  return [...data.items,...(data.held||[])];
 };
 const send=(body,origin=REVIEW_PREVIEW)=>post({env,request:new Request(origin+path,{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify(body)})});
 try{
  await ensureTeam(d);
  await put('done-before',1,payload,'applied');
  await put('old-before',2,{...payload,amount:14990});
  await put('latest-after',3,{...payload,amount:13990,caption:'Leg B',link:'https://meli.la/alternate'});
  await put('no-prior-review',4,{...payload,productId:'lattafa-yara'});
  await put('unreviewed-yara',5,{...payload,productId:'lattafa-yara',amount:9500});
  const pending=await view('pending'),history=await view('history'),changed=await view('changes');
  assert.equal(pending.length,4);
  assert.deepEqual(history.map(x=>x.id),['done-before']);
  assert.deepEqual(changed.map(x=>x.id),['latest-after','old-before']);
  const old=pending.find(x=>x.id==='old-before'),latest=pending.find(x=>x.id==='latest-after');
  assert.equal(old.versionGroup,latest.versionGroup);
  assert.equal(old.replacement.id,'latest-after');
  assert.equal(latest.replacement,null);
  assert.deepEqual(latest.previousVersion.differences.find(x=>x.label==='Preço'),{label:'Preço',before:'R$ 149,90',after:'R$ 139,90'});
  assert.ok(latest.previousVersion.differences.some(x=>x.label==='Link da oferta'));
  assert.equal(changed[0].previousVersion.id,'done-before');
  const action={action:'archive_version',id:old.id,replacementId:latest.id,reason:'Nova oferta com preço e link atualizados.',reviewFingerprint:old.reviewFingerprint,replacementFingerprint:latest.reviewFingerprint};
  assert.equal((await send({...action,reason:'  '})).status,400);
  assert.equal((await send(action,'https://meccartplace.pages.dev')).status,404);
  assert.equal((await send({...action,replacementFingerprint:'a'.repeat(64)})).status,409);
  assert.equal((await send({...action,replacementId:'unreviewed-yara',replacementFingerprint:pending.find(x=>x.id==='unreviewed-yara').reviewFingerprint})).status,409);
  assert.equal((await send({...action,id:latest.id,replacementId:old.id,reviewFingerprint:latest.reviewFingerprint,replacementFingerprint:old.reviewFingerprint})).status,409);
  assert.equal((await send(action)).status,200);
  assert.equal((await send(action)).status,409);
  assert.equal((await view('pending')).some(x=>x.id===old.id),false);
  const archived=(await view('history')).find(x=>x.id===old.id);
  assert.equal(archived.status,'archived');
  assert.equal(archived.actionable,false);
  assert.equal(archived.archive_reason,action.reason);
  assert.equal(archived.replacement_id,latest.id);
  const written=await d.prepare('SELECT status,votes_json,detail FROM ai_proposals WHERE id=?').bind(old.id).first();
  assert.deepEqual({...written},{status:'archived',votes_json:vote,detail:'Contexto original preservado.'});
  const substitute=await d.prepare('SELECT status FROM ai_proposals WHERE id=?').bind(latest.id).first();
  assert.equal(substitute.status,'awaiting_review');
  assert.match(await page({request:new Request(REVIEW_PREVIEW+'/admin/revisoes')}).text(),/data-review-view="changes"/);
  assert.doesNotMatch(await page({request:new Request('https://meccartplace.pages.dev/admin/revisoes')}).text(),/data-review-view/);
 }finally{d.close();}
});

test('organic Asad draft has no price claim; a live check and review create one inactive campaign',async t=>{
 const { stageOrganicEditorial }=await import('../lib/ai-team.js');
 const {ORGANIC_PREVIEW,affiliateNotice}=await import('../lib/organic-editorial.js');
 const {onRequestGet:marketingPage}=await import('../functions/admin/marketing.js');
 const {onRequestGet:state,onRequestPost:editorial}=await import('../functions/admin/editorial-data.js');
 const {onRequestGet:reviews,onRequestPost:decide}=await import('../functions/admin/review-data.js');
 const d=db(),env={TRAFFIC_DB:d,ORGANIC_EDITORIAL_PREVIEW:'1'};
 const {ensureBrandSelection}=await import('../lib/brand-selection.js');
 await ensureBrandSelection(d);
 await d.prepare("UPDATE catalog_brand_selection SET status='approved' WHERE id='lattafa'").run();
 await d.prepare("UPDATE catalog_product_selection SET status='approved',brand_version=1 WHERE id='lattafa-asad'").run();
 const req=(path,body,base=ORGANIC_PREVIEW,origin=base)=>new Request(base+path,body?{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify(body)}:{});
 const payload=async()=> (await (await state({env,request:req('/admin/editorial-data')})).json()).products?.find(x=>x.id==='lattafa-asad');
 try{
  const {state:market}=await liveFixture(t,env,'lattafa-asad');
  assert.match(await marketingPage({request:req('/admin/marketing')}).text(),/id="editorial"/);
  assert.doesNotMatch(await marketingPage({request:req('/admin/marketing',null,'https://meccartplace.pages.dev')}).text(),/id="editorial"/);
  assert.equal((await state({env,request:req('/admin/editorial-data',null,'https://meccartplace.pages.dev')})).status,404);
  assert.equal((await editorial({env,request:req('/admin/editorial-data',{action:'queue',productId:'lattafa-asad'},ORGANIC_PREVIEW,'https://example.com')})).status,403);
  assert.equal((await payload()).status,'ready');
  const before=await readSite(d), product=before.products.find(x=>x.id==='lattafa-asad');
  const seed=await stageOrganicEditorial(env);assert.equal(seed.created,true);
  assert.equal(await stageOrganicEditorial(env),null);
  assert.equal((await payload()).status,'awaiting_review');
  const queue=await (await reviews({env,request:req('/admin/review-data?view=pending&id='+seed.id)})).json();
  assert.equal(queue.items.length,0);assert.equal(market.calls.length,0);
  const p=queue.held.find(x=>x.id===seed.id);assert.ok(p?.reviewFingerprint);
  const liveEvidenceHandle=await allowFixtureReview(decide,env,req,'/admin/review-data',p);
  assert.equal(p.payload.link,product.link);assert.equal(p.payload.commissionStatus,'unconfirmed');
  assert.ok(p.payload.caption.startsWith(affiliateNotice));
  assert.doesNotMatch(p.payload.caption,/R\$|desconto|estoque|melhor oferta/);
  assert.equal(p.preview.impact,'marketing');
  const staged=await d.prepare("SELECT status FROM ai_proposals WHERE id=?").bind(seed.id).first();assert.equal(staged.status,'awaiting_review');
  const approval={id:seed.id,approve:true,reviewFingerprint:p.reviewFingerprint,revision:before.revision,liveEvidenceHandle};
  assert.equal((await decide({env,request:req('/admin/review-data',approval,'https://meccartplace.pages.dev')})).status,409);
  assert.equal((await decide({env,request:req('/admin/review-data',{...approval,reviewFingerprint:'stale'})})).status,409);
  assert.equal((await decide({env,request:req('/admin/review-data',approval)})).status,200);
  assert.equal((await decide({env,request:req('/admin/review-data',approval)})).status,409);
  const campaign=await d.prepare('SELECT * FROM marketing_campaigns').first();
  assert.equal(campaign.target,product.id);assert.equal(campaign.status,'planned');assert.equal(campaign.caption,p.payload.caption);
  assert.equal((await payload()).status,'applied');
  await recordCampaign(d,campaign.id,product.id);
  assert.equal((await d.prepare('SELECT COUNT(*) AS n FROM marketing_metrics').first()).n,0);
  assert.equal((await d.prepare("SELECT COUNT(*) AS n FROM ai_creatives WHERE status='published'").first()).n,0);
  assert.deepEqual(await readSite(d),before);
 }finally{d.close();}
});

test('organic evidence needs an exact eligible product, attestation, and no commercial claims',async()=>{
 const {ORGANIC_PREVIEW,pilotEditorial}=await import('../lib/organic-editorial.js');
 const {onRequestPost:post}=await import('../functions/admin/editorial-data.js');
 const {stageOrganicEditorial}=await import('../lib/ai-team.js');
 const {onRequestGet:review,onRequestPost:decide}=await import('../functions/admin/review-data.js');
 const d=db(),env={TRAFFIC_DB:d,ORGANIC_EDITORIAL_PREVIEW:'1'};
 const {ensureBrandSelection}=await import('../lib/brand-selection.js');
 await ensureBrandSelection(d);
 await d.prepare("UPDATE catalog_brand_selection SET status='approved' WHERE id='lattafa'").run();
 await d.prepare("UPDATE catalog_product_selection SET status='approved',brand_version=1 WHERE id='lattafa-asad'").run();
 const data={...pilotEditorial,action:'register',sourceType:'manufacturer',attested:true};
 const request=(path,body)=>new Request(ORGANIC_PREVIEW+path,body?{method:'POST',headers:{Origin:ORGANIC_PREVIEW,'Content-Type':'application/json'},body:JSON.stringify(body)}:{});
 const send=body=>post({env,request:request('/admin/editorial-data',body)});
 try{
  for(const invalid of [{attested:false},{facts:'Coloque desconto de 20%'},{facts:'Este está em estoque hoje'},{sources:[{title:'Fabricante',url:'javascript:alert(1)'}]},{productId:'not-listed'}]){
   assert.equal((await send({...data,...invalid})).status,400);
  }
  const old=await stageOrganicEditorial(env);
  const out=await send({...data,facts:'Além de café e pimenta-preta, a marca inclui tabaco na abertura.'});
  assert.equal(out.status,200);
  const next=await out.json();assert.notEqual(next.id,old.id);
  const q=await (await review({env,request:request('/admin/review-data?view=pending&id='+old.id)})).json();
  const proposal=q.held.find(x=>x.id===old.id);assert.ok(proposal?.reviewFingerprint);
  const refused=await decide({env,request:request('/admin/review-data',{id:old.id,approve:true,reviewFingerprint:proposal.reviewFingerprint})});
  assert.equal(refused.status,409);
 }finally{d.close();}
});

test('Open Beauty Facts goes only to declared read endpoint; never uses missing evidence',async()=>{
 const {publicBeautyCandidate}=await import('../lib/organic-editorial.js');
 const code='6291108735411';let calls=0;
 const mocked=async(url,opts)=>{
  calls++;
  assert.equal(new URL(url).origin,'https://world.openbeautyfacts.org');
  assert.equal(new URL(url).pathname,'/api/v2/product/'+code+'.json');
  assert.equal(opts.redirect,'error');
  return Response.json({status:1,product:{code,product_name:'Asad',brands:'Lattafa',quantity:'100 ml'}});
 };
 assert.equal((await publicBeautyCandidate(code,{fetchImpl:mocked})).status,'candidate');
 assert.equal((await publicBeautyCandidate('6291108735412',{fetchImpl:mocked})).status,'invalid');
 assert.equal(calls,1);
 assert.equal((await publicBeautyCandidate(code,{fetchImpl:async()=>new Response(null,{status:404})})).status,'missing');
 assert.equal((await publicBeautyCandidate(code,{fetchImpl:async()=>new Response(null,{status:429})})).status,'unavailable');
});

test('Preview bulk closes only the reviewed draft selection; stale or active entries change nothing',async()=>{
 const {onRequestPost:post}=await import('../functions/admin/marketing-data.js');
 const {onRequestGet:page}=await import('../functions/admin/marketing.js');
 const PREVIEW='https://feature-control-theme.meccartplace.pages.dev',PROD='https://meccartplace.pages.dev';
 const d=db(),env={TRAFFIC_DB:d};
 const first='c-'+'a'.repeat(24),second='c-'+'b'.repeat(24),active='c-'+'c'.repeat(24);
 const req=(rows,origin=PREVIEW)=>{
  const body=JSON.stringify({action:'finish_drafts',rows});
  return new Request(origin+'/admin/marketing-data',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json','Content-Length':String(Buffer.byteLength(body))},body});
 };
 const store=id=>d.prepare('SELECT id,name,caption,date,channel,medium,target,status,version FROM marketing_campaigns WHERE id=?').bind(id).first();
 try{
  await ensureMarketing(d);
  for(const id of [first,second,active]){
   assert.equal(await saveCampaign(d,{id,name:'Preservada',caption:'Texto original',date:'2026-12-14',channel:'instagram',medium:'social',target:'lattafa-asad',status:id===active?'active':'planned'},0),true);
  }
  const before=await store(first), other=await store(second);
  assert.match(await page({request:new Request(PREVIEW+'/admin/marketing')}).text(),/draft-batch-dialog/);
  assert.doesNotMatch(await page({request:new Request(PROD+'/admin/marketing')}).text(),/draft-batch-dialog/);
  assert.equal((await post({request:req([{id:first,version:1}],PROD),env})).status,404);
  assert.equal((await post({request:req([{id:first,version:1},{id:second,version:4}]),env})).status,409);
  assert.equal((await post({request:req([{id:first,version:1},{id:active,version:1}]),env})).status,409);
  assert.equal((await post({request:req([{id:first,version:1},{id:first,version:1}]),env})).status,400);
  assert.deepEqual(await store(first),before);assert.deepEqual(await store(second),other);
  assert.equal((await post({request:req([{id:first,version:1},{id:second,version:1}]),env})).status,200);
  assert.deepEqual({...await store(first)},{...before,status:'finished',version:2});
  assert.deepEqual({...await store(second)},{...other,status:'finished',version:2});
  assert.equal((await store(active)).status,'active');
 }finally{d.close();}
});

test('Maya’s Redmi pilot offers two verified angles, queues one revision and learns from the human decision',async t=>{
 const {ORGANIC_PREVIEW}=await import('../lib/organic-editorial.js');
 const {mayaPreference}=await import('../lib/maya-learning.js');
 const {onRequestGet:get,onRequestPost:post}=await import('../functions/admin/maya-organic.js');
 const {onRequestGet:review,onRequestPost:decide}=await import('../functions/admin/review-data.js');
 const {onRequestGet:studio}=await import('../functions/admin/criativos.js');
 const d=db(),env={TRAFFIC_DB:d},productId='redmi-buds-6-play',path='/admin/maya-organic';
 const req=(route,body,base=ORGANIC_PREVIEW,origin=base)=>new Request(base+route,body?{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify(body)}:{});
 const view=async()=>{
  const response=await get({env,request:req(path+'?produto='+productId)});
  assert.equal(response.status,200,await response.clone().text());
  return response.json();
 };
 const queue=async angle=>post({env,request:req(path,{action:'queue',productId,angle})});
 const decision=async(id,approve,mayaFeedback)=>{
  const result=await review({env,request:req('/admin/review-data?view=pending&id='+id)});
  const entries=await result.json();
  const p=[...entries.items,...entries.held].find(x=>x.id===id);
  assert.ok(p.reviewFingerprint);
  const liveEvidenceHandle=approve?await allowFixtureReview(decide,env,req,'/admin/review-data',p):undefined;
  return decide({env,request:req('/admin/review-data',{id,approve,reviewFingerprint:p.reviewFingerprint,mayaFeedback,revision:p.preview.revision,liveEvidenceHandle})});
 };
 try{
  await liveFixture(t,env,productId);
  const initial=await view();
  assert.equal(initial.product.id,productId);
  assert.ok(initial.brief.sources.every(s=>s.url.startsWith('https://www.mi.com/br/')));
  assert.equal(initial.art.kind,'text');
  assert.equal(initial.drafts.length,2);
  assert.notEqual(initial.drafts[0].caption,initial.drafts[1].caption);
  assert.match(initial.drafts[0].caption,/3,6 g/);
  assert.match(initial.drafts[1].caption,/Xiaomi Earbuds/);
  assert.equal(initial.learning.preferred,'');
  assert.deepEqual(initial.outcomes,[]);
  assert.match(await studio({request:req('/admin/criativos')}).text(),/Ficha criativa da Maya/);
  assert.doesNotMatch(await studio({request:req('/admin/criativos',null,'https://meccartplace.pages.dev')}).text(),/Ficha criativa da Maya/);
  assert.equal((await get({env,request:req(path,null,'https://meccartplace.pages.dev')})).status,404);
  assert.equal((await post({env,request:req(path,{action:'queue',productId,angle:'rotina'},ORGANIC_PREVIEW,'https://other.example')})).status,403);
  const first=await queue('rotina');assert.equal(first.status,200,await first.clone().text());
  const started=await first.json();
  const duplicate=await(await queue('escolha')).json();
  assert.equal(duplicate.created,false);assert.equal(duplicate.id,started.id);
  assert.equal((await decision(started.id,false,'contexto')).status,200);
  const second=await queue('escolha');assert.equal(second.status,200,await second.clone().text());
  const picked=await second.json();assert.notEqual(picked.id,started.id);
  assert.equal((await decision(picked.id,true,'abertura')).status,200);
  const learned=await view();
  assert.deepEqual(learned.learning.angles,{rotina:{approved:0,rejected:1},escolha:{approved:1,rejected:0}});
  assert.equal(learned.learning.preferred,'');
  assert.equal(learned.learning.notes[0].key,'contexto');
  assert.deepEqual(learned.outcomes,[]);
  assert.equal((await d.prepare("SELECT COUNT(*) AS n FROM marketing_campaigns WHERE status='active'").first()).n,0);
  assert.equal((await d.prepare('SELECT COUNT(*) AS n FROM maya_organic_feedback').first()).n,2);
  assert.equal(mayaPreference([{angle:'escolha',outcome:'applied'},{angle:'escolha',outcome:'applied'}]).preferred,'escolha');
  assert.equal(mayaPreference([{angle:'escolha',outcome:'applied'},{angle:'escolha',outcome:'applied'},{angle:'rotina',outcome:'applied'}]).preferred,'');
 }finally{d.close();}
});

test('Maya uses only the specific approved feed photo and loses it when rights or destination change',async()=>{
 const {mayaArt,mayaArtStillValid}=await import('../lib/maya-learning.js');
 const {ensureShopeeReference,sanitizeFeedReference,saveFeedReference,recordFeedMedia,activeFeedRef}=await import('../lib/shopee-reference.js');
 const d=db();
 try{
  await ensureTeam(d);
  await ensureShopeeReference(d);
  const {ensureMedia}=await import('../lib/media.js');await ensureMedia(d);
  const original=(await readSite(d)).products.find(p=>p.id==='redmi-buds-6-play');
  const mediaId='a'.repeat(64),media='/media/'+mediaId+'.webp';
  const product={...original,images:[media]};
  const listing='https://shopee.com.br/product/829660812/23194926424';
  const image='https://cf.shopee.com.br/file/br-example01';
  const ref=sanitizeFeedReference({listing,source:listing,itemId:'23194926424',title:'Redmi Buds 6 Play',seller:'Loja do teste',images:[image]},product);
  await saveFeedReference(d,product,ref);
  assert.deepEqual(await mayaArt(d,product),{kind:'text'});
  await d.prepare("INSERT INTO media_library VALUES (?,?,?, ?,x'0001')").bind(mediaId,'teste',2,1).run();
  assert.ok(await recordFeedMedia(d,product,await activeFeedRef(d,product),{image,rights:'Permissão registrada neste teste isolado.'},mediaId));
  assert.deepEqual(await mayaArt(d,product),{kind:'text'});
  const current=await activeFeedRef(d,product);
  await d.prepare(`INSERT INTO ai_proposals(id,created_at,author_id,kind,title,payload_json,status)
   VALUES ('maya-photo-test',1,'producthunter','add_gallery_images','Foto aprovada',?,'applied')`)
   .bind(JSON.stringify({productId:product.id,feedVersion:current.version,feedListing:listing,imageUrl:media})).run();
  const art=await mayaArt(d,product);
  assert.equal(art.kind,'photo');
  assert.equal(await mayaArtStillValid(d,product,art,{listing}),true);
  assert.equal(await mayaArtStillValid(d,product,art,{listing:'https://shopee.com.br/product/1/2'}),false);
  await d.prepare("UPDATE shopee_photo_reference SET rights='' WHERE product_id=?").bind(product.id).run();
  assert.equal(await mayaArtStillValid(d,product,art,{listing}),false);
  assert.deepEqual(await mayaArt(d,product),{kind:'text'});
 }finally{d.close();}
});

test('Maya separates attributed clicks from partner commissions for an exact recorded publication',async()=>{
 const {mayaOutcomes}=await import('../lib/maya-learning.js');
 const {publicationFingerprint}=await import('../lib/review-publication.js');
 const {reviewCampaignId}=await import('../lib/review-publication-choice.js');
 const {ensureMarketing}=await import('../lib/marketing.js');
 const d=db(),now=Date.now(),recordedAt=now-72*3600000;
 const productId='redmi-buds-6-play';
 const row={id:'og-'+'c'.repeat(32),kind:'organic_editorial',created_at:recordedAt-1000,title:'Ficha Redmi',
  payload_json:JSON.stringify({productId,maya:{angle:'rotina'}}),status:'applied',outcome:'applied',angle:'rotina'};
 try{
  await ensureMarketing(d);
  await d.prepare(`CREATE TABLE publication_review_receipts (proposal_id,fingerprint,campaign_id,recorded_at)`).run();
  await d.prepare(`CREATE TABLE affiliate_campaign_labels (partner,label,campaign_id)`).run();
  await d.prepare(`CREATE TABLE affiliate_commissions (partner,label,reported_on,status,amount_cents)`).run();
  const campaign=await reviewCampaignId(row),day=new Date(now).toISOString().slice(0,10);
  const write=d.prepare('INSERT INTO publication_review_receipts VALUES(?,?,?,?)');
  await write.bind(row.id,await publicationFingerprint(row),campaign,recordedAt).run();
  await d.prepare('INSERT INTO marketing_metrics VALUES(?,?,?,?)').bind(day,campaign,productId,17).run();
  let results=await mayaOutcomes(d,[row],now);
  assert.equal(results[0].clicks,17);
  assert.equal(results[0].commission,null);
  await d.prepare('INSERT INTO affiliate_campaign_labels VALUES(?,?,?)').bind('shopee','redmi05',campaign).run();
  for(const [status,value] of [['approved',500],['pending',200],['reversed',300]])
   await d.prepare('INSERT INTO affiliate_commissions VALUES(?,?,?,?,?)').bind('shopee','redmi05',day,status,value).run();
  results=await mayaOutcomes(d,[row],now);
  assert.deepEqual({...results[0].commission},{reports:3,approved:1,pending:1,reversed:1});
  await write.bind('another-version','not-the-same',campaign,recordedAt+1000).run();
  assert.deepEqual(await mayaOutcomes(d,[row],now),[]);
 }finally{d.close();}
});

test('Preview saves the Redmi editorial decision under a full campaign queue and later creates only a planned draft',async t=>{
 const {ORGANIC_PREVIEW,EDITORIAL_WAITING,flushEditorialWaitlist}=await import('../lib/organic-editorial.js');
 const {ensureCampaignPace}=await import('../lib/campaign-pace.js');
 const {ensureMarketing}=await import('../lib/marketing.js');
 const {onRequestPost:queue}=await import('../functions/admin/maya-organic.js');
 const {onRequestGet:read,onRequestPost:decide}=await import('../functions/admin/review-data.js');
 const d=db(),env={TRAFFIC_DB:d};
 const req=(path,body)=>new Request(ORGANIC_PREVIEW+path,body?{method:'POST',headers:{Origin:ORGANIC_PREVIEW,'Content-Type':'application/json'},body:JSON.stringify(body)}:{});
 try{
  await ensureTeam(d);await ensureMarketing(d);
  await liveFixture(t,env,'redmi-buds-6-play');
  for(const c of ['a','b','c','d']){
   await d.prepare(`INSERT INTO marketing_campaigns(id,name,channel,medium,status,date,caption,target,created,updated)
    VALUES (?,?,'instagram','social','planned','2026-12-14','','lattafa-asad',1,1)`).bind('c-'+c.repeat(24),c).run();
  }
  await ensureCampaignPace(d);
  const saved=await queue({env,request:req('/admin/maya-organic',{action:'queue',productId:'redmi-buds-6-play',angle:'rotina'})});
  const {id}=await saved.json();assert.ok(id);
  const rr=await read({env,request:req('/admin/review-data?id='+id+'&view=pending')});
  const found=(await rr.json()).held.find(p=>p.id===id);
  const liveEvidenceHandle=await allowFixtureReview(decide,env,req,'/admin/review-data',found);
  const answer=await decide({env,request:req('/admin/review-data',{id,approve:true,reviewFingerprint:found.reviewFingerprint,autoVitrine:true,liveEvidenceHandle,revision:found.preview.revision,mayaFeedback:'abertura'})});
  assert.equal(answer.status,200,await answer.clone().text());
  assert.equal((await answer.json()).detail,EDITORIAL_WAITING);
  assert.equal((await d.prepare("SELECT count(*) AS n FROM marketing_campaigns WHERE status='planned'").first()).n,4);
  assert.equal((await d.prepare('SELECT count(*) AS n FROM maya_organic_feedback').first()).n,1);
  assert.equal(await flushEditorialWaitlist(d),false);
  await d.prepare("UPDATE marketing_campaigns SET status='finished' WHERE name IN ('a','b')").run();
  assert.equal(await flushEditorialWaitlist(d,Date.now(),{proposalId:'og-'+ 'f'.repeat(32)}),false);
  const {onRequestPost:prepare}=await import('../functions/admin/organic-funnel.js');
  const prepared=await prepare({env,request:req('/admin/organic-funnel',{action:'prepare_redmi'})});
  assert.equal(prepared.status,200,await prepared.clone().text());
  assert.equal((await prepared.json()).pilot.state,'needs-shopee');
  assert.equal(await flushEditorialWaitlist(d),false);
  assert.equal((await d.prepare("SELECT status FROM marketing_campaigns WHERE target='redmi-buds-6-play'").first()).status,'planned');
  assert.equal((await d.prepare('SELECT count(*) AS n FROM automatic_vitrine_reviews').first()).n,0);
 }finally{d.close();}
});

test('a previously confirmed Redmi Shopee listing is held if assigned to the Asad campaign',async()=>{
 const {releaseLinkDecision,saveReleaseLinkProof,releaseSettings}=await import('../lib/affiliate-link-guard.js');
 const {ensureShopeeLinks,saveShopeeLinkJob}=await import('../lib/shopee-links.js');
 const {ensureMarketing}=await import('../lib/marketing.js');
 const d=db();
 try{
  await ensureTeam(d);await ensureMarketing(d);await ensureShopeeLinks(d);
  const id='c-'+'a'.repeat(24),p=(await readSite(d)).products.find(x=>x.id==='lattafa-asad'), t=Date.now();
  const origin='https://shopee.com.br/product/829660812/23194926424',url='https://s.shopee.com.br/FakeRedmi1';
  await d.prepare(`INSERT INTO marketing_campaigns(id,name,channel,medium,status,date,caption,target,created,updated)
    VALUES (?,'Asad','instagram','social','planned','2026-12-14','',?,1,1)`).bind(id,p.id).run();
  assert.equal(await saveShopeeLinkJob(d,{campaignId:id,origin,manualLink:url,manualLabel:'redmi01'}),false);
  await d.prepare("INSERT INTO shopee_link_jobs VALUES (?,?,?,?,?,'manual',?,?)").bind(id,p.id,origin,'redmi01',url,t,t).run();
  assert.equal(await saveReleaseLinkProof(d,{scope:'shopee',campaignId:id,productId:p.id,confirmed:true,link:url,listing:origin},{now:t}),'wrong_product');
  await d.prepare('INSERT INTO affiliate_release_links VALUES (?,?,?,?,?,?,?)')
   .bind('shopee',id,p.id,JSON.stringify([p.name,p.category,p.description,p.link]),url,origin,t).run();
  let {shopee}=await releaseSettings(d,t);
  assert.equal(shopee[0].confirmed,false);assert.equal(shopee[0].blocked,true);
  const job=await d.prepare('SELECT * FROM shopee_link_jobs WHERE campaign_id=?').bind(id).first();
  assert.equal(releaseLinkDecision(p,job,null,t).reason,'shopee_wrong_product');
 }finally{d.close();}
});

test('organic funnel starts clean, keeps human counts separate, and refuses impossible send counts',async()=>{
 const {FUNNEL_PREVIEW,readOrganicFunnel,saveOrganicFunnelCounts}=await import('../lib/organic-funnel.js');
 const {onRequestGet:get,onRequestPost:post}=await import('../functions/admin/organic-funnel.js');
 const {onRequestGet:marketing}=await import('../functions/admin/marketing.js');
 const d=db(),env={TRAFFIC_DB:d};
 const prod='https://meccartplace.pages.dev';
 const request=(path,body,base=FUNNEL_PREVIEW)=>new Request(base+path,body?{method:'POST',headers:{Origin:base,'Content-Type':'application/json'},body:JSON.stringify(body)}:{});
 try{
  const first=await readOrganicFunnel(d);
  assert.equal(first.requests,0);assert.equal(first.nextSite,false);assert.equal(first.commission,null);
  assert.equal(first.pilot.state,'needs-review');
  assert.equal(await saveOrganicFunnelCounts(d,{date:first.date,requests:3,links:5}),false);
  const saved=await post({env,request:request('/admin/organic-funnel',{date:first.date,requests:5,links:2})});
  assert.equal(saved.status,200,await saved.clone().text());
  assert.equal((await saved.json()).nextSite,true);
  assert.equal(await saveOrganicFunnelCounts(d,{date:first.date,requests:3,links:1}),true);
  assert.equal((await readOrganicFunnel(d)).requests,3);
  assert.equal((await get({env,request:request('/admin/organic-funnel',null,prod)})).status,404);
  assert.doesNotMatch(await marketing({request:request('/admin/marketing',null,prod)}).text(),/funil-organico/);
 }finally{d.close();}
});

test('explicit Preview QA click is discarded without changing historical evidence',async()=>{
 const {onRequestPost:post}=await import('../functions/api/traffic.js');
 const base='https://feature-control-theme.meccartplace.pages.dev';
 const d=db(),env={TRAFFIC_DB:d};
 try{
  await d.prepare('CREATE TABLE IF NOT EXISTS traffic(minute,event,total,PRIMARY KEY(minute,event))').run();
  const min=Math.floor(Date.now()/60000);
  await d.prepare('INSERT INTO traffic VALUES(?,?,?)').bind(min,'redmi-buds-6-play',7).run();
  const payload='redmi-buds-6-play|utm_qa';
  const request=new Request(base+'/api/traffic',{method:'POST',headers:{Origin:base,'Content-Length':String(payload.length),'Sec-Fetch-Site':'same-origin'},body:payload});
  assert.equal((await post({request,env})).status,204);
  assert.equal((await d.prepare('SELECT SUM(total) AS n FROM traffic').first()).n,7);
 }finally{d.close();}
});

test('the archived Asad–Redmi link can be repaired only to the approved Redmi draft without carrying its old confirmation',async()=>{
 const {ensureShopeeLinks,moveMisboundShopeeLink,recoverableShopeeLink}=await import('../lib/shopee-links.js');
 const {ensureMarketing}=await import('../lib/marketing.js');
 const {releaseSettings,saveReleaseLinkProof}=await import('../lib/affiliate-link-guard.js');
 const {onRequestGet:links,onRequestPost:post}=await import('../functions/admin/shopee-links.js');
 const {ORGANIC_PREVIEW}=await import('../lib/organic-editorial.js');
 const d=db(),env={TRAFFIC_DB:d},now=Date.now(),from='c-'+'a'.repeat(24),to='c-'+'b'.repeat(24);
 const origin='https://shopee.com.br/product/829660812/23194926424', link='https://s.shopee.com.br/FakeRedmi2';
 const listing='meccartplaceredmi01',product='redmi-buds-6-play',caption='Confira o Redmi Buds 6 Play. Publicidade: link de afiliado.';
 const request=(body,base=ORGANIC_PREVIEW)=>new Request(base+'/admin/shopee-links?campanha='+to,body?
 {method:'POST',headers:{Origin:base,'Content-Type':'application/json'},body:JSON.stringify(body)}:{});
 try{
  await ensureTeam(d);await ensureMarketing(d);await ensureShopeeLinks(d);
  await releaseSettings(d,now);
  const camp=d.prepare(`INSERT INTO marketing_campaigns(id,name,channel,medium,status,date,caption,target,created,updated)
   VALUES (?,?,'instagram','social',?,'2026-12-14',?,?,?,?)`);
  await camp.bind(from,'Editorial Asad','finished','','lattafa-asad',now-10,now).run();
  await camp.bind(to,'Editorial Redmi','planned',caption,product,now,now).run();
  await d.prepare(`INSERT INTO ai_proposals(id,created_at,author_id,kind,title,payload_json,status)
     VALUES (?,?,'copywriter','organic_editorial','Editorial Redmi',?,'applied')`)
   .bind('og-'+'b'.repeat(32),now,JSON.stringify({productId:product,caption})).run();
  await d.prepare("INSERT INTO shopee_link_jobs VALUES (?,?,?,?,?,'manual',?,?)")
   .bind(from,'lattafa-asad',origin,listing,link,now-10,now-10).run();
  await d.prepare('INSERT INTO affiliate_release_links VALUES (?,?,?,?,?,?,?)')
   .bind('shopee',from,'lattafa-asad','legacy',link,origin,now-1).run();
  assert.equal((await recoverableShopeeLink(d,to,now)).from,from);
  await d.prepare('INSERT INTO marketing_metrics VALUES (?,?,?,?)').bind('2026-12-14',from,'view',1).run();
  assert.equal(await recoverableShopeeLink(d,to,now),null);
  assert.equal(await moveMisboundShopeeLink(d,{from,campaignId:to,now}),false);
  await d.prepare('DELETE FROM marketing_metrics WHERE campaign=?').bind(from).run();
  const rendered=await (await links({env,request:request()})).json();
  assert.equal(rendered.recoverable.to,to);assert.equal(Object.hasOwn(rendered.recoverable,'short_url'),false);
  const registration={campaignId:to,origin,action:'manual',confirmed:true,label:listing,link};
  assert.match((await (await post({env,request:request(registration)})).json()).error,/Sub ID está preso/);
  assert.equal((await post({env,request:request({action:'move',campaignId:to,from,confirmed:true},'https://meccartplace.pages.dev')})).status,404);
  assert.equal((await post({env,request:request({action:'move',campaignId:to,from,confirmed:false})})).status,400);
  const fixed=await post({env,request:request({action:'move',campaignId:to,from,confirmed:true})});
  assert.equal(fixed.status,200,await fixed.clone().text());
  const moved=await fixed.json();
  assert.equal(moved.moved[0].sourceId,from);
  assert.equal(moved.jobs[0].blocked,false);
  assert.equal(moved.jobs[0].productId,product);
  const record=(await releaseSettings(d,now+2000)).shopee[0];
  assert.equal(record.id,to);assert.equal(record.confirmed,false);
  assert.equal(await saveReleaseLinkProof(d,{scope:'shopee',campaignId:to,productId:product,link,listing:origin,confirmed:true},{now:now+3000}),'saved');
  assert.equal((await releaseSettings(d,now+3100)).shopee[0].confirmed,true);
  assert.equal((await d.prepare('SELECT status FROM marketing_campaigns WHERE id=?').bind(to).first()).status,'planned');
  assert.equal((await d.prepare('SELECT COUNT(*) AS n FROM affiliate_release_links WHERE key=?').bind(from).first()).n,1);
 }finally{d.close();}
});

test('Maya e Pesquisa recebem referências auditáveis pelas entradas reais sem disparar publicação', async t=>{
 const d=db(), base='https://feature-control-theme.meccartplace.pages.dev';
 const env={TRAFFIC_DB:d,GEMINI_API_KEY:'fixture',MAYA_ORGANIC_PREVIEW:'1',MELI_OAUTH_ORIGIN:base};
 const captured=[];
 t.mock.method(globalThis,'fetch',async(url,options)=>{
  if(new URL(url).hostname!=='generativelanguage.googleapis.com')return new Response(null,{status:503});
  const data=JSON.parse(options.body);
  try{captured.push(JSON.parse(data.contents[0].parts[0].text));}catch{}
  return Response.json({candidates:[{content:{parts:[{text:JSON.stringify({title:'Referência consultada',summary:'Somente fatos com fonte.'})}]}}]});
 });
 try{
  const {onRequestGet}=await import('../functions/admin/maya-organic.js');
  const res=await onRequestGet({request:new Request(base+'/admin/maya-organic?produto=redmi-buds-6-play'),env});
  assert.equal(res.status,200);
  const visible=(await res.json()).reference;
  assert.match(visible.facts.find(r=>r.key==='ruido').source,/KA-309446/);
  const {createCreativeDemand}=await import('../lib/ai-team.js');
  await createCreativeDemand(env,{productId:'redmi-buds-6-play',requesterId:'owner'});
  await runAgent(env,'researcher');
  const maya=captured.find(p=>p.fichaVerificada)?.referenciasDoPiloto.entries;
  const research=captured.find(p=>Array.isArray(p.products)&&p.referenciasDoPiloto)?.referenciasDoPiloto.entries;
  assert.deepEqual(maya,[visible]);
  assert.deepEqual(research?.map(x=>x.productId),['lattafa-asad','redmi-buds-6-play']);
  assert.equal((await d.prepare("SELECT COUNT(*) AS n FROM marketing_campaigns WHERE status='active'").first()).n,0);
 }finally{d.close();}
});

test('Preview cron runs Lívia with the duplicate guard and recovers from Gemini 503', async t => {
 const {REVIEW_PREVIEW}=await import('../lib/review-dedupe.js');
 const d=db(),env={TRAFFIC_DB:d,GEMINI_API_KEY:'fixture',REVIEW_DEDUP_PREVIEW:'1',MELI_OAUTH_ORIGIN:REVIEW_PREVIEW};
 const calls=[];
 const payload={candidates:[{content:{parts:[{text:'{"title":"Pesquisa retomada","summary":"Dados observados, sem inferir vendas."}'}]}}]};
 t.mock.method(globalThis,'fetch',async(url,opts)=>{
  if(new URL(url).hostname!=='generativelanguage.googleapis.com' || !String(url).endsWith(':generateContent'))return new Response(null,{status:404});
  const input=JSON.parse(opts.body);
  if(!input.systemInstruction.parts[0].text.includes('Pesquisadora de curadoria'))return Response.json(payload);
  calls.push({model:/models\/([^:]+)/.exec(url)[1],input});
  if(calls.length<3)return new Response(null,{status:404});
  if(calls.length===3)return new Response(null,{status:503});
  return Response.json(payload);
 });
 try{
  await ensureTeam(d);
  await d.prepare("UPDATE ai_agents SET enabled=CASE WHEN id='researcher' THEN 1 ELSE 0 END").run();
  const out=await runTeamRound(env,'scheduled');
  assert.equal(out.find(x=>x.id==='researcher')?.title,'Pesquisa retomada');
  assert.equal(calls.length,4);
  assert.equal(calls[2].model,calls[3].model);
  assert.match(calls[3].input.systemInstruction.parts[0].text,/não novas recomendações/);
  assert.equal((await d.prepare("SELECT status FROM ai_worker_runs WHERE source='scheduled'").first()).status,'ok');
 }finally{d.close();}
});

test('Lívia records Gemini overload as deferred, honors Retry-After, and does not retry 403', async t => {
 const {REVIEW_PREVIEW}=await import('../lib/review-dedupe.js');
 const d=db(),env={TRAFFIC_DB:d,GEMINI_API_KEY:'fixture',REVIEW_DEDUP_PREVIEW:'1',MELI_OAUTH_ORIGIN:REVIEW_PREVIEW};
 const calls=[];
 let status=503, retryAfter=null;
 t.mock.method(globalThis,'fetch',async(url)=>{
  if(new URL(url).hostname!=='generativelanguage.googleapis.com' || !String(url).endsWith(':generateContent'))return new Response(null,{status:404});
  calls.push(url);
  return new Response(null,{status,headers:retryAfter?{'Retry-After':retryAfter}:{}});
 });
 try{
  await ensureTeam(d);
  await d.prepare("UPDATE ai_agents SET enabled=CASE WHEN id='researcher' THEN 1 ELSE 0 END").run();
  const out=await runTeamRound(env,'scheduled');
  const deferred=out.find(x=>x.id==='researcher');
  assert.equal(calls.length,4);
  assert.equal(deferred.status,'warning');assert.equal(deferred.deferred,true);
  assert.match(deferred.detail,/Etapa de análise não concluída/);
  assert.equal((await d.prepare("SELECT status FROM ai_worker_runs WHERE source='scheduled'").first()).status,'warning');
  assert.equal((await d.prepare('SELECT COUNT(*) AS n FROM ai_proposals').first()).n,0);
  calls.length=0;retryAfter='60';
  assert.equal((await runAgent(env,'researcher')).deferred,true);
  assert.equal(calls.length,3);
  calls.length=0;status=403;
  const denied=await runAgent(env,'researcher');
  assert.equal(denied.status,'error');assert.match(denied.detail,/HTTP 403/);
  assert.equal(calls.length,1);
 }finally{d.close();}
});

test('live review boundary separates drafts and rechecks the exact marketplace offer at approval',async t=>{
 const {REVIEW_PREVIEW}=await import('../lib/review-dedupe.js');
 const {onRequestGet:get}=await import('../functions/admin/team-data.js');
 const {onRequestPost:post}=await import('../functions/admin/review-data.js');
 const {tickLiveReviews,LIVE_REVIEW_TTL}=await import('../lib/review-live-gate.js');
 const d=db(),env={TRAFFIC_DB:d},id='live-regression';
 const path='/admin/review-data',productId='redmi-buds-6-play';
 const request=(p,body,base=REVIEW_PREVIEW)=>new Request(base+p,body?{method:'POST',headers:{Origin:base,'Content-Type':'application/json'},body:JSON.stringify(body)}:{});
 const send=body=>post({env,request:request(path,body)});
 const view=async()=>{
  const response=await get({env,request:request('/admin/team-data?scope=reviews&view=pending')});
  assert.equal(response.status,200,await response.clone().text());
  return response.json();
 };
 try{
  await ensureTeam(d);await ensureMarketing(d);
  const {product,state}=await liveFixture(t,env,productId);
  const payload={productId,link:product.link,amount:15990,day:today(new Date()),caption:instagramOffer(product,'159.90',today(new Date())).caption};
  const add=d.prepare("INSERT INTO ai_proposals(id,created_at,kind,title,payload_json,author_id,status) VALUES(?,?,?,?,?,'copywriter','awaiting_review')");
  await add.bind(id,Date.now(),'campaign_draft',product.name,JSON.stringify(payload)).run();
  await add.bind('ig-reply-100',Date.now(),'social_reply','Comentário',JSON.stringify({reply:'Obrigado!'})).run();
  let q=await view();
  assert.deepEqual(q.items.map(x=>x.id),['ig-reply-100']);
  assert.equal(q.held[0].id,id);assert.equal(q.held[0].actionable,false);
  assert.equal((await send({id,approve:true,revision:q.held[0].preview.revision,reviewFingerprint:q.held[0].reviewFingerprint})).status,409);
  assert.equal(state.calls.length,0);
  await tickLiveReviews(env);
  q=await view();let card=q.items.find(x=>x.id===id);
  assert.ok(card?.actionable);assert.equal(card.liveEvidence.checks[0].amount,15990);
  let decision={id,approve:true,reviewFingerprint:card.reviewFingerprint,liveEvidenceHandle:card.liveEvidence.handle,revision:card.preview.revision};
  state.amount=164.90;
  const changed=await send(decision);
  assert.equal(changed.status,409,await changed.clone().text());
  assert.match((await changed.json()).error,/difere do preço/);
  q=await view();assert.equal(q.items.some(x=>x.id===id),false);assert.equal(q.held[0].liveEvidence.state,'changed');
  assert.equal((await d.prepare('SELECT COUNT(*) AS n FROM marketing_campaigns').first()).n,0);
  state.amount=159.90;state.changed=true;
  let verified=await send({action:'verify_live',id,reviewFingerprint:q.held[0].reviewFingerprint});
  assert.equal((await verified.json()).evidence.state,'unavailable');
  state.changed=false;state.available=0;
  verified=await send({action:'verify_live',id,reviewFingerprint:q.held[0].reviewFingerprint});
  assert.equal((await verified.json()).evidence.state,'unavailable');
  state.available=1;
  await allowFixtureReview(post,env,request,path,q.held[0]);
  await d.prepare('UPDATE review_live_checks SET checked_at=?').bind(Date.now()-LIVE_REVIEW_TTL-1).run();
  q=await view();assert.equal(q.held[0].liveEvidence.state,'expired');
  assert.equal((await send(decision)).status,409);
  await allowFixtureReview(post,env,request,path,q.held[0]);q=await view();
  card=q.items.find(x=>x.id===id);
  assert.ok(card?.actionable);
  decision={...decision,liveEvidenceHandle:card.liveEvidence.handle};
  const approved=await send(decision);assert.equal(approved.status,200,await approved.clone().text());
  assert.equal((await d.prepare('SELECT status FROM marketing_campaigns').first()).status,'planned');
 }finally{d.close();}
});

test('the review queue never reuses a Mercado Livre quote for a Shopee creative',async t=>{
 const {REVIEW_PREVIEW}=await import('../lib/review-dedupe.js');
 const {onRequestGet:get,onRequestPost:post}=await import('../functions/admin/review-data.js');
 const {ensureShopeeLinks}=await import('../lib/shopee-links.js');
 const d=db(),env={TRAFFIC_DB:d},campaign='c-'+'1'.repeat(24),id='story-reel-'+campaign;
 const request=(path,body)=>new Request(REVIEW_PREVIEW+path,body?{method:'POST',headers:{Origin:REVIEW_PREVIEW,'Content-Type':'application/json'},body:JSON.stringify(body)}:{});
 try{
  await ensureTeam(d);await ensureShopeeLinks(d);
  const {product,state}=await liveFixture(t,env,'redmi-buds-6-play');
  const payload={productId:product.id,campaignId:campaign,name:product.name,link:product.link,caption:'Confira o modelo'};
  await d.prepare("INSERT INTO ai_proposals(id,created_at,kind,title,payload_json,author_id,status) VALUES(?,1,'social_creative',?,?,'copywriter','awaiting_review')")
   .bind(id,product.name,JSON.stringify(payload)).run();
  await d.prepare("INSERT INTO shopee_link_jobs VALUES(?,?,?,?,?,'manual',1,1)")
   .bind(campaign,product.id,'https://shopee.com.br/product/829660812/23194926424','fixture','https://s.shopee.com.br/Fixture10').run();
  const q=await (await get({env,request:request('/admin/review-data?view=pending')})).json();
  assert.equal(q.items.length,0);assert.equal(q.held[0].liveEvidence.state,'unmapped');
  const r=await post({env,request:request('/admin/review-data',{id,action:'verify_live',reviewFingerprint:q.held[0].reviewFingerprint})});
  assert.equal((await r.json()).ok,false);assert.equal(state.calls.length,0);
 }finally{d.close();}
});

test('Preview automatically rechecks the exact Asad offer and keeps mismatches out of approval',async t=>{
 const {REVIEW_PREVIEW}=await import('../lib/review-dedupe.js');
 const {initOAuth,saveOAuth}=await import('../lib/meli-oauth.js');
 const {tickLiveReviews}=await import('../lib/review-live-gate.js');
 const {checkReviewListing}=await import('../lib/offers.js');
 const {onRequestGet:get}=await import('../functions/admin/team-data.js');
 const d=db(),expected='11122',env={TRAFFIC_DB:d,MELI_OAUTH_ORIGIN:REVIEW_PREVIEW,MELI_CLIENT_ID:'123',
  MELI_CLIENT_SECRET:'fixture',MELI_TOKEN_KEY:'A'.repeat(43),MELI_EXPECTED_USER_ID:expected};
 const listing='MLB5702886239',catalog='MLB51189130',actualSeller=3834297197;
 let seller=actualSeller,amount=135;
 const api=[];
 t.mock.method(globalThis,'fetch',async (url,options)=>{
  const u=new URL(url);assert.equal(u.origin,'https://api.mercadolibre.com');api.push(u.pathname);
  if(u.pathname==='/oauth/token'){
   assert.equal(options.body.get('grant_type'),'refresh_token');
   return Response.json({access_token:'renewed',refresh_token:'rotated',expires_in:3600,user_id:expected,scope:'read offline_access'});
  }
  if(u.pathname==='/items/'+listing)return Response.json({id:listing,catalog_product_id:catalog,condition:'new',
   status:'active',available_quantity:7,seller_id:seller,title:'Perfume Lattafa Asad Eau de Parfum 100ml Masculino versão Importada'});
  if(u.pathname==='/items/'+listing+'/sale_price')return Response.json({amount,currency_id:'BRL'});
  if(u.pathname==='/users/'+actualSeller)return Response.json({id:actualSeller,seller_reputation:{level_id:'5_green'}});
  throw Error('unexpected marketplace call');
 });
 try{
  await ensureTeam(d);await ensureMarketing(d);await initOAuth(d);
  await saveOAuth(env,{access_token:'fixture',refresh_token:'fixture',expires:Date.now()+10000,user_id:expected,scope:'read offline_access'});
  const p=(await readSite(d)).products.find(p=>p.id==='lattafa-asad');
  assert.equal(p.link,'https://meli.la/1Q7336B');
  assert.equal((await checkReviewListing({...env,MELI_OAUTH_ORIGIN:'https://meccartplace.pages.dev'},p)).state,'unmapped');
  assert.equal((await checkReviewListing(env,{...p,link:'https://meli.la/Other'})).state,'unmapped');
  assert.deepEqual(api,[]);
  const id='asad-mundo-shop-live';
  await d.prepare("INSERT INTO ai_proposals(id,created_at,kind,title,payload_json,author_id,status) VALUES(?,?,?,?,?,'copywriter','awaiting_review')")
   .bind(id,Date.now(),'campaign_draft','Lattafa Asad 100 ml',JSON.stringify({productId:p.id,link:p.link,amount:13500,day:today(new Date()),caption:'Asad EDP 100 ml.'})).run();
  await d.prepare("CREATE TABLE review_live_checks(product_key TEXT PRIMARY KEY, checked_at INTEGER NOT NULL, evidence TEXT NOT NULL)").run();
  await d.prepare('INSERT INTO review_live_checks VALUES(?,?,?)').bind(JSON.stringify([p.id,p.link,p.name]),Date.now(),
   JSON.stringify({state:'unmapped'})).run();
  const view=async()=>(await get({env,request:new Request(REVIEW_PREVIEW+'/admin/team-data?scope=reviews&view=pending')})).json();
  assert.equal((await view()).held[0].liveEvidence.state,'missing');
  const {state:monitorState}=await import('../lib/automation.js');
  const monitorBefore=await monitorState(d);
  await d.prepare('UPDATE automation_state SET enabled=0 WHERE id=1').run();
  await tickLiveReviews(env);
  assert.deepEqual({...await monitorState(d)},{...monitorBefore,enabled:0});
  assert.deepEqual(api,['/oauth/token','/items/'+listing,'/items/'+listing+'/sale_price','/users/'+actualSeller]);
  let q=await view();
  assert.equal(q.items[0].liveEvidence.checks[0].itemId,listing);
  assert.equal(q.items[0].liveEvidence.checks[0].catalogId,catalog);
  assert.equal(q.items[0].liveEvidence.checks[0].seller,actualSeller);
  assert.equal(q.items[0].status,'awaiting_review');
  const age=()=>d.prepare('UPDATE review_live_checks SET checked_at=?').bind(Date.now()-6*60000).run();
  amount=136;await age();await tickLiveReviews(env);
  q=await view();assert.equal(q.held[0].liveEvidence.state,'changed');
  assert.equal(q.items.length,0);
  seller=42;await age();await tickLiveReviews(env);
  q=await view();assert.equal(q.held[0].liveEvidence.state,'unavailable');
  assert.equal((await d.prepare('SELECT COUNT(*) AS n FROM marketing_campaigns').first()).n,0);
 }finally{d.close();}
});

test('Maya prepara um pacote Redmi versionado sem custo, não duplica e mantém a trava de aprovação ao vivo',async t=>{
 const {ORGANIC_PREVIEW,queueOrganicEditorial}=await import('../lib/organic-editorial.js');
 const {pilotCaption,pilotReel,pilotProductId}=await import('../assets/maya-pilot-kit.js');
 const {onRequestGet:get,onRequestPost:post}=await import('../functions/admin/maya-organic.js');
 const {onRequestGet:review,onRequestPost:decide}=await import('../functions/admin/review-data.js');
 const d=db(),env={TRAFFIC_DB:d},base=ORGANIC_PREVIEW;
 const req=(path,body,origin=base)=>new Request(origin+path,body?{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify(body)}:{});
 const kit={action:'queue-kit',productId:pilotProductId,version:pilotReel.version};
 const queue=(body,origin)=>post({env,request:req('/admin/maya-organic',body,origin)});
 try {
  const view=await(await get({env,request:req('/admin/maya-organic?produto='+pilotProductId)})).json();
  assert.deepEqual(view.pack,{version:pilotReel.version,caption:pilotCaption});
  assert.equal((await queue({...kit,version:'desatualizado'})).status,400);
  assert.equal((await queue({...kit,productId:'lattafa-asad'})).status,400);
  assert.equal((await queue(kit,'https://meccartplace.pages.dev')).status,404);
  const response=await queue(kit);
  assert.equal(response.status,200,await response.clone().text());
  const first=await response.json();
  const duplicate=await(await queue(kit)).json();
  assert.equal(first.created,true);
  assert.deepEqual({id:duplicate.id,created:duplicate.created,kit:duplicate.kit},
   {id:first.id,created:false,kit:pilotReel.version});
  const row=await d.prepare('SELECT * FROM ai_proposals WHERE id=?').bind(first.id).first();
  const payload=JSON.parse(row.payload_json);
  assert.equal(payload.caption,pilotCaption);
  assert.deepEqual(payload.maya.art,{kind:'text'});
  assert.equal(payload.maya.kit,pilotReel.version);
  assert.equal(await queueOrganicEditorial(d,await readSite(d),{productId:pilotProductId,maya:true,automatic:true}).then(x=>x.created),false);
  const path='/admin/review-data';
  const entry=async()=>{
   const data=await(await review({env,request:req(path+'?view=pending&id='+first.id)})).json();
   return [...data.items,...data.held].find(x=>x.id===first.id);
  };
  let item=await entry();
  assert.equal(item.liveEvidence.ready,false);
  let approve=()=>({id:first.id,approve:true,autoVitrine:true,revision:item.preview.revision,reviewFingerprint:item.reviewFingerprint});
  assert.equal((await decide({env,request:req(path,approve())})).status,409);
  await liveFixture(t,env,pilotProductId);
  const proof=await allowFixtureReview(decide,env,req,path,item);
  item=await entry();
  const approved=await decide({env,request:req(path,{...approve(),liveEvidenceHandle:proof})});
  assert.equal(approved.status,200,await approved.clone().text());
  assert.match((await approved.json()).detail,/Nenhuma publicação foi enviada/);
  assert.equal((await d.prepare("SELECT status FROM marketing_campaigns WHERE id=?").bind('c-'+first.id.slice(3,27)).first()).status,'planned');
  await (await import('../lib/automatic-publication.js')).ensureAutomaticPublication(d);
  assert.equal((await d.prepare('SELECT COUNT(*) AS n FROM automatic_vitrine_reviews').first()).n,0);
  assert.equal((await readSite(d)).revision,0);
 }finally{d.close();}
});

test('ciclo editorial do Preview monta o primeiro Reel sem fornecedor e não repropõe o Redmi',async()=>{
 const {queueOrganicEditorial}=await import('../lib/organic-editorial.js');
 const {pilotProductId,pilotReel}=await import('../assets/maya-pilot-kit.js');
 const d=db();
 try{
  await ensureTeam(d);
  const original=await readSite(d);
  const site={...original,products:original.products.filter(p=>p.id===pilotProductId)};
  const first=await queueOrganicEditorial(d,site,{maya:true,automatic:true});
  assert.equal(first.kit,pilotReel.version);
  assert.equal(await queueOrganicEditorial(d,site,{maya:true,automatic:true}),null);
  const rows=(await d.prepare('SELECT kind,status,payload_json FROM ai_proposals').all()).results;
  assert.equal(rows.length,1);
  assert.equal(rows[0].status,'awaiting_review');
  const out=JSON.parse(rows[0].payload_json);
  assert.equal(out.maya.kit,pilotReel.version);
  assert.equal(out.maya.art.kind,'text');
 }finally{d.close();}
});

test('Pacotes: reserva idempotente, arquivos íntegros, decisão versionada, publicação real e limpeza segura',async()=>{
 const {reservePackage,finalizePackage,listCampaignPackages,decidePackage,cleanCampaignPackages,confirmPackagePublication}=await import('../lib/campaign-packages.js');
 const d=db(),env={TRAFFIC_DB:d};const now=Date.now(),seen=new Set(),removed=[];
 const offer={productId:'redmi-buds-6-play',offerRef:'a'.repeat(64),title:'Redmi Buds 6 Play',identityKey:'redmi-buds-6-play',
  aliases:['redmi-buds-6-play'],sellerKey:'42',price:{amount:12990,currency:'BRL',checkedAt:now,source:'official'},
  trust:{state:'pendente',label:'Reputação pendente'},affiliateUrl:'https://meli.la/afiliado',listingUrl:'https://produto.mercadolivre.com.br/MLB-123456789'};
 let activeOffer=offer;
 const options={now,offers:async()=>activeOffer?[activeOffer]:[],storage:{
  verify:async path=>seen.has(path),signUpload:async path=>({url:'https://example.supabase.co/storage/v1/object/upload/sign/campaign-preview/'+path+'?token=x'}),
  remove:async paths=>{removed.push(paths);for(const path of paths)seen.delete(path);return true;}
 }};
 const { ensureMarketing }=await import('../lib/marketing.js');await ensureMarketing(d);
 const files=Object.fromEntries(['feed','reel','story'].map(k=>[k,{size:50,sha256:'b'.repeat(64),type:k==='feed'?'image/jpeg':'video/mp4'}]));
 const payload={productId:offer.productId,offerRef:offer.offerRef,localRef:'local-qualificado01',igCaption:'Publicidade: podemos receber comissão pelo link de afiliado.',whatsappCopy:'Publicidade: link de afiliado.',files};
 try{
  const initial=await reservePackage(env,payload,options);
  assert.match(initial.id,/^pkg-[a-f0-9]{32}$/);assert.equal(Object.keys(initial.uploads).length,3);
  await assert.rejects(reservePackage(env,{...payload,localRef:'local-outro-001'},options),/limite|já há/i);
  await assert.rejects(finalizePackage(env,initial.id,options),/três arquivos/);
  for(const file of ['feed.jpg','reel.mp4','story.mp4'])seen.add('packages/'+initial.id+'/'+file);
  const retry=await reservePackage(env,payload,options);
  assert.equal(retry.id,initial.id);assert.deepEqual(retry.uploads.reel,{uploaded:true});
  const done=await finalizePackage(env,initial.id,options);
  assert.deepEqual(done,{id:initial.id,status:'pending_review'});
  assert.deepEqual(await finalizePackage(env,initial.id,options),done);
  const queued=await listCampaignPackages(env,options);
  assert.equal(queued.items[0].mediaReady,true);assert.equal(queued.items[0].price.amount,12990);
  activeOffer={...offer,price:{...offer.price,amount:14990}};
  await assert.rejects(decidePackage(env,initial.id,{action:'approve',version:1},options),/não está mais confirmado/);
  activeOffer=offer;
  await assert.rejects(decidePackage(env,initial.id,{action:'approve',version:2},options),/mudou/);
  assert.equal((await decidePackage(env,initial.id,{action:'approve',version:1},options)).status,'approved');
  const receipt={url:'https://www.instagram.com/reel/REEL-Test_123/',confirmed:true,version:2};
  await assert.rejects(confirmPackagePublication(env,initial.id,receipt,{now:now+1000,brandPosts:async()=>({status:'ok',posts:[]})}),/não confirmou/);
  const published=await confirmPackagePublication(env,initial.id,receipt,{now:now+1000,brandPosts:async()=>({status:'ok',
   posts:[{type:'REELS',caption:payload.igCaption,url:receipt.url,date:new Date(now+500).toISOString()}]})});
  assert.equal(published.status,'published');
  assert.equal(await cleanCampaignPackages(env,options.storage,now+1000),0,'signed upload might still be used');
  assert.equal(await cleanCampaignPackages(env,options.storage,now+3*3600000),1);
  assert.equal(await cleanCampaignPackages(env,options.storage,now+4*3600000),0);
  assert.equal(removed[0].length,3);
  const receiptSaved=await d.prepare('SELECT status,receipt_url,cleaned_at FROM campaign_packages WHERE id=?').bind(initial.id).first();
  assert.equal(receiptSaved.status,'published');assert.equal(receiptSaved.receipt_url,receipt.url);assert.ok(receiptSaved.cleaned_at);
 }finally{d.close();}
});

test('Pacotes: APIs recusam produção, segredo curto, origem cruzada e feature sem Storage',async()=>{
 const {PACKAGE_PREVIEW}=await import('../lib/campaign-packages.js');
 const {onRequestGet:read}=await import('../functions/api/campaign-sync/offers.js');
 const {onRequestGet:admin}=await import('../functions/admin/campaign-packages/index.js');
 const {onRequestPost:decision}=await import('../functions/admin/campaign-packages/[id]/decision.js');
 const key='fixture-secret-length-24-characters';
 for(const [origin,provided,status] of [['https://meccartplace.pages.dev',key,404],[PACKAGE_PREVIEW,'short',401],[PACKAGE_PREVIEW,key,503]]){
  const r=await read({env:{WAN_CAMPAIGN_SYNC_KEY:key},request:new Request(origin+'/api/campaign-sync/offers',{headers:{'x-sync-key':provided}})});
  assert.equal(r.status,status);
 }
 const disabled=await admin({env:{},request:new Request(PACKAGE_PREVIEW+'/admin/campaign-packages')});
 assert.deepEqual(await disabled.json(),{enabled:false,items:[]});
 const denied=await decision({env:{},request:new Request(PACKAGE_PREVIEW+'/admin/campaign-packages/pkg-test/decision',
  {method:'POST',headers:{Origin:'https://external.example'}})});
 assert.equal(denied.status,403);
});

test('Pacotes: elegibilidade de verdade cruza decisão ERP, anúncio de afiliado e cotação oficial atual',async t=>{
 const { listPackageOffers }=await import('../lib/campaign-packages.js');
 const {ensureErp}=await import('../lib/erp.js');
 const {saveReleaseLinkProof}=await import('../lib/affiliate-link-guard.js');
 const d=db(),env={TRAFFIC_DB:d};
 try{
  const id='redmi-buds-6-play',fixture=await liveFixture(t,env,id,{amount:129.90}),p=fixture.product;
  await ensureErp(d);
  const decision=async()=>d.prepare(`INSERT INTO decision_logs
    (id,agent_name,department,reference_id,input_summary,decision_json,outcome_status)
    VALUES('fixture-package-approved','owner','pricing',?,?,?,'approved')`).bind(p.id,p.link,JSON.stringify({amount:12990})).run();
  assert.deepEqual(await listPackageOffers(env),[]);
  await decision();
  assert.deepEqual(await listPackageOffers(env),[],'with no affiliate proof it does not open');
  assert.equal(await saveReleaseLinkProof(d,{scope:'catalog',productId:p.id,confirmed:true,
   link:p.link,listing:'https://produto.mercadolivre.com.br/MLB-123456789'}),'saved');
  const [ready]=await listPackageOffers(env);
  assert.equal(ready?.price.amount,12990);assert.equal(ready?.price.source,'official');
  assert.equal(ready?.listingUrl,'https://produto.mercadolivre.com.br/MLB-123456789');
  assert.equal(ready?.trust.state,'pendente');
  fixture.state.amount=139.9;
  const {eligiblePackageOffers}=await import('../lib/campaign-packages.js');
  assert.deepEqual(await eligiblePackageOffers(env,{productId:p.id,refresh:true}),[],'does not treat the old price as current');
 }finally{d.close();}
});

test('ofertas estáticas: login exigido, Preview-only e Shopee sem prova fica vazia sem rede', async t=>{
 const {PACKAGE_PREVIEW}=await import('../lib/campaign-packages.js');
 const {onRequestGet}=await import('../functions/api/campaign-sync/creative-offers.js');
 t.mock.method(globalThis,'fetch',()=>{throw Error('Não deve consultar Mercado Livre ou Shopee');});
 const key='test-secret-fixture-at-least-24-characters';
 const env={TRAFFIC_DB:{prepare(){throw Error('Não deve inventar provas');}},CAMPAIGN_PACKAGES_ENABLED:'1',
  SUPABASE_URL:'https://abcdefghijklmnopqrst.supabase.co',SUPABASE_STORAGE_BUCKET:'campaign-preview',
  SUPABASE_SECRET_KEY:'sb_secret_for_unit_tests_only',WAN_CAMPAIGN_SYNC_KEY:key};
 const rq=(origin=PACKAGE_PREVIEW,supplied=key)=>new Request(origin+'/api/campaign-sync/creative-offers',{headers:{'x-sync-key':supplied}});
 const deny=await onRequestGet({env,request:rq('https://meccartplace.pages.dev')});
 assert.equal(deny.status,404);
 const unauthorized=await onRequestGet({env,request:rq(PACKAGE_PREVIEW,'bad')});
 assert.equal(unauthorized.status,401);
 const response=await onRequestGet({env,request:rq()});
 assert.equal(response.status,200);
 const result=await response.json();assert.deepEqual(result.offers,[]);assert.match(result.reason,/cotação oficial/);
 assert.equal(globalThis.fetch.mock.callCount(),0);
});

test('ofertas estáticas: dois PNGs, comprovação estrita de 30 dias, rejeição e limpeza privada', async()=>{
 const {reservePackage,finalizePackage,listCampaignPackages,listCreativePackageOffers,decidePackage,cleanCampaignPackages,packageMedia}=await import('../lib/campaign-packages.js');
 const {ensureMarketing}=await import('../lib/marketing.js');
 const d=db(),env={TRAFFIC_DB:d};const now=Date.now(),DAY=86400000;
 const first={partner:'shopee',listingUrl:'https://shopee.com.br/product/829660812/23194926424',sellerKey:'829660812',variantKey:'sku-x',
  paymentKey:'Pix',productId:'redmi-buds-6-play'};
 const offer={...first,offerRef:'a'.repeat(64),title:'Redmi Buds 6 Play',affiliateUrl:'https://s.shopee.com.br/ABCD123',
  identityKey:first.productId,aliases:[first.productId],price:{amount:12990,currency:'BRL',checkedAt:now,source:'official'},
  trust:{state:'pendente',label:'Reputação pendente'}};
 const history=Array.from({length:30},(_,i)=>({...first,source:'official',currency:'BRL',checkedAt:now-(i+1)*DAY,amount:13990}));
 let selected=offer, complete=false;
 const removed=[], verified=[];
 const options={now,offers:async()=>[selected],storage:{
  signUpload:async path=>({url:'https://example.supabase.co/'+path}),verify:async(path,data)=>{verified.push({path,...data});return complete;},
  openRead:async()=>new Response('png',{headers:{'content-type':'image/png'}}),remove:async paths=>{removed.push(paths);return true;}
 }};
 const files={feed:{size:2_000_000,sha256:'b'.repeat(64),type:'image/png'},story:{size:500,sha256:'c'.repeat(64),type:'image/png'}};
 const payload={format:'offer_images',productId:offer.productId,offerRef:offer.offerRef,localRef:'local-imagens01',
  igCaption:'Publicidade: podemos receber comissão pelo link de afiliado.',whatsappCopy:'Publicidade: link de afiliado.',files};
 try{
  await ensureMarketing(d);
  for(const evidence of [history.slice(1),[{...history[0],sellerKey:'wrong'},...history.slice(1)],
    [{...history[0],paymentKey:'wrong'},...history.slice(1)], [{...history[0],amount:12500},...history.slice(1)]]){
   selected={...offer,officialHistory:evidence};
   const choice=await listCreativePackageOffers(env,options);assert.equal(choice.offers[0].lowest30Days,false);
   await assert.rejects(reservePackage(env,{...payload,lowest30Days:true},options),/histórico/);
  }
  selected={...offer,officialHistory:history};
  const choice=await listCreativePackageOffers(env,options);assert.equal(choice.offers[0].lowest30Days,true);
  await assert.rejects(reservePackage(env,{...payload,files:{...files,story:{...files.story,type:'video/mp4'}}},options),/imagens/);
  await assert.rejects(reservePackage(env,{...payload,files:{...files,reel:files.story}},options),/separadas/);
  const request=await reservePackage(env,{...payload,lowest30Days:true},options);
  assert.deepEqual(Object.keys(request.uploads),['feed','story']);
  await assert.rejects(finalizePackage(env,request.id,options),/duas imagens/);
  complete=true;
  const queued=await finalizePackage(env,request.id,options);assert.equal(queued.status,'pending_review');
  assert.ok(verified.some(x=>x.path.endsWith('/feed.png')&&x.width===1080&&x.height===1350));
  assert.ok(verified.some(x=>x.path.endsWith('/story.png')&&x.width===1080&&x.height===1920));
  const before=(await listCampaignPackages(env,options)).items[0];
  assert.equal(before.format,'offer_images');assert.equal(before.lowest30Days,true);
  assert.equal((await packageMedia(env,request.id,'story',options)).type,'image/png');
  await assert.rejects(packageMedia(env,request.id,'reel',options),/não está disponível/);
  selected=offer;
  assert.equal((await listCampaignPackages(env,options)).items[0].releaseReady,false);
  await assert.rejects(decidePackage(env,request.id,{action:'approve',version:1},options),/não está mais confirmado/);
  assert.equal((await decidePackage(env,request.id,{action:'reject',version:1},options)).status,'rejected');
  assert.equal(await cleanCampaignPackages(env,options.storage,now+3*3600000),1);
  assert.deepEqual(removed[0].map(p=>p.split('/').at(-1)),['feed.png','story.png']);
 }finally{d.close();}
});

test('histórico estático: 30 dias são coletados pelas cotas oficiais existentes, sem novas chamadas na exportação',async t=>{
 const {PACKAGE_PREVIEW,listCreativePackageOffers}=await import('../lib/campaign-packages.js');
 const {refreshSingleReview}=await import('../lib/review-live-gate.js');
 const {initOAuth,saveOAuth}=await import('../lib/meli-oauth.js');
 const {ensureErp}=await import('../lib/erp.js');
 const {saveReleaseLinkProof}=await import('../lib/affiliate-link-guard.js');
 const {readOfficialCampaignHistory}=await import('../lib/campaign-offer-history.js');
 const d=db(),now=Date.now(),DAY=86400000,seller=44,id='MLB123456789',catalogId='MLB234567890';
 const env={TRAFFIC_DB:d,CAMPAIGN_PACKAGES_ENABLED:'1',CAMPAIGN_CREATIVE_PROVIDER:'mercadolivre',MELI_OAUTH_ORIGIN:PACKAGE_PREVIEW,
  MELI_EXPECTED_USER_ID:String(seller),MELI_CLIENT_ID:'42',MELI_CLIENT_SECRET:'fixture',
  MELI_TOKEN_KEY:Buffer.alloc(32).toString('base64url')};
 const site=await readSite(d),product=site.products.find(p=>p.id==='redmi-buds-6-play');
 env.MELI_AFFILIATE_OFFERS=JSON.stringify({[product.id]:{catalogId,offers:[{itemId:id,link:product.link}]}});
 const listing='https://produto.mercadolivre.com.br/MLB-123456789';
 const gtin='4006381333931';
 let item={id,catalog_product_id:catalogId,status:'active',condition:'new',available_quantity:2,seller_id:seller,title:product.name,tags:[],
  variations:[],payment_method_prices:[],attributes:[{id:'GTIN',value_name:gtin,values:[{name:gtin}]}]};
 let sale={amount:130,currency_id:'BRL',regular_amount:null,conditions:{context_restrictions:['channel_marketplace']}},clock=now;
 t.mock.method(Date,'now',()=>clock);
 const calls=[];
 t.mock.method(globalThis,'fetch',async url=>{
  const u=new URL(url);assert.equal(u.origin,'https://api.mercadolibre.com');calls.push(u.pathname);
  if(u.pathname==='/items/'+id)return Response.json(item);
  if(u.pathname==='/items/'+id+'/sale_price')return Response.json(sale);
  if(u.pathname==='/users/'+seller)return Response.json({id:seller,seller_reputation:{level_id:'5_green'}});
  throw Error('unexpected provider call');
 });
 const proposal={id:'campaign-history-test',kind:'organic_editorial',title:'',payload:{productId:product.id,link:product.link}};
 const rowCount=async()=>(await d.prepare('SELECT COUNT(*) AS n FROM campaign_official_price_days').first()).n;
 const sync=async()=>assert.equal((await refreshSingleReview(env,proposal,site)).ready,true);
 try{
  await initOAuth(d); await saveOAuth(env,{access_token:'fixture',refresh_token:'fixture',expires:now+3600000,user_id:String(seller),scope:'read offline_access'});
  await ensureErp(d);
  assert.equal(await saveReleaseLinkProof(d,{scope:'catalog',productId:product.id,confirmed:true,link:product.link,listing}),'saved');
  await d.prepare(`INSERT INTO decision_logs(id,agent_name,department,reference_id,input_summary,decision_json,outcome_status)
   VALUES('campaign-history-test','owner','pricing',?,?,?,'approved')`).bind(product.id,product.link,'{"amount":12990}').run();
  const original=item, baseSale=sale;
  for(const [i,change] of [
   {variations:[{id:1}]},{payment_method_prices:undefined},{attributes:[{id:'GTIN',value_name:'invalid'}]},
   {tags:['standard_price_by_quantity']}].entries()){
   clock=now-(45-i)*DAY;item={...original,...change}; await sync();
  }
  item=original;sale={...baseSale,regular_amount:140};clock=now-40*DAY;await sync();
  assert.equal(await d.prepare("SELECT name FROM sqlite_master WHERE name='campaign_official_price_days'").first(),null);
  sale=baseSale; env.CAMPAIGN_CREATIVE_PROVIDER='shopee';clock=now-39*DAY;await sync();
  assert.equal(await d.prepare("SELECT name FROM sqlite_master WHERE name='campaign_official_price_days'").first(),null);
  env.CAMPAIGN_CREATIVE_PROVIDER='mercadolivre';
  for(let day=30;day>0;day--){
   clock=now-day*DAY;await sync();
  }
  assert.equal(await rowCount(),30);
  sale={...baseSale,amount:129.9};clock=now;await sync();
  const requests=calls.length;
  const quote=(await listCreativePackageOffers(env,{now})).offers[0];
  assert.equal(quote?.lowest30Days,true);assert.equal(quote?.price.amount,12990);
  assert.equal(calls.length,requests,'export must use only cached official evidence');
  // A later lower official observation within a previously checked day survives a higher recheck.
  clock=now-DAY+1000;sale={...baseSale,amount:128.9};await sync();
  clock=now-DAY+2000;sale=baseSale;await sync();
  clock=now;
  const history=await readOfficialCampaignHistory(env,{productId:product.id,partner:'mercadolivre',listingUrl:listing,sellerKey:String(seller),
   variantKey:'catalog:'+catalogId+'|gtin:'+gtin.padStart(14,'0'),paymentKey:'public-list-channel_marketplace-unit'},now);
  assert.equal(history.length,31);assert.ok(history.some(x=>x.amount===12890));
  const before=calls.length;assert.equal((await listCreativePackageOffers(env,{now})).offers[0]?.lowest30Days,false);
  assert.equal(calls.length,before);
 }finally{d.close();}
});

test('Preview review GET reads the established queue without initializing unrelated tables and fails closed on link evidence errors',async()=>{
 const {onRequestGet:get}=await import('../functions/admin/team-data.js');
 const {ensureReviewDedupe,REVIEW_PREVIEW}=await import('../lib/review-dedupe.js');
 const {ensureAffiliateReleaseLinks}=await import('../lib/affiliate-link-guard.js');
 const {readSite}=await import('../lib/site.js');
 const d=db(),now=Date.now();
 try{
  await ensureTeam(d);
  await ensureReviewDedupe(d);
  await ensureAffiliateReleaseLinks(d);
  const site=await readSite(d);
  const product=site.products.find(p=>p.visible&&p.link);
  assert.ok(product);
  const add=d.prepare("INSERT INTO ai_proposals(id,created_at,kind,title,payload_json,author_id,status) VALUES(?,?,?,?,?,'copywriter','awaiting_review')");
  await add.bind('read-queue-link',now,'organic_editorial','Produto',JSON.stringify({productId:product.id,link:product.link})).run();
  await add.bind('ig-reply-99991',now,'social_reply','Resposta ao comentário',JSON.stringify({reply:'Obrigado!'})).run();
  const statements=[];
  const tracked={prepare(sql){
    statements.push(sql.trim());
    if(sql.includes('SELECT campaign_id FROM shopee_link_jobs'))return {bind(){return {sql:'fixture-dependency-error'};}};
    return d.prepare(sql);
  },async batch(batch){
   if(batch.some(x=>x.sql==='fixture-dependency-error')) throw Error('fixture: D1 temporarily unavailable');
   return d.batch(batch);
  }};
  const result=await get({env:{TRAFFIC_DB:tracked},request:new Request(REVIEW_PREVIEW+'/admin/team-data?scope=reviews&view=pending')});
  assert.equal(result.status,200);
  const view=await result.json();
  assert.equal(view.items.find(item=>item.id==='ig-reply-99991')?.actionable,true);
  const blocked=view.held.find(item=>item.id==='read-queue-link');
  assert.equal(blocked?.actionable,false);
  assert.equal(blocked?.liveEvidence.handle,'');
  assert.match(blocked?.liveEvidence.reason,/Não foi possível ler o vínculo/);
  assert.ok(!statements.some(sql=>/^(CREATE|ALTER|INSERT|UPDATE|DELETE)\b/i.test(sql)));
 }finally{d.close();}
});

test('controle Preview pausa novas verificações sem alterar histórico, regras existentes nem operação manual', async (t) => {
 const { onRequestGet: read, onRequestPost: change } = await import('../functions/admin/automatic-prices.js');
 const { onRequestGet: syncList, onRequestPost: syncBatch } = await import('../functions/api/sync-prices.js');
 const { automaticPricesEnabled, scheduledPricesAllowed, PRICE_CONTROL_PREVIEW: preview } = await import('../lib/automatic-price-control.js');
 const { tickLiveReviews } = await import('../lib/review-live-gate.js');
 const { refreshSingleReview } = await import('../lib/review-live-gate.js');
 const { scheduledErp } = await import('../lib/erp-orchestrator.js');
 const { onRequestGet: offersPage } = await import('../functions/admin/ofertas.js');
 const database = db();
 t.after(()=>database.close());
 const env={TRAFFIC_DB:database,MELI_OAUTH_ORIGIN:preview,SYNC_PRICE_KEY:'test-only',ADMIN_PASSWORD:'a'.repeat(40),MELI_EXPECTED_USER_ID:'12345',MELI_CLIENT_ID:'123',MELI_CLIENT_SECRET:'fixture',MELI_TOKEN_KEY:'A'.repeat(43)};
 const request=new Request(preview+'/admin/automatic-prices');
 const privateRequest=new Request(request.url,{headers:{Accept:'application/json'}});
 const post=(data,origin=preview,url=request.url)=>new Request(url,{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify(data)});
 const collector=(method='GET',mode='')=>new Request(preview+'/api/sync-prices',{method,headers:{'x-sync-key':'test-only',...(mode?{'x-price-sync-mode':mode}:{})},body:method==='POST'?JSON.stringify({items:[]}):undefined});
 const fixture=await liveFixture(t,env,'redmi-buds-6-play');
 const {initOAuth,saveOAuth}=await import('../lib/meli-oauth.js');
 await initOAuth(database);
 await saveOAuth(env,{access_token:'fixture',refresh_token:'fixture',expires:Date.now()+300000,user_id:'12345',scope:'read offline_access'});
 const { link, name, id } = fixture.product;
 await ensureOfferHistory(database);
 assert.equal(await recordPrice(database,fixture.product,{id:crypto.randomUUID(),amount:12345,referenceUrl:link}),true);
 const before=(await database.prepare('SELECT * FROM offer_price_history').all()).results;
 assert.equal(before.length,1);
 const priorRules=(await jobStatus(database)).rules;

 const access=await adminAuth({env,request:privateRequest,next:()=>read({env,request:privateRequest})});
 assert.equal(access.status,401);
 if (!crypto.subtle.timingSafeEqual) {
  Object.defineProperty(crypto.subtle,'timingSafeEqual',{value:(a,b)=>timingSafeEqual(Buffer.from(a),Buffer.from(b)),configurable:true});
  t.after(()=>{delete crypto.subtle.timingSafeEqual;});
 }
 const authHdr={Accept:'application/json',Authorization:'Basic '+btoa('admin:'+env.ADMIN_PASSWORD)};
 const validGet=new Request(request.url,{headers:authHdr});
 assert.deepEqual(await (await adminAuth({env,request:validGet,next:()=>read({env,request:validGet})})).json(),{enabled:true});

 assert.equal((await read({env,request:new Request('https://meccartplace.pages.dev/admin/automatic-prices')})).status,404);
 assert.equal((await change({env,request:post({enabled:false},'https://example.org')})).status,403);
 assert.equal((await change({env,request:post({enabled:'false'})})).status,400);
 assert.equal(await automaticPricesEnabled(database),true);
 assert.deepEqual(await (await change({env,request:post({enabled:false})})).json(),{enabled:false});
 assert.equal(await scheduledPricesAllowed({...env,MELI_OAUTH_ORIGIN:'https://meccartplace.pages.dev'}),true);
 assert.deepEqual((await jobStatus(database)).rules,priorRules);
 assert.equal(await runJob(env,'offers','scheduled'),false);
 assert.deepEqual(await scheduledErp(env),{paused:true});
 assert.deepEqual(await tickLiveReviews(env),{paused:true});
 assert.deepEqual(fixture.state.calls,[]);
 assert.deepEqual(await (await syncList({env,request:collector()})).json(),{products:[],paused:true});
 assert.equal((await syncBatch({env,request:collector('POST')})).status,409);
 assert.equal((await syncList({env,request:new Request(preview+'/api/sync-prices')})).status,401);
 assert.ok((await(await syncList({env,request:collector('GET','manual')})).json()).products.length>0);
 assert.deepEqual((await database.prepare('SELECT * FROM offer_price_history').all()).results,before);
 const proposed={id:'test-manual',kind:'social_creative',title:name,payload:{productId:id}};
 assert.equal((await refreshSingleReview(env,proposed,await readSite(database))).ready,true);
 assert.ok(fixture.state.calls.length>0);
 assert.deepEqual(await (await change({env,request:post({enabled:true})})).json(),{enabled:true});
 assert.ok((await(await syncList({env,request:collector()})).json()).products.length>0);
 assert.match(await offersPage({request:new Request(preview+'/admin/ofertas')}).text(), /id="automatic-price-control"/);
 assert.doesNotMatch(await offersPage({request:new Request('https://meccartplace.pages.dev/admin/ofertas')}).text(), /id="automatic-price-control"/);
});

import './local-ia.test.mjs';
test('published affiliate catalog hides other products without deleting IDs or changing fields',async()=>{
 const {alignPublishedCatalog,publishedProducts,publishedDetailPath,publishedImagePath}=await import('../assets/published-catalog.js');
 const old={revision:37,fields:structuredClone(initialSite.fields),products:structuredClone(initialSite.products)};
 const aligned=alignPublishedCatalog(old);
 assert.equal(aligned.revision,37);
 assert.deepEqual(aligned.fields,old.fields);
 assert.equal(aligned.products.length,5);
 assert.deepEqual(aligned.products.filter(x=>x.visible).map(x=>x.link),publishedProducts.map(x=>x.link));
 assert.equal(aligned.products.find(x=>x.id==='lattafa-asad').visible,false);
 assert.equal(old.products.find(x=>x.id==='lattafa-asad').visible,true);
 assert.ok(validSite(aligned));
 assert.deepEqual(alignPublishedCatalog(aligned),aligned);
 for(const p of aligned.products.filter(x=>x.visible)){assert.ok(publishedDetailPath(p.link));assert.ok(publishedImagePath(p.image));}
 assert.equal(publishedImagePath('/assets/product-pages/anything.jpg'),false);
 assert.equal(publishedDetailPath('https://meli.la/unknown'),null);
});
test('withdraw exact approved pending group without deleting history, and reject stale or untrusted requests',async()=>{
 const {REVIEW_PREVIEW}=await import('../lib/review-dedupe.js');
 const {onRequestGet:get,onRequestPost:post}=await import('../functions/admin/review-data.js');
 const d=db(),env={TRAFFIC_DB:d},path='/admin/review-data',now=Date.now()-5000;
 const payload={productId:'redmi-buds-6-play',link:'https://meli.la/2sUpm2o',amount:11391,caption:'Teste retirada',day:'2026-12-27'};
 const votes=JSON.stringify({ceo:{approve:true,reason:'Teste preservado'}});
 const put=(id,delta)=>d.prepare("INSERT INTO ai_proposals(id,kind,title,author_id,created_at,status,payload_json,votes_json,detail) VALUES(?,'campaign_draft','Teste de retirada','copywriter',?,'awaiting_review',?,?,?)").bind(id,now+delta,JSON.stringify(payload),votes,'Contexto anterior').run();
 const send=(body,origin=REVIEW_PREVIEW)=>post({env,request:new Request(REVIEW_PREVIEW+path,{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify(body)})});
 try{
  await ensureTeam(d);await put('withdraw-one',1);await put('withdraw-two',2);
  const pending=await (await get({env,request:new Request(REVIEW_PREVIEW+path+'?view=pending')})).json();
  const item=[...pending.items,...pending.held].find(x=>x.id==='withdraw-one'||x.id==='withdraw-two');
  assert.ok(item?.reviewFingerprint);
  const body={action:'withdraw',id:item.id,expectedTitle:item.title,expectedStatus:item.status,createdAt:item.created_at,reviewFingerprint:item.reviewFingerprint};
  assert.equal((await send(body,'https://untrusted.example')).status,403);
  assert.equal((await send({...body,expectedTitle:'mudou'})).status,409);
  assert.equal((await send({...body,reviewFingerprint:'0'.repeat(64)})).status,409);
  const response=await send(body);assert.equal(response.status,200,await response.clone().text());assert.equal((await response.json()).status,'archived');
  const rows=(await d.prepare("SELECT id,status,votes_json,detail FROM ai_proposals WHERE id LIKE 'withdraw-%' ORDER BY id").all()).results;
  assert.equal(rows.length,2);for(const x of rows){assert.equal(x.status,'archived');assert.equal(x.votes_json,votes);assert.match(x.detail,/Contexto anterior/);}
  const next=await (await get({env,request:new Request(REVIEW_PREVIEW+path+'?view=pending')})).json();
  assert.equal([...next.items,...next.held].some(x=>x.id.startsWith('withdraw-')),false);
  assert.equal((await send(body)).status,409);
  const history=await (await get({env,request:new Request(REVIEW_PREVIEW+path+'?view=history')})).json();
  assert.ok(history.items.some(x=>x.status==='archived'&&x.id.startsWith('withdraw-')));
 }finally{d.close();}
});
test('social metrics preserve missing values, source and dates, reject invalid and duplicate snapshots',async()=>{
 const {normalizeSnapshot,saveSocialMetrics,readSocialMetrics}=await import('../lib/social-metrics.js');
 const {onRequestPost:post,onRequestGet:get}=await import('../functions/admin/social-metrics-data.js');
 const d=db(),now=Date.parse('2026-12-27T12:00:00Z'),origin='https://feature-control-theme.meccartplace.pages.dev';
 const row={network:'instagram',start:'2026-12-20',end:'2026-12-26',captured:'2026-12-27',metrics:{views:42,clicks:0,retained:0}};
 try{
 assert.equal((await readSocialMetrics(d)).snapshots.length,0);
 assert.equal(normalizeSnapshot({...row,metrics:{views:null}},now),null);
 assert.equal(normalizeSnapshot({...row,metrics:{views:4.5}},now),null);
 assert.equal(normalizeSnapshot({...row,metrics:{continued:101}},now),null);
 assert.equal(normalizeSnapshot({...row,metrics:{followersNet:-2}},now).metrics.followersNet,-2);
 assert.equal(normalizeSnapshot({...row,start:'2026-02-30'},now),null);
 assert.equal(normalizeSnapshot({...row,network:'unknown'},now),null);
 assert.equal(normalizeSnapshot({...row,captured:'2027-01-01'},now),null);
 assert.equal(normalizeSnapshot({...row,metrics:{notKnown:0}},now),null);
 assert.deepEqual(await saveSocialMetrics(d,[row],now),{inserted:1,received:1});
 assert.deepEqual(await saveSocialMetrics(d,[row],now+1),{inserted:0,received:1});
 const snapshot=(await readSocialMetrics(d)).snapshots[0];
 assert.equal(snapshot.metrics.clicks,0);assert.equal(Object.hasOwn(snapshot.metrics,'reach'),false);
 assert.equal(snapshot.source,'Meta Business Suite');assert.equal(snapshot.start,row.start);assert.equal(snapshot.end,row.end);
 const send=(body,host=origin)=>post({env:{TRAFFIC_DB:d},request:new Request(origin+'/admin/social-metrics-data',{method:'POST',headers:{Origin:host,'Content-Type':'application/json'},body:JSON.stringify(body)})});
 assert.equal((await send({action:'import',rows:[row]},'https://untrusted.example')).status,403);
 assert.equal((await send({action:'import',rows:[{...row,metrics:{views:-1}}]})).status,400);
 const result=await get({env:{TRAFFIC_DB:d}});assert.equal(result.status,200);assert.equal(result.headers.get('Cache-Control'),'no-store');
 assert.equal((await result.json()).snapshots.length,1);
 }finally{d.close()}
});

const v4Origin = 'https://feature-control-theme.meccartplace.pages.dev';
function v4Post(path, body, headers={}) {
 return new Request(v4Origin+'/admin/'+path,{method:'POST',
  headers:{Origin:v4Origin,'Content-Type':'application/json',...headers},body:JSON.stringify(body)});
}
async function v4Session(t, env) {
 if(!crypto.subtle.timingSafeEqual){
  Object.defineProperty(crypto.subtle,'timingSafeEqual',{configurable:true,value:(a,b)=>timingSafeEqual(Buffer.from(a),Buffer.from(b))});
  t.after(()=>{delete crypto.subtle.timingSafeEqual});
 }
 env.ADMIN_PASSWORD=crypto.randomUUID();
 const login=await adminAuth({env,data:{},request:new Request(v4Origin+'/admin/login',{
  method:'POST',headers:{Origin:v4Origin},body:new URLSearchParams({password:env.ADMIN_PASSWORD})})});
 assert.equal(login.status,303);
 return login.headers.get('Set-Cookie').split(';')[0];
}
async function approveCatalogFixture(t,env,id) {
 const cookie=await v4Session(t,env),data={};
 const revision=(await readSite(env.TRAFFIC_DB)).revision;
 const request=v4Post('review-data',{id,approve:true,revision},{Cookie:cookie});
 let result;
 await adminAuth({request,env,data,next:async()=>{
  result=await reviewAgentUpdate(env,id,true,{expectedRevision:revision,catalogGrant:data.catalogGrant});
  return Response.json({result});
 }});
 return result;
}

test('V4: manual Sofia, all agents, simultaneous councils and scheduled Worker preserve reviewed and terminal items',async t=>{
 const {onRequestPost:team}=await import('../functions/admin/team-data.js');
 const {tickTeam}=await import('../lib/ai-team.js');
 const d=db(),env={TRAFFIC_DB:d,MELI_OAUTH_ORIGIN:v4Origin,AI_TEAM_SCHEDULED:'1'};
 t.mock.method(globalThis,'fetch',async()=>new Response(null,{status:503}));
 try{
  await ensureTeam(d);
  const before=await readSite(d);
  const rows=async()=> (await d.prepare("SELECT id,status,payload_json FROM ai_proposals WHERE id LIKE 'legacy-%' ORDER BY id").all()).results;
  for(const status of ['reviewed','vetoed','rejected']){
   await d.prepare("INSERT INTO ai_proposals(id,created_at,author_id,kind,title,payload_json,status) VALUES(?,1,'siteeditor','update_image','Legado',?,?)")
    .bind('legacy-'+status,JSON.stringify({target:'banner',imageUrl:initialSite.fields.featuredImage}),status).run();
  }
  const saved=await rows();
  const check=async()=>{assert.deepEqual(await rows(),saved);assert.deepEqual(await readSite(d),before)};
  const run=async body=>team({env,request:v4Post('team-data?scope=council',body)});
  const convene={action:'agent_task',id:'siteeditor',task:'convene_council'};
  for(const body of [convene,{action:'run',id:'siteeditor'},{action:'run',id:'all'}]){
   assert.equal((await run({...body,approve:true,catalogGrant:{}})).status,403);
   assert.equal((await run(body)).status,200);
   await check();
  }
  const responses=await Promise.all([run(convene),run(convene)]);
  for(const response of responses)assert.equal(response.status,200);
  await check();
  await d.prepare("UPDATE ai_agents SET enabled=(id='siteeditor'),last_run=0").run();
  await tickTeam(env);
  await check();
 }finally{d.close()}
});

test('V4: only a server session can authorize one proposal at the displayed revision',async t=>{
 const {onRequestPost:post}=await import('../functions/admin/review-data.js');
 const {reviewRepresentative}=await import('../lib/review-preview.js');
 const d=db(),env={TRAFFIC_DB:d};
 try{
  await ensureTeam(d);
  for(const id of ['one','two']){
   await d.prepare("INSERT INTO ai_proposals(id,created_at,author_id,kind,title,payload_json,status) VALUES(?,1,'siteeditor','update_image',?,?,'awaiting_review')")
    .bind(id,id,JSON.stringify({target:id==='one'?'banner':'featuredImage',imageUrl:initialSite.fields.featuredImage})).run();
   await d.prepare("INSERT INTO ai_executive_decisions VALUES(?,'support','OK','OK','{}',1)").bind(id).run();
  }
  const cookie=await v4Session(t,env);
  const item=await reviewRepresentative(d,'one');
  const body={id:'one',approve:true,revision:0,reviewFingerprint:item.reviewFingerprint};
  const send=(headers,fields=body)=>{
   const data={},request=v4Post('review-data',fields,headers);
   return adminAuth({request,env,data,next:()=>post({request,env,data})});
  };
  assert.equal((await send({Cookie:'mc_admin_session=invalid'})).status,401);
  assert.equal((await send({Authorization:'Basic '+btoa('admin:'+env.ADMIN_PASSWORD)},{...body,catalogGrant:{},actor:'admin'})).status,403);
  assert.equal((await send({Cookie:cookie},{...body,revision:undefined})).status,403);
  assert.equal((await send({Cookie:cookie},{...body,revision:2})).status,409);
  const deny=(id,grant)=>assert.rejects(reviewAgentUpdate(env,id,true,{catalogGrant:grant}),/confirmação administrativa/);
  await deny('one',{id:'one',revision:0,approved:true});
  const data={};
  await adminAuth({request:v4Post('review-data',body,{Cookie:cookie}),env,data,next:()=>Response.json({})});
  assert.ok(data.catalogGrant);
  await deny('two',data.catalogGrant);
  await deny('one',data.catalogGrant);
  assert.equal((await readSite(d)).revision,0);
  const answer=await send({Cookie:cookie});
  assert.equal(answer.status,200,await answer.text());
  assert.equal((await readSite(d)).revision,1);
  assert.equal((await send({Cookie:cookie})).status,409);
  assert.equal((await readSite(d)).revision,1);
  assert.equal((await d.prepare("SELECT status FROM ai_proposals WHERE id='two'").first()).status,'awaiting_review');
 }finally{d.close()}
});
