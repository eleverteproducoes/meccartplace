// Offline browser exercise: every request is intercepted; no live data or affiliate destination is opened.
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE?pathToFileURL(process.env.PLAYWRIGHT_MODULE).href:'playwright');
import {onRequestGet as bio} from '../functions/links.js';
import {onRequestGet as guide} from '../functions/guia.js';
import {onRequestGet as homePanel} from '../functions/admin/index.js';
import {parseTraffic,trafficSources} from '../assets/traffic-source.js';
const base='https://feature-control-theme.meccartplace.pages.dev';
const pid='redmi-buds-6-play',img='/assets/product-pages/redmi-buds-6-play.jpg';
const products=[{id:pid,name:'Redmi (fixture)',category:'Áudio',visible:true,link:'https://meli.la/2sUpm2o',image:img}];
const env={TRAFFIC_DB:{prepare(query){return {bind(){return this},async first(){
 if(query.includes('site_versions'))return {revision:1,content:JSON.stringify({fields:{},products})};
 if(query.includes('SELECT * FROM seo_guides'))return {title:'Guia fixture',summary:'Guia',body_html:'<a href="/produto/redmi-buds-6-play">Conheça</a>',product_ids_json:JSON.stringify([pid]),faq_json:'[]'};
 return null;
 },async run(){return {}},async all(){return {results:[]}}};}}};
const browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{})});
const ctx=await browser.newContext({viewport:{width:360,height:800}});
const events=[],external=[];
const contentType=p=>p.endsWith('.js')?'text/javascript':p.endsWith('.css')?'text/css':p.endsWith('.html')?'text/html':p.endsWith('.svg')?'image/svg+xml':p.endsWith('.jpg')?'image/jpeg':'application/octet-stream';
async function send(route,response){await route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:Buffer.from(await response.arrayBuffer())});}
await ctx.route('**/*',async route=>{
 const url=new URL(route.request().url()),p=url.pathname;
 if(url.origin!==base){external.push(url.href);return route.fulfill({status:200,contentType:'text/html',body:'<p>Destino fictício interceptado</p>'});}
 if(p==='/api/traffic'){events.push(parseTraffic(route.request().postData()));return route.fulfill({status:204,body:''});}
 if(p==='/links')return send(route,await bio({request:new Request(url),env}));
 if(p==='/guia')return send(route,await guide({request:new Request(url),env}));
 if(p==='/admin-test'){
  const r=await homePanel({request:new Request(base+'/admin')});
  const html=await r.text();
  const section=html.match(/<section class="card panel" id="traffic-sources-panel"[\s\S]*?<\/section>/)?.[0];
  assert.ok(section);
  return route.fulfill({status:200,contentType:'text/html',body:'<!doctype html><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="/assets/traffic-sources-panel.css">'+section+'<script type="module" src="/assets/traffic-sources-panel.js"></script>'});
 }
 if(p==='/admin/traffic')return route.fulfill({json:{status:'available',total:7,attributed:3,unattributed:4,updatedAt:Date.now(),products,channels:trafficSources.map(src=>({src,clicks:src==='ig_reels'?3:0,topProducts:src==='ig_reels'?[{id:pid,clicks:3}]:[]}))}});
 if(p==='/'||p.startsWith('/produto/')||p.startsWith('/assets/')){
  const rel=p==='/'?'index.html':p.startsWith('/produto/')?p.slice(1)+'.html':p.slice(1),file=resolve(rel);
  if(existsSync(file))return route.fulfill({body:readFileSync(file),contentType:contentType(file)});
 }
 return route.fulfill({status:404,body:'Not found'});
});
const page=await ctx.newPage();
async function waitEvent(predicate){for(let i=0;i<50;i++){if(events.some(predicate))return;await page.waitForTimeout(100);}throw Error('Evento ausente: '+JSON.stringify(events));}
try{
 await page.goto(base+'/links?src=ig_reels');
 await waitEvent(x=>x?.event==='view'&&x.src==='ig_reels');
 const link=page.locator('a.card').first();
 assert.match(await link.getAttribute('href'),/src=ig_reels/);
 await link.click();await page.waitForURL(/src=ig_reels/);
 const viewCount=events.filter(x=>x?.event===pid).length;
 assert.equal(viewCount,0,'internal navigation must not count a product click');
 await page.goto(base+'/guia?slug=fixture&src=ig_stories');
 await waitEvent(x=>x?.event==='view'&&x.src==='ig_stories');
 await page.getByText('Conheça',{exact:true}).click();await page.waitForURL(/produto\/redmi-buds-6-play\?src=ig_stories/);
 const black=page.locator('a[data-traffic-product]').first(),white=page.locator('a[data-traffic-product]').last();
 assert.equal(await black.getAttribute('href'),'https://meli.la/2sUpm2o');
 assert.equal(await white.getAttribute('href'),'https://meli.la/2idUdme');
 const popup=ctx.waitForEvent('page');await white.click();const opened=await popup;await opened.waitForLoadState();await opened.close();
 await waitEvent(x=>x?.event===pid&&x.src==='ig_stories');
 assert.equal(events.filter(x=>x?.event===pid&&x.src==='ig_stories').length,1);
 assert.ok(external.includes('https://meli.la/2idUdme'));
 await page.goto(base+'/admin-test');
 await page.getByText('3 atribuídos de 7 cliques',{exact:false}).waitFor();
 await page.getByText('Redmi (fixture) · 3',{exact:true}).waitFor();
 for(const width of [360,1280]){
  await page.setViewportSize({width,height:800});
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+2),false);
 }
 console.log('Browser: entrada Bio, guia com CSP, continuidade até produto, clique branco único, painel a 360 e 1280 px.');
}finally{await browser.close();}
