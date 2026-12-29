import assert from 'node:assert/strict';
import {readFile,stat} from 'node:fs/promises';
import {resolve,sep} from 'node:path';
import {pathToFileURL} from 'node:url';
const {chromium}=await import(pathToFileURL(process.env.PW_CORE).href);
const root=resolve(import.meta.dirname,'..'),base='https://feature-control-theme.meccartplace.pages.dev',prod='https://meccartplace.pages.dev';
const routeMap={'/admin':'index','/admin/aprovacoes':'aprovacoes','/admin/publicacao':'publicacao','/admin/editor':'editor','/admin/ofertas':'ofertas','/admin/parceiros':'parceiros','/admin/criativos':'criativos','/admin/marketing':'marketing','/admin/conexoes':'conexoes','/admin/inteligencia':'inteligencia','/admin/equipe':'equipe','/admin/sala':'sala','/admin/financeiro':'financeiro','/admin/erp':'erp','/admin/automacoes':'automacoes','/admin/seguranca':'seguranca'};
const baseline=process.env.BASELINE_REPO;
const photos=process.env.COMMAND_CENTER_SCREEN_DIR;
const browser=await chromium.launch({executablePath:process.env.EDGE_EXE,args:['--no-sandbox','--disable-gpu'],headless:true});
const getHtml=async(dir,p,origin)=>{
 const page=await import(pathToFileURL(resolve(dir,'functions/admin',routeMap[p]+'.js')).href);
 return (await page.onRequestGet({request:new Request(origin+p)})).text();
};
// No server page output changes in production.
if(baseline){for(const p of Object.keys(routeMap)){assert.equal(await getHtml(root,p,prod),await getHtml(baseline,p,prod),'produção: '+p);}
console.log('16 páginas de produção HTML idênticas à base antes do P1.');}
try{
 for(const [width,height] of [[1280,900],[360,800]]){
 const page=await browser.newPage({viewport:{width,height},deviceScaleFactor:1});
 const errors=[],writes=[],outside=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/*',async route=>{
  const u=new URL(route.request().url()),method=route.request().method();
  if(method!=='GET'&&method!=='HEAD'){writes.push([method,u.pathname]);return route.abort();}
  if(u.origin!==base&&u.origin!==prod){outside.push(u.origin);return route.abort();}
  const p=u.pathname;
  if(p.startsWith('/assets/')){const f=resolve(root,p.slice(1));if(!f.startsWith(root+sep)||!(await stat(f).catch(()=>null))?.isFile())return route.fulfill({status:404,body:''});
   return route.fulfill({status:200,contentType:f.endsWith('.js')?'application/javascript':f.endsWith('.css')?'text/css':f.endsWith('.svg')?'image/svg+xml':'application/octet-stream',body:await readFile(f)});
  }
  if(routeMap[p])return route.fulfill({status:200,contentType:'text/html; charset=utf-8',body:await getHtml(root,p,u.origin)});
  return route.fulfill({status:503,contentType:'application/json',body:'{"error":"fixture indisponivel"}'});
 });
 for(const p of Object.keys(routeMap)){
  await page.goto(base+p,{waitUntil:'domcontentloaded'});
  await page.locator('html.obs-ready').waitFor({timeout:10000});
  const bad=await page.evaluate(()=>({document:document.documentElement.scrollWidth,viewport:innerWidth}));
  assert.ok(bad.document<=bad.viewport+2,p+' '+width+' overflow '+JSON.stringify(bad));
  assert.equal(await page.locator('.obs-sidebar').count(),1,p+' menu único');
  if(p==='/admin'){await page.waitForTimeout(400);const counters=await page.locator('.obs-count strong').allTextContents();assert.ok(counters.every(x=>x==='—'),'falha não pode virar zero: '+JSON.stringify(counters));if(photos)await page.screenshot({path:resolve(photos,'home-sem-dados-'+width+'.png')});}
  if(p==='/admin/equipe'){await page.locator('#multiagent-pilot').count();if(photos&&width===1280)await page.screenshot({path:resolve(photos,'equipe-'+width+'.png')});}
  console.log('OK '+width+' '+p);
 }
 assert.deepEqual(writes,[],'GET não deve disparar mutação');
 assert.deepEqual(errors,[],'Erros JS '+width);
 console.log('OK nenhum erro JS em '+width);
 await page.goto(prod+'/admin');await page.waitForTimeout(300);
 assert.equal(await page.locator('html.obs-theme').count(),0);assert.equal(await page.locator('.obs-sidebar').count(),0);
 console.log('OK produção sem shell P1 em '+width+'; '+outside.length+' recursos externos bloqueados no fixture.');
 await page.close();
 }
}finally{await browser.close()}
