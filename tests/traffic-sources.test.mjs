import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {trafficContext,internalTrafficHref,trafficPayload,parseTraffic,trafficSources,supportedAffiliateUrl} from '../assets/traffic-source.js';
import {writeTraffic,sourceSummary} from '../lib/traffic-source.js';
import {onRequestPost as beacon} from '../functions/api/traffic.js';
import {onRequestGet as admin} from '../functions/admin/traffic.js';
import {onRequestGet as bio} from '../functions/links.js';
import {onRequestGet as guide} from '../functions/guia.js';
import {handleRedirect} from '../functions/ir.js';
import {publicPath} from '../functions/_middleware.js';
import {whatsappRedirectUrl,resolveWhatsappRedirect,trackedWhatsappCaption} from '../lib/traffic-redirect.js';
import {ensureMarketing} from '../lib/marketing.js';
const base='https://feature-control-theme.meccartplace.pages.dev',pid='redmi-buds-6-play',cid='c-'+'b'.repeat(24);
const SQL='infra/002-traffic-sources-preview.sql';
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
test('WhatsApp resolver: no open redirect, no link preview count, exact version and destination, fallback POST',async t=>{
 const {sql,env}=db(t),id='og-test',version='a'.repeat(64),packet={caption:'Publicidade',url:root,productId:pid,campaignId:cid};
 const tracked=await whatsappRedirectUrl(base,'review',id,version,packet);
 assert.ok(publicPath('/ir'));
 assert.match(tracked,/src=whatsapp/);assert.equal(new URL(tracked).searchParams.has('url'),false);
 assert.equal(trackedWhatsappCaption('Confira '+root,root,tracked),'Confira '+tracked);
 assert.equal(await whatsappRedirectUrl(base,'review',id,version,{...packet,url:'https://evil.test/'}),null);
 let selected=packet,reads=0;
 const resolve=(db,input)=>resolveWhatsappRedirect(db,input,{review:async()=>{reads++;return selected;}});
 const bot=await handleRedirect({request:new Request(tracked),env},{resolve});
 assert.equal(bot.status,200);assert.match(await bot.text(),/Ver oferta/);assert.equal(reads,0);
 assert.equal(sql.prepare('SELECT COUNT(*) AS n FROM traffic').get().n,0);
 const navHeaders={'Sec-Fetch-Mode':'navigate','Sec-Fetch-Dest':'document','Sec-Fetch-User':'?1'};
 const visit=()=>handleRedirect({request:new Request(tracked,{headers:navHeaders}),env},{resolve});
 let res=await visit();
 assert.equal(res.status,303);assert.equal(res.headers.get('Location'),root);
 assert.equal(sql.prepare('SELECT total FROM traffic_by_source WHERE src=?').get('whatsapp').total,1);
 const pref=await handleRedirect({request:new Request(tracked,{headers:{...navHeaders,'Sec-Purpose':'prefetch'}}),env},{resolve});
 assert.equal(pref.status,200);
 assert.equal(sql.prepare('SELECT total FROM traffic_by_source WHERE src=?').get('whatsapp').total,1);
 selected={...packet,url:'https://meli.la/Other'};
 assert.equal((await visit()).status,409);
 selected=packet;
 res=await handleRedirect({request:new Request(tracked,{method:'POST',headers:{Origin:base,'Content-Type':'application/x-www-form-urlencoded'},body:''}),env},{resolve});
 assert.equal(res.status,303);assert.equal(res.headers.get('Location'),root);
 assert.equal(sql.prepare('SELECT total FROM traffic_by_source WHERE src=?').get('whatsapp').total,2);
 assert.equal((await handleRedirect({request:new Request(tracked+'&url=https://evil.test'),env},{resolve})).status,400);
 assert.equal((await handleRedirect({request:new Request(tracked,{method:'POST',headers:{Origin:'https://evil.test','Content-Type':'application/x-www-form-urlencoded'},body:''}),env},{resolve})).status,403);
 assert.equal((await handleRedirect({request:new Request(tracked.replace(base,'https://meccartplace.pages.dev')),env},{resolve})).status,404);
 assert.equal((await handleRedirect({request:new Request(tracked,{headers:navHeaders}),env},{resolve,write:async()=>{throw Error('D1 temporarily unavailable');}})).headers.get('Location'),root);
});
