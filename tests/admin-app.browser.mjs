import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import { timingSafeEqual } from 'node:crypto';
import {createServer} from 'node:http';
import {readFileSync} from 'node:fs';
import {onRequest as protect} from '../functions/admin/_middleware.js';
import {onRequestGet as app} from '../functions/admin/aplicativo.js';

const require=createRequire(import.meta.url);
const {chromium}=require('playwright');
const canonical='https://feature-control-theme.meccartplace.pages.dev';
const password='This-is-only-a-local-application-test-password';
crypto.subtle.timingSafeEqual ??= (a,b)=>timingSafeEqual(new Uint8Array(a),new Uint8Array(b));
const types={js:'application/javascript',css:'text/css',png:'image/png',svg:'image/svg+xml',webmanifest:'application/manifest+json'};
let local,dropAdmin=false;
const server=createServer(async(req,res)=>{
 try{
  const url=new URL(req.url,canonical);
  if(/^\/assets\/[a-z0-9._-]+$/i.test(url.pathname)){
   const contentType=types[url.pathname.split('.').pop()]||'application/octet-stream';
   let data;
   try{data=readFileSync('.'+url.pathname);}catch{res.writeHead(404).end();return;}
   const headers={'Content-Type':contentType};
   if(['/assets/admin-app.js','/assets/admin-app-sw.js'].includes(url.pathname))data=data.toString().replaceAll(canonical,local);
   if(url.pathname==='/assets/admin-app-sw.js')headers['Service-Worker-Allowed']='/admin';
   res.writeHead(200,headers).end(data);return;
  }
  if(dropAdmin&&url.pathname.startsWith('/admin')){req.socket.destroy();return;}
  let body;
  if(req.method==='POST'){const parts=[];for await(const item of req)parts.push(item);body=Buffer.concat(parts);}
  const headers=new Headers();
  for(const key of ['cookie','content-type','accept'])if(req.headers[key])headers.set(key,req.headers[key]);
  if(req.headers.origin===local)headers.set('Origin',canonical);
  const request=new Request(url,{headers,method:req.method,body});
  const response=await protect({request,env:{ADMIN_PASSWORD:password},next:()=>url.pathname==='/admin/aplicativo'?app({request}):
   new Response('<h1>Painel particular de teste</h1>',{headers:{'Content-Type':'text/html'}})});
  const output=Object.fromEntries(response.headers);
  if(output.location)output.location=output.location.replace(canonical,local);
  res.writeHead(response.status,output).end(Buffer.from(await response.arrayBuffer()));
 }catch(e){res.writeHead(500).end(e.message);}
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
local='http://127.0.0.1:'+server.address().port;
const browser=await chromium.launch({headless:true,executablePath:process.env.TEST_CHROMIUM_PATH,args:['--no-sandbox']});
try{
 for(const w of [360,1280]){
  const context=await browser.newContext({viewport:{width:w,height:800},serviceWorkers:'allow'});
  const page=await context.newPage();
  await page.route('https://cdn.jsdelivr.net/**',route=>route.abort());
  const start='/admin/aplicativo?origem=app';
  assert.equal((await page.goto(local+start)).status(),401);
  await page.locator('input[type=password]').fill(password);
  await page.locator('form button[type=submit]').click();
  await page.getByRole('heading',{name:'Seu painel, no seu dispositivo.'}).waitFor();
  assert.match(page.url(),/origem=app/);
  await page.waitForFunction(()=>Boolean(navigator.serviceWorker.controller));
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  const cdp=await context.newCDPSession(page);const appManifest=await cdp.send('Page.getAppManifest');
  assert.equal(appManifest.errors.length,0);
  assert.equal(JSON.parse(appManifest.data).display,'standalone');
  const installability=await cdp.send('Page.getInstallabilityErrors');
  assert.deepEqual(installability.installabilityErrors,[]);
  // Reject cache use for any data, even after a successful authenticated navigation.
  assert.deepEqual(await page.evaluate(()=>caches.keys()),[]);
  await page.getByRole('link',{name:'Abrir painel',exact:true}).click();
  await page.getByRole('heading',{name:'Painel particular de teste'}).waitFor();
  dropAdmin=true;
  await context.setOffline(true);
  const offline=await page.goto(local+start);
  assert.equal(offline.status(),503);
  await page.getByRole('heading',{name:'Sem conexão com o painel'}).waitFor();
  assert.doesNotMatch(await page.content(),/Painel particular de teste/);
  dropAdmin=false;
  await context.setOffline(false);
  await page.getByRole('link',{name:'Tentar novamente'}).click();
  await page.getByRole('heading',{name:'Seu painel, no seu dispositivo.'}).waitFor();
  await page.goto(local+'/admin/logout');
  assert.equal((await page.goto(local+start)).status(),401);
  await context.close();
 }
 console.log('App: instalação elegível no Chromium, login, tela offline, retorno e logout verificados em 360/1280 px.');
}finally{
 await browser.close();server.close();
}
