import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {trafficContext,internalTrafficHref,trafficPayload,parseTraffic,trafficSources,supportedAffiliateUrl} from '../assets/traffic-source.js';
import {writeTraffic,sourceSummary,sourceCharts} from '../lib/traffic-source.js';
import {onRequestPost as beacon} from '../functions/api/traffic.js';
import {onRequestGet as admin} from '../functions/admin/traffic.js';
import {onRequestGet as bio} from '../functions/links.js';
import {onRequestGet as guide} from '../functions/guia.js';
import {handleRedirect} from '../functions/ir.js';
import {publicPath} from '../functions/_middleware.js';
import {whatsappRedirectUrl,trackedWhatsappCaption} from '../lib/traffic-redirect.js';
import {ensureMarketing} from '../lib/marketing.js';
const base='https://feature-control-theme.meccartplace.pages.dev',pid='redmi-buds-6-play',cid='c-'+'b'.repeat(24);
const SQL='infra/002-traffic-sources-production.sql';
const root='https://meli.la/ExactTest';
const fixtures=[{id:pid,name:'Redmi',visible:true,link:root},{id:'lattafa-asad',name:'Asad',visible:true,link:'https://www.magazineluiza.com.br/produto/teste?partner_id=1'},{id:'lattafa-yara',name:'Yara',visible:false,link:'https://meli.la/hidden'}];
function db(t,{migrate=true}={}){
 const sql=new DatabaseSync(':memory:');t.after(()=>sql.close());
 sql.exec(readFileSync('infra/001-foundation.sql','utf8'));
 if(migrate)sql.exec(readFileSync(SQL,'utf8'));
 sql.prepare('INSERT INTO site_versions VALUES(?,?)').run(1,JSON.stringify({fields:{},products:fixtures}));
 class Statement{
  constructor(query,args=[]){this.query=query;this.args=args;}
  bind(...args){return new Statement(this.query,args);}
  async first(){return sql.prepare(this.query).get(...this.args)||null;}
  async all(){return {results:sql.prepare(this.query).all(...this.args)};}
  async run(){return {meta:{changes:Number(sql.prepare(this.query).run(...this.args).changes)}};}
 }
 const env={TRAFFIC_DB:{prepare:q=>new Statement(q),async batch(stmts){
  sql.exec('BEGIN');try{
   const out=[];for(const s of stmts)out.push(/^\s*SELECT\b/i.test(s.query)?await s.all():await s.run());
   sql.exec('COMMIT');return out;
  }catch(e){sql.exec('ROLLBACK');throw e;}
 }}};
 return {sql,env,d:env.TRAFFIC_DB};
}
function eventRequest(payload,headers={}){
 return new Request(base+'/api/traffic',{method:'POST',headers:{Origin:base,'Sec-Fetch-Site':'same-origin','Content-Length':String(Buffer.byteLength(payload)),...headers},body:payload});
}
test('atribuição de 30 dias inclui eventos antigos sem alterar a janela de 7 dias',async t=>{
 const {env,d}=db(t),now=Date.now();
 await writeTraffic(d,pid,{src:'ig_reels',now});
 await writeTraffic(d,pid,{src:'whatsapp',now:now-10*86400000});
 await writeTraffic(d,pid,{src:'bio',now:now-31*86400000});
 const seven=await sourceSummary(d,now),thirty=await sourceSummary(d,now,30);
 assert.equal(seven.total,1);assert.equal(thirty.total,2);
 assert.equal(thirty.channels.find(x=>x.src==='whatsapp').clicks,1);
 assert.equal(thirty.channels.find(x=>x.src==='bio').clicks,0);
 const response=await admin({request:new Request(base+'/admin/traffic?sources=30'),env});
 assert.equal((await response.json()).total,2);
 await assert.rejects(sourceSummary(d,now,90),RangeError);
});
test('gráficos diários e ranking reconciliam atribuição sem contar visualizações',async t=>{
 const {sql,d}=db(t),now=Date.now();
 await writeTraffic(d,pid,{src:'ig_reels',now});
 await writeTraffic(d,pid,{src:'bio',now:now-2*86400000});
 sql.prepare('UPDATE traffic SET total=total+3 WHERE minute=? AND event=?').run(Math.floor(now/60000),pid);
 await writeTraffic(d,'view',{src:'bio',now});
 const chart=await sourceCharts(d,now,7);
 assert.equal(chart.status,'available');
 assert.equal(chart.daily.reduce((n,x)=>n+x.clicks,0),5);
 assert.equal(chart.daily.reduce((n,x)=>n+x.attributed,0),2);
 assert.equal(chart.daily.reduce((n,x)=>n+x.unattributed,0),3);
 assert.deepEqual(chart.products,[{id:pid,clicks:5}]);
 await assert.rejects(sourceCharts(d,now,90),RangeError);
});
test('source allowlist, explicit priority, legacy UTM and campaign remain independent',()=>{
 for(const src of trafficSources){
  const c=trafficContext(base+'/links?src='+src+'&mc_campaign='+cid+'&utm_source=instagram');
  assert.equal(c.src,src);assert.equal(c.campaign,cid);
  assert.deepEqual(parseTraffic(trafficPayload(pid,c)),{event:pid,campaign:cid,utm:'',src});
 }
 assert.equal(trafficContext(base+'/links?utm_source=instagram').src,'bio');
 assert.equal(trafficContext(base+'/guia').src,'guia');
 assert.equal(trafficContext(base+'/').src,'vitrine');
 assert.equal(trafficContext(base+'/produto/redmi-buds-6-play').src,'direto');
 assert.equal(trafficContext(base+'/?utm_source=instagram&utm_medium=story').src,'ig_stories');
 assert.equal(trafficContext(base+'/?utm_source=facebook').src,null);
 assert.equal(parseTraffic(pid+'|utm_whatsapp').src,'whatsapp');
 assert.equal(parseTraffic(pid+'|'+cid).src,null);
 for(const input of ['view||src_evil',pid+'|evil',pid+'||src_whatsapp|extra','view||','',pid+'|'+cid+'|src_bad'])assert.equal(parseTraffic(input),null);
 const href=internalTrafficHref('/produto/redmi-buds-6-play#oferta',base+'/links?src=ig_reels&mc_campaign='+cid);
 const target=new URL(href,base);
 assert.equal(target.searchParams.get('src'),'ig_reels');assert.equal(target.searchParams.get('mc_campaign'),cid);assert.equal(target.hash,'#oferta');
 assert.equal(internalTrafficHref(root,base+'/?src=whatsapp'),root);
 assert.equal(internalTrafficHref('mailto:test@example.invalid',base+'/?src=bio'),'mailto:test@example.invalid');
 assert.equal(supportedAffiliateUrl('https://meli.la.evil.test/abc'),false);
 assert.equal(supportedAffiliateUrl('https://www.magazineluiza.com.br/p/test?partner_id=1'),true);
});
test('migration is additive and idempotent; fallback records exactly one legacy event',async t=>{
 const {sql,env,d}=db(t,{migrate:false}),minute=Math.floor(Date.now()/60000);
 sql.prepare('INSERT INTO traffic VALUES(?,?,?)').run(minute,pid,4);
 const payload=trafficPayload(pid,{src:'whatsapp'});
 assert.equal((await beacon({request:eventRequest(payload),env})).status,204);
 assert.equal(sql.prepare('SELECT SUM(total) AS n FROM traffic').get().n,5);
 let summary=await sourceSummary(d);
 assert.equal(summary.status,'migration_pending');assert.equal(summary.attributed,null);
 sql.exec(readFileSync(SQL,'utf8'));sql.exec(readFileSync(SQL,'utf8'));
 assert.equal((await beacon({request:eventRequest(payload),env})).status,204);
 assert.equal(sql.prepare('SELECT SUM(total) AS n FROM traffic').get().n,6);
 assert.equal(sql.prepare('SELECT SUM(total) AS n FROM traffic_by_source').get().n,1);
 summary=await sourceSummary(d);
 assert.equal(summary.status,'available');assert.equal(summary.unattributed,5);
 assert.equal(summary.channels.find(x=>x.src==='whatsapp').clicks,1);
 // A non-schema failure must not retry the baseline insert.
 sql.exec("CREATE TRIGGER fail_src BEFORE INSERT ON traffic_by_source BEGIN SELECT RAISE(ABORT,'disk-like failure');END");
 assert.equal((await beacon({request:eventRequest(payload),env})).status,503);
 assert.equal(sql.prepare('SELECT SUM(total) AS n FROM traffic').get().n,6);
});
test('campaign and source count each once; unauthorized, QA, hidden product rejected; legacy periods preserved',async t=>{
 const {sql,env,d}=db(t);
 await ensureMarketing(d);
 sql.prepare('INSERT INTO marketing_campaigns VALUES (?,?,?,?,?,?,?,?,?,?,?)').run(cid,'Campanha','instagram','social','active','2026-12-28','',pid,1,1,1);
 const hit=trafficPayload(pid,{campaign:cid,src:'ig_reels'});
 assert.equal((await beacon({request:eventRequest(hit),env})).status,204);
 assert.equal((await beacon({request:eventRequest(trafficPayload('view',{campaign:cid,src:'ig_reels'})),env})).status,204);
 assert.equal((await beacon({request:eventRequest('lattafa-yara||src_bio'),env})).status,400);
 assert.equal((await beacon({request:eventRequest(hit,{Origin:'https://evil.test'}),env})).status,400);
 assert.equal((await beacon({request:eventRequest(pid+'|utm_qa|src_bio'),env})).status,204);
 assert.equal(sql.prepare('SELECT SUM(total) AS n FROM traffic').get().n,2);
 assert.equal(sql.prepare('SELECT SUM(total) AS n FROM marketing_metrics').get().n,2);
 const now=Date.now();
 await writeTraffic(d,'lattafa-asad',{src:'ig_reels',now});await writeTraffic(d,'lattafa-asad',{src:'ig_reels',now});
 await writeTraffic(d,pid,{src:'whatsapp',now:now-8*86400000});
 const summary=await (await admin({request:new Request(base+'/admin/traffic?sources=7'),env})).json();
 assert.equal(summary.total,3);assert.equal(summary.attributed,3);assert.equal(summary.unattributed,0);
 assert.deepEqual(summary.channels.find(x=>x.src==='ig_reels').topProducts,[{id:'lattafa-asad',clicks:2},{id:pid,clicks:1}]);
 for(const hours of [1,6,24]){
  const r=await admin({request:new Request(base+'/admin/traffic?hours='+hours),env});
  assert.equal(r.status,200);
  const data=await r.json();assert.equal(data.current.find(x=>x.event===pid).total,1);
 }
});
test('bio/guide render internal source and exact catalog destinations; three product pages link to the tracker',async t=>{
 const {sql,env}=db(t);
 const r=await bio({request:new Request(base+'/links?src=ig_stories&mc_campaign='+cid),env});
 const html=await r.text();
 assert.match(html,/src=ig_stories/);assert.match(html,/mc_campaign=/);assert.match(html,/traffic\.js/);
 assert.match(r.headers.get('Content-Security-Policy'),/script-src 'self'; connect-src 'self'/);
 sql.exec("CREATE TABLE seo_guides(id TEXT PRIMARY KEY,slug TEXT UNIQUE,title TEXT,summary TEXT,body_html TEXT,product_ids_json TEXT,faq_json TEXT,updated_at INTEGER)");
 sql.prepare('INSERT INTO seo_guides VALUES(?,?,?,?,?,?,?,?)').run('g','g','Guia','Resumo','<a href="/#redmi-buds-6-play">Oferta</a>',JSON.stringify(fixtures.map(x=>x.id)),'[]',1);
 const g=await guide({request:new Request(base+'/guia?slug=g&src=whatsapp'),env});
 const guideHtml=await g.text();assert.match(guideHtml,/src=whatsapp/);assert.match(guideHtml,/data-traffic-product="redmi-buds-6-play"/);
 assert.match(guideHtml,/partner_id=1/);assert.doesNotMatch(guideHtml,/https:\/\/meli.la\/hidden/);assert.match(guideHtml,/traffic\.js/);
 for(const slug of ['redmi-buds-6-play','apple-usbc-20w','samsung-windfree']){
  const product=readFileSync('produto/'+slug+'.html','utf8');
  assert.match(product,/src="\/assets\/traffic.js"/);
  assert.match(product,/data-traffic-product="[^"]+" href="https:\/\/meli.la\/[^"]+"/);
 }
 assert.equal((readFileSync('produto/redmi-buds-6-play.html','utf8').match(/data-traffic-product="redmi-buds-6-play"/g)||[]).length,2);
});
test('production WhatsApp is a read-only verified creative path; public clicks only write traffic',async t=>{
 const {sql,env,d}=db(t),origin='https://meccartplace.pages.dev',id='cr-test',version=123,now=Date.now();
 const {productionWhatsappHandoff}=await import('../lib/traffic-production-handoff.js');
 const {onRequestPost:prepare}=await import('../functions/admin/publication-handoff.js');
 const mediaId='a'.repeat(64),image='/media/'+mediaId+'.webp',product={...fixtures[0],image,category:'Audio',description:'Fone'};
 sql.prepare('UPDATE site_versions SET content=? WHERE revision=1').run(JSON.stringify({fields:{},products:[product,...fixtures.slice(1)]}));
 sql.exec("CREATE TABLE ai_creatives(id TEXT PRIMARY KEY,updated_at INTEGER,product_id TEXT,campaign_id TEXT,status TEXT,reel_script_json TEXT,price_label TEXT,price_verified_at INTEGER,image_url TEXT,caption TEXT,title TEXT)");
 sql.exec("CREATE TABLE ai_creative_approvals(creative_id TEXT PRIMARY KEY,version INTEGER)");
 sql.exec("CREATE TABLE media_library(id TEXT PRIMARY KEY)");
 sql.exec("CREATE TABLE offer_reference_checks(product_id TEXT,reference_url TEXT,result TEXT,checked_at INTEGER)");
 sql.prepare('INSERT INTO media_library VALUES(?)').run(mediaId);
 sql.prepare('INSERT INTO ai_creatives VALUES(?,?,?,?,?,?,?,?,?,?,?)').run(id,version,pid,cid,'approved',JSON.stringify({affiliateLink:root}),(149).toLocaleString('pt-BR',{style:'currency',currency:'BRL'}),now,image,'Publicidade. Link de afiliado: '+root,'Fone');
 sql.prepare('INSERT INTO ai_creative_approvals VALUES(?,?)').run(id,version);
 await ensureMarketing(d);
 sql.prepare('INSERT INTO marketing_campaigns VALUES (?,?,?,?,?,?,?,?,?,?,?)').run(cid,'Campanha','whatsapp','status','active','2026-12-28','Publicidade',pid,now,now,1);
 sql.prepare('UPDATE automation_state SET enabled=1,status=?,finished=?,offers=? WHERE id=1').run('ok',now,JSON.stringify({[pid]:{price:149,link:root}}));
 const readOnly={prepare(q){assert.match(q,/^\s*SELECT\b/i,'public resolver cannot mutate schema or records');return d.prepare(q);}};
 const request=(action='prepare_whatsapp',host=origin,headers={})=>new Request(host+'/admin/publication-handoff',{method:'POST',headers:{Origin:host,'Content-Type':'application/json',...headers},body:JSON.stringify({action,id,version,publicationApprovalActor:'admin-session:'+'a'.repeat(64)})});
 const actor={publicationApprovalActor:'admin-session:'+'a'.repeat(64)};
 const prepareCall=(data=actor,host=origin)=>prepare({env,request:request('prepare_whatsapp',host),data});
 assert.equal((await prepare({env,request:request()})).status,403,'body actor cannot substitute signed session');
 assert.equal((await prepareCall(actor,base)).status,403,'Preview release URL not promoted');
 assert.equal(await productionWhatsappHandoff(readOnly,id,version,origin,{now}),null,'missing proof schema fails without initialization');
 assert.equal((await prepareCall()).status,409);
 assert.equal(sql.prepare("SELECT 1 FROM sqlite_master WHERE name='affiliate_release_links'").get(),undefined);
 sql.exec('CREATE TABLE affiliate_release_links(scope TEXT,key TEXT,product_id TEXT,snapshot TEXT,link TEXT,listing TEXT,verified_at INTEGER,PRIMARY KEY(scope,key))');
 assert.equal(await productionWhatsappHandoff(readOnly,id,version,origin,{now}),null,'empty proof fails');
 assert.equal((await prepareCall()).status,409);
 const proof=()=>sql.prepare('INSERT OR REPLACE INTO affiliate_release_links VALUES(?,?,?,?,?,?,?)').run('catalog',pid,pid,JSON.stringify([product.name,product.category,product.description,product.link]),root,'https://produto.mercadolivre.com.br/MLB-123456789',now);
 proof();
 const packet=await productionWhatsappHandoff(readOnly,id,version,origin,{now});
 assert.equal(packet.url,root);
 assert.equal(packet.campaignId,cid);
 const response=await prepareCall();assert.equal(response.status,200,await response.clone().text());
 const {packet:prepared}=await response.json();
 const tracked=prepared.whatsappUrl;
 assert.ok(publicPath('/ir'));
 assert.equal(new URL(tracked).origin,origin);
 assert.equal(new URL(tracked).searchParams.get('src'),'whatsapp');
 assert.equal(new URL(tracked).searchParams.has('url'),false);
 assert.equal(trackedWhatsappCaption('Confira '+root,root,tracked),'Confira '+tracked);
 assert.equal(await whatsappRedirectUrl(origin,'creative',id,version,{...packet,url:'https://evil.test/'}),null);
 assert.equal(await whatsappRedirectUrl(origin,'review','og-test','a'.repeat(64),packet),null,'no experimental review path');
 const bot=await handleRedirect({request:new Request(tracked),env});
 assert.equal(bot.status,200);assert.match(await bot.text(),/Ver oferta/);
 assert.equal(sql.prepare('SELECT COUNT(*) AS n FROM traffic').get().n,0);
 const headers={'Sec-Fetch-Mode':'navigate','Sec-Fetch-Dest':'document','Sec-Fetch-User':'?1'};
 const visit=(url=tracked)=>handleRedirect({request:new Request(url,{headers}),env});
 let out=await visit();assert.equal(out.status,303);assert.equal(out.headers.get('Location'),root);
 assert.equal(sql.prepare("SELECT total FROM traffic_by_source WHERE src='whatsapp'").get().total,1);
 const pref=await handleRedirect({request:new Request(tracked,{headers:{...headers,'Sec-Purpose':'prefetch'}}),env});
 assert.equal(pref.status,200);
 assert.equal(sql.prepare("SELECT total FROM traffic_by_source WHERE src='whatsapp'").get().total,1);
 out=await handleRedirect({request:new Request(tracked,{method:'POST',headers:{Origin:origin,'Content-Type':'application/x-www-form-urlencoded'},body:''}),env});
 assert.equal(out.status,303);assert.equal(out.headers.get('Location'),root);
 assert.equal(sql.prepare("SELECT total FROM traffic_by_source WHERE src='whatsapp'").get().total,2);
 assert.equal((await visit(tracked+'&url=https://evil.test')).status,400);
 assert.equal((await visit(tracked.replace(origin,base))).status,404);
 assert.equal((await handleRedirect({request:new Request(tracked,{method:'POST',headers:{Origin:'https://evil.test','Content-Type':'application/x-www-form-urlencoded'},body:''}),env})).status,403);
 sql.prepare("UPDATE affiliate_release_links SET snapshot='old'").run();
 assert.equal((await visit()).status,409);
 proof();sql.prepare('UPDATE affiliate_release_links SET verified_at=?').run(now-31*86400000);
 assert.equal((await visit()).status,409);
 proof();sql.prepare('DELETE FROM affiliate_release_links').run();
 assert.equal((await visit()).status,409);
 proof();sql.prepare('UPDATE automation_state SET enabled=0').run();
 assert.equal((await visit()).status,409);
 sql.prepare('UPDATE automation_state SET enabled=1').run();
 sql.prepare('INSERT INTO offer_reference_checks VALUES(?,?,?,?)').run(pid,root,'changed',now);
 assert.equal((await visit()).status,409);
 sql.prepare('DELETE FROM offer_reference_checks').run();
 sql.prepare("UPDATE ai_creative_approvals SET version=?").run(version+1);
 assert.equal((await visit()).status,409);
 assert.equal(sql.prepare("SELECT SUM(total) AS total FROM traffic_by_source WHERE src='whatsapp'").get().total,2,'no rejected request creates a click');
 // Attribution storage failure cannot change the verified destination.
 sql.prepare("UPDATE ai_creative_approvals SET version=?").run(version);
 out=await handleRedirect({request:new Request(tracked,{headers}),env},{write:async()=>{throw Error('D1 failed');}});
 assert.equal(out.status,303);assert.equal(out.headers.get('Location'),root);
});
