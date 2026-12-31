import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createServer} from 'node:http';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {extname,resolve} from 'node:path';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE?pathToFileURL(process.env.PLAYWRIGHT_MODULE).href:'playwright');
const products={'samsung-windfree':'https://meli.la/1U7jKsB','redmi-buds-6-play':'https://meli.la/2sUpm2o','apple-usbc-20w':'https://meli.la/2YYDww2'};
let origin=process.env.PREVIEW_URL,server;
if(origin)assert.match(origin,/^https:\/\/[a-z0-9-]+\.meccartplace\.pages\.dev$/);
else{
 const root=fileURLToPath(new URL('../',import.meta.url));
 server=createServer(async(req,res)=>{
  const p=new URL(req.url,'http://localhost').pathname;
  const file=Object.keys(products).some(slug=>p==='/produto/'+slug)?p+'.html':p;
  if(!/^\/(?:produto\/[a-z0-9-]+\.html|assets\/(?:product-pages\/[a-z0-9-]+\.(?:jpg|css)|logo\.svg|favicon\.svg))$/.test(file)){res.writeHead(404).end();return;}
  try{res.writeHead(200,{'Content-Type':({'.html':'text/html; charset=utf-8','.css':'text/css','.jpg':'image/jpeg','.svg':'image/svg+xml'})[extname(file)]});res.end(await readFile(resolve(root,'.'+file)));}
  catch{res.end();}
 });await new Promise(r=>server.listen(0,'127.0.0.1',r));origin='http://127.0.0.1:'+server.address().port;
}
const browser=await chromium.launch({headless:true,...(process.env.EDGE_EXECUTABLE?{executablePath:process.env.EDGE_EXECUTABLE}:{})});
try{
 const page=await browser.newPage();const errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 page.on('console',m=>{if(m.type()==='error'&&m.text().includes('Content Security Policy'))errors.push(m.text());});
 await page.route('**/*',route=>new URL(route.request().url()).origin!==origin||new URL(route.request().url()).pathname.startsWith('/api/')?route.abort():route.continue());
 for(const [slug,link] of Object.entries(products)){
  const response=await page.goto(origin+'/produto/'+slug,{waitUntil:'load'});assert.equal(response.status(),200);
  if(!server){assert.match(await response.headerValue('x-robots-tag'),/noindex/i);assert.match(await response.headerValue('content-type'),/text\/html/);}
  assert.equal(await page.locator('h1').count(),1);
  assert.deepEqual(await page.locator('a.cta').evaluateAll(links=>links.map(a=>a.getAttribute('href'))),slug==='redmi-buds-6-play'?[link,'https://meli.la/2idUdme']:[link]);
  assert.equal(await page.locator('figure img').evaluate(i=>i.complete&&i.naturalWidth===1200&&i.naturalHeight===800),true);
  assert.match(await page.locator('figure figcaption').innerText(),/Ilustração gerada por IA.*Não é foto oficial/);
  assert.equal(await page.locator('header img').evaluate(i=>i.complete&&i.naturalWidth>0),true);
  const faq=page.locator('details').first();await faq.locator('summary').click();assert.equal(await faq.getAttribute('open'),'');
  for(const width of [320,390,760,1280]){
   await page.setViewportSize({width,height:900});
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),slug+' overflow '+width);
   for(const cta of await page.locator('a.cta').all())assert.ok(await cta.isVisible());
   assert.ok(await page.locator('a.cta').evaluateAll(links=>links.every(a=>a.getBoundingClientRect().height>=44)));
   console.log('OK',slug,width);
  }
 }
 assert.deepEqual(errors,[]);
 if(!server){const r=await fetch(origin+'/sitemap.xml');const xml=await r.text();for(const slug of Object.keys(products))assert.ok(xml.includes('https://meccartplace.com.br/produto/'+slug));}
}finally{await browser.close();if(server)await new Promise(r=>server.close(r));}
