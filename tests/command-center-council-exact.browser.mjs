import assert from 'node:assert/strict';
import {readFile,stat} from 'node:fs/promises';
import {resolve,sep} from 'node:path';
import {pathToFileURL} from 'node:url';
import {onRequestGet} from '../functions/admin/sala.js';
const {chromium}=await import(pathToFileURL(process.env.PW_CORE).href);
const root=resolve(import.meta.dirname,'..'),base='https://feature-control-theme.meccartplace.pages.dev';
const browser=await chromium.launch({executablePath:process.env.EDGE_EXE,args:['--no-sandbox','--disable-gpu'],headless:true});
try{
 for(const width of [320,360,1280]){
  const page=await browser.newPage({viewport:{width,height:820}});
  const errors=[],writes=[];let failed=false;
  const rows=['aa','bb'].map((id,i)=>({id,title:'TESTE · pauta '+id,kind:'update_seo',status:'executive_review',author_id:i?'analyst':'ceo',created_at:Date.now(),payload:{},votes:{}}));
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',async route=>{
   const request=route.request(),u=new URL(request.url());
   if(request.method()!=='GET'){writes.push(request.method());return route.abort();}
   if(u.origin!==base)return route.abort();
   if(u.pathname==='/admin/sala')return route.fulfill({status:200,contentType:'text/html',body:await onRequestGet({request:new Request(u)}).text()});
   if(u.pathname.startsWith('/assets/')){
    const f=resolve(root,u.pathname.slice(1));
    if(f.startsWith(root+sep)&&(await stat(f).catch(()=>null))?.isFile())return route.fulfill({status:200,contentType:f.endsWith('.js')?'application/javascript':f.endsWith('.css')?'text/css':'application/octet-stream',body:await readFile(f)});
   }
   if(u.pathname==='/admin/team-data'&&u.searchParams.get('scope')==='council')return route.fulfill({status:failed?503:200,contentType:'application/json',body:JSON.stringify(failed?{error:'fixture indisponível'}:{agents:[],messages:[],proposals:rows})});
   return route.fulfill({status:503,contentType:'application/json',body:'{}'});
  });
  await page.goto(base+'/admin/sala?proposta=bb#deliberacoes');
  await page.locator('[data-council-exact=true]').waitFor();
  assert.equal(await page.locator('[data-council-exact=true]').count(),1);
  assert.match(await page.locator('[data-council-exact=true]').innerText(),/TESTE · pauta bb/);
  assert.equal(await page.locator('#chat-decisions .decision-card').count(),2);
  assert.match(await page.locator('#council-exact-status').innerText(),/exata identificada/);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
  await page.selectOption('#chat-agent','ceo');
  assert.equal(await page.locator('[data-council-exact=true]').count(),0);
  assert.match(await page.locator('#council-exact-status').innerText(),/fora dos filtros/);
  await page.selectOption('#chat-agent','');
  assert.equal(await page.locator('[data-council-exact=true]').count(),1);
  await page.goto(base+'/admin/sala?proposta=unknown#deliberacoes');
  await page.locator('#council-exact-status').waitFor({state:'visible'});
  assert.equal(await page.locator('[data-council-exact=true]').count(),0);
  assert.match(await page.locator('#council-exact-status').innerText(),/Nenhum outro registro foi selecionado/);
  failed=true;
  await page.goto(base+'/admin/sala?proposta=aa#deliberacoes');
  await page.locator('#council-exact-status').waitFor({state:'visible'});
  assert.equal(await page.locator('[data-council-exact=true]').count(),0);
  assert.match(await page.locator('#council-exact-status').innerText(),/Não foi possível confirmar/);
  assert.deepEqual(writes,[]);assert.deepEqual(errors,[]);
  console.log('PASS foco CEO exato, filtros, ausente, falha e somente GET · '+width+'px');
  await page.close();
 }
} finally{await browser.close();}
