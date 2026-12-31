/* Local real Pages handlers, ephemeral D1; no network, affiliate click or telemetry. */
import assert from 'node:assert/strict';
import {readFileSync,readdirSync,mkdirSync} from 'node:fs';
import {resolve,relative,extname} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createRequire} from 'node:module';
import {createServer} from 'node:http';
import {initialSite} from '../lib/defaults.js';
import {alignPublishedCatalog} from '../assets/published-catalog.js';
const root=resolve(import.meta.dirname,'..'), req=createRequire(import.meta.url);
const {Miniflare,convertV4MiniflareOptions}=req(process.env.MINIFLARE_MODULE||'miniflare');
const {chromium}=await import(pathToFileURL(process.env.PW_CORE).href);
const evidence=process.env.GUIDE_EVIDENCE_DIR;
if(evidence)mkdirSync(evidence,{recursive:true});
const productionFixture=process.env.GUIDE_PRODUCTION_FIXTURE==='1';
const originPreview=productionFixture?'https://meccartplace.pages.dev':'https://feature-control-theme.meccartplace.pages.dev';
const js=`
import {onRequestGet as home} from './functions/index.js';
import {onRequestGet as guide} from './functions/guia.js';
import {onRequest as middleware} from './functions/_middleware.js';
export default {async fetch(request,env){
 const path=new URL(request.url).pathname;
 if(path==='/api/traffic')return new Response(null,{status:204});
 if(path==='/api/offers')return Response.json({offers:{},verdicts:{},radar:{}});
 return middleware({request,env,next:()=>path==='/'?home({request,env}):path==='/guia'?guide({request,env}):new Response('not found',{status:404})});
}};
`;
const modules=[{type:'ESModule',path:resolve(root,'__guide-fixture.mjs'),contents:js}];
function gather(dir){for(const d of readdirSync(resolve(root,dir),{withFileTypes:true})){const name=dir+'/'+d.name;if(d.isDirectory())gather(name);else if(/\.(js|mjs)$/.test(name))modules.push({type:'ESModule',path:resolve(root,name),contents:readFileSync(resolve(root,name),'utf8')});}}
for(const d of ['lib','assets','functions'])gather(d);
const outbound=[],requests=[];
const mime={'.html':'text/html','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.jpg':'image/jpeg','.webp':'image/webp','.png':'image/png'};
const csp=readFileSync(resolve(root,'_headers'),'utf8').match(/^  Content-Security-Policy: (.+)$/m)[1].trim();
async function asset(request){
 const path=new URL(request.url).pathname,file=resolve(root,path==='/'?'index.html':'.'+path);const rel=relative(root,file);
 if(rel.startsWith('..')||!(path==='/'||path.startsWith('/assets/'))||!mime[extname(file)])return new Response('not found',{status:404});
 requests.push(path);try{return new Response(readFileSync(file),{headers:{'Content-Type':mime[extname(file)],'Content-Security-Policy':csp}})}catch{return new Response('not found',{status:404})}
}
const mf=new Miniflare(convertV4MiniflareOptions({workers:[{name:'guide-fixture',compatibilityDate:'2025-01-01',modules,modulesRoot:root,d1Databases:{TRAFFIC_DB:'fixture-guide'},serviceBindings:{ASSETS:asset},outboundService:async r=>{outbound.push(r.url);return new Response('blocked',{status:403})}}],d1Persist:false}));
let server,browser;
try{
 const db=await mf.getD1Database('TRAFFIC_DB');
 await db.exec('CREATE TABLE site_versions (revision INTEGER PRIMARY KEY, content TEXT NOT NULL); CREATE TABLE traffic (minute INTEGER,event TEXT,total INTEGER);');
 await db.prepare('INSERT INTO site_versions VALUES (?,?)').bind(40,JSON.stringify(alignPublishedCatalog(initialSite))).run();
 server=createServer(async(request,response)=>{try{
  if(request.method!=='GET'){response.writeHead(204).end();return;}
  const u=new URL(request.url,originPreview);const r=u.pathname.startsWith('/assets/')?await asset(new Request(u)):await mf.dispatchFetch(u.href);
  const headers=Object.fromEntries(r.headers.entries());delete headers['content-length'];delete headers['content-encoding'];response.writeHead(r.status,headers);response.end(Buffer.from(await r.arrayBuffer()));
 }catch(error){response.writeHead(500).end(String(error));}});
 await new Promise(ok=>server.listen(0,'127.0.0.1',ok));const origin='http://127.0.0.1:'+server.address().port;
 browser=await chromium.launch({executablePath:process.env.EDGE_EXE,headless:true,args:['--disable-gpu']});
 const blocked=[],errors=[],metrics=[];const path='/guia?slug=redmi-buds-6-play-vale-a-pena-onibus-trabalho&src=ig_reels';
 for(const viewport of [{width:390,height:844},{width:1280,height:900}]){
  const page=await browser.newPage({viewport,reducedMotion:'reduce'});
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',route=>{const url=new URL(route.request().url());if(url.origin===origin)return route.continue();blocked.push(url.origin);return route.abort();});
  const r=await page.goto(origin+path,{waitUntil:'load'});assert.equal(r.status(),200);if(productionFixture)assert.equal(r.headers()['x-robots-tag'],undefined);else assert.match(r.headers()['x-robots-tag'],/noindex/);
  await page.waitForFunction(()=>[...document.styleSheets].some(s=>s.href?.endsWith('/assets/editorial-guide.css')));
  assert.equal(await page.locator('.verdict + .offer-quick').count(),1);
  const buttons=page.locator('article .offer .btn');assert.equal(await buttons.count(),2);
  for(const a of await buttons.all()){assert.equal(await a.getAttribute('href'),'https://meli.la/1Fj9gQk');assert.equal(await a.getAttribute('rel'),'sponsored nofollow noopener');assert.equal((await a.boundingBox()).height,48);}
  const quick=await buttons.first().boundingBox();assert.ok(quick.y+quick.height<=viewport.height-58);if(viewport.width===390)assert.ok(quick.y<=632,JSON.stringify(quick));
  assert.equal(await page.locator('article .offer .btn + p').count(),2);
  assert.equal(await page.locator('article img, [data-redmi-photos]:not([hidden])').count(),0);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  const computed=await buttons.first().evaluate(a=>({background:getComputedStyle(a).backgroundColor,color:getComputedStyle(a).color,font:getComputedStyle(a).fontFamily}));
  assert.equal(computed.background,'rgb(214, 182, 107)');assert.equal(computed.color,'rgb(23, 23, 25)');
  assert.equal(await page.locator('header .logo img').evaluate(e=>e.complete&&e.naturalWidth>0),true);
  if(evidence){await page.screenshot({path:resolve(evidence,'guide-after-'+viewport.width+'.png')});await page.locator('table').scrollIntoViewIfNeeded();await page.screenshot({path:resolve(evidence,'guide-table-'+viewport.width+'.png')});await page.evaluate(()=>scrollTo(0,0));}
  if(viewport.width===390){
   assert.equal(await page.locator('.mobile-catalog-nav').isVisible(),true);
   await page.locator('#menuToggle').click();assert.equal(await page.locator('#menuToggle').getAttribute('aria-expanded'),'true');await page.keyboard.press('Escape');assert.equal(await page.locator('#menuToggle').getAttribute('aria-expanded'),'false');
   await page.locator('.mobile-catalog-nav a').last().click();await page.waitForURL(/#catalog-salvos$/);await page.waitForFunction(()=>document.querySelector('#catalog-saved')?.getAttribute('aria-pressed')==='true');
   await page.goto(origin+path,{waitUntil:'load'});await page.locator('.header-search').click();await page.waitForURL(/#catalog-busca$/);await page.waitForFunction(()=>document.activeElement?.id==='catalog-search');
  }else assert.equal(await page.locator('.mobile-catalog-nav').isVisible(),false);
  metrics.push({viewport,quick,computed});await page.close();
 }
 assert.deepEqual(outbound,[]);assert.deepEqual(errors,[]);assert.equal(requests.filter(x=>/\/assets\/produtos\/.*\.webp$/.test(x)).length,0);
 console.log('PASS real handler + temporary D1',JSON.stringify(metrics),'external origins blocked',JSON.stringify([...new Set(blocked)]),'worker outbound 0; no affiliate clicks');
}finally{if(browser)await browser.close();if(server)await new Promise(ok=>server.close(ok));await mf.dispose();}