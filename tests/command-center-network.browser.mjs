import assert from 'node:assert/strict';
import {readFile,stat} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {resolve,sep} from 'node:path';
const {chromium}=await import(pathToFileURL(process.env.PW_CORE).href);
const root=resolve(process.argv[2]||resolve(import.meta.dirname,'..'));
const origin='https://feature-control-theme.meccartplace.pages.dev';
const prod='https://meccartplace.pages.dev';
const {onRequestGet}=await import(pathToFileURL(root+'/functions/admin/index.js').href);
const browser=await chromium.launch({executablePath:process.env.EDGE_EXE,headless:true,args:['--no-sandbox','--disable-gpu']});
const reqs=[],errors=[];
try{
 const page=await browser.newPage({viewport:{width:1280,height:900}});
 page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/*',async route=>{
 const req=route.request(), u=new URL(req.url());
 if(u.origin!==origin&&u.origin!==prod)return route.abort();
 reqs.push({path:u.pathname+u.search,method:req.method()});
 if(u.pathname==='/admin')return route.fulfill({contentType:'text/html; charset=utf-8',body:await onRequestGet({request:new Request(u)}).text()});
 if(u.pathname.startsWith('/assets/')){
 const f=resolve(root,u.pathname.slice(1));if(!f.startsWith(root+sep)||!(await stat(f).catch(()=>null))?.isFile())return route.fulfill({status:404,body:''});
 return route.fulfill({contentType:f.endsWith('.js')?'application/javascript':f.endsWith('.css')?'text/css':f.endsWith('.svg')?'image/svg+xml':'application/octet-stream',body:await readFile(f)});
 }
 return route.fulfill({status:503,contentType:'application/json',body:'{"error":"fixture indisponivel"}'});
 });
 await page.goto(origin+'/admin');await page.locator('html.obs-ready').waitFor({timeout:10000});
 await page.waitForTimeout(1300);
 const apis=reqs.filter(r=>r.path.startsWith('/admin/')&&!r.path.startsWith('/admin/assets/'));
 const apiCounts={};for(const q of apis)apiCounts[q.path]=(apiCounts[q.path]||0)+1;
 console.log(JSON.stringify({apiTotal:apis.length,distinct:Object.keys(apiCounts).length,apiCounts,errors,writes:reqs.filter(x=>x.method!=='GET'&&x.method!=='HEAD')},null,2));
 assert.deepEqual(errors,[]);
 assert.ok(apis.every(x=>x.method==='GET'));
 if(process.argv[3]!=='baseline'){
  assert.deepEqual(apiCounts,{'/admin/command-center-metrics':1,'/admin/command-center-queue':1,'/admin/review-data?alerts':1});
  assert.ok(apis.length<=3,'Home P2 precisa de <=3 consultas iniciais');
  // Two legacy readers load on #comando. They must share one SELECT read,
  // and a 503 may never mark the publication step ready.
  reqs.length=0;
  await page.goto(origin+'/admin#comando');
  await page.locator('#funnel-summary').filter({hasText:'nenhuma etapa libera publicação automaticamente'}).waitFor({timeout:10000});
  await page.waitForTimeout(800);
  assert.equal(reqs.filter(r=>r.path==='/admin/operator-data').length,1);
  assert.equal(reqs.filter(r=>r.path==='/api/offers').length,0);
  assert.equal(await page.locator('[data-funnel-step="4"] .funnel-badge').innerText(),'Conferência obrigatória');
  assert.deepEqual(errors,[]);
  assert.ok(reqs.every(r=>r.method==='GET'||r.method==='HEAD'));
  console.log('Legacy Preview #comando: 1 GET operator-data, sem acesso redundante ofertas; 503 nunca libera publicação.');
}
}finally{await browser.close();}
