// Offline fixture: actual panel markup from both routes, actual module and styles, no remote requests.
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {resolve} from 'node:path';
import {chromium} from 'playwright';
import {onRequestGet as ofertas} from '../functions/admin/ofertas.js';
import {onRequestGet as approvals} from '../functions/admin/aprovacoes.js';
const base='https://feature-control-theme.meccartplace.pages.dev';
const browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{})});
const ctx=await browser.newContext({viewport:{width:360,height:800}});
let mode='available';
const mock={status:'available',updatedAt:Date.now(),paused:false,counts:{active:3,over12h:1,over24h:1,noValid:1,never:1,failed:1},items:[
 {name:'Redmi fixture',status:'failed',over12h:true,checkedAt:Date.now()-25*3600000,failed:true,lastError:'network_error'},
 {name:'Apple fixture',status:'never',checkedAt:null,failed:false}
]};
await ctx.route('**/*',async route=>{
 const url=new URL(route.request().url()),path=url.pathname;
 if(url.origin!==base)return route.fulfill({status:404,body:''});
 if(path==='/admin/collection-health')return mode==='error'?route.fulfill({status:503,body:'{}'}):route.fulfill({json:{...mock,status:mode}});
 if(path==='/admin/ofertas'||path==='/admin/aprovacoes'){
  const response=await (path.endsWith('ofertas')?ofertas:approvals)({request:new Request(url)});
  const html=await response.text(),panel=html.match(/<section class="card panel collection-health"[\s\S]*?<\/section>/)?.[0];
  assert.ok(panel);
  if(path.endsWith('aprovacoes'))assert.ok(html.indexOf('id="erp-decisions-tab"')<html.indexOf('data-collection-health'));
  return route.fulfill({contentType:'text/html',body:'<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="/assets/collection-health.css">'+panel+'<script type="module" src="/assets/collection-health.js"></script>'});
 }
 if(path.startsWith('/assets/')){const file=resolve(path.slice(1));if(existsSync(file))return route.fulfill({body:readFileSync(file),contentType:path.endsWith('.css')?'text/css':'text/javascript'});}
 return route.fulfill({status:404,body:''});
});
try{
 const page=await ctx.newPage();
 for(const path of ['/admin/ofertas','/admin/aprovacoes?aba=erp#erp-decisions-tab']){
  mode='available';await page.goto(base+path);
  await page.getByText('3 produtos ativos',{exact:false}).waitFor();
  assert.equal(await page.locator('[data-metric="over12h"] strong').textContent(),'1');
  assert.equal(await page.locator('[data-metric="over24h"] strong').textContent(),'1');
  assert.equal(await page.locator('[data-metric="never"] strong').textContent(),'1');
  assert.equal(await page.locator('[data-metric="failed"] strong').textContent(),'1');
  await page.getByText('Conferir produtos que precisam de atenção').click();
  await page.getByText('Redmi fixture',{exact:false}).waitFor();
  for(const width of [360,1280]){
   await page.setViewportSize({width,height:800});
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+2),false);
  }
  mode='migration_pending';await page.getByRole('button',{name:'Atualizar indicadores'}).click();
  await page.getByText('Migration de tentativas pendente',{exact:false}).waitFor();
  assert.equal(await page.locator('[data-metric="failed"] strong').textContent(),'—');
  mode='error';await page.getByRole('button',{name:'Atualizar indicadores'}).click();
  await page.getByText('Saúde da coleta indisponível.',{exact:false}).waitFor();
  assert.equal(await page.locator('[data-metric]').count(),0);
 }
 console.log('Browser: Ofertas e Central ERP, 360/1280px, >12h/>24h, nunca/falha, status migration pendente e indisponibilidade sem zeros fictícios.');
}finally{await browser.close();}
