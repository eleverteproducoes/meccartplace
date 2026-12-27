import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {onRequestGet} from '../functions/admin/aprovacoes.js';
import {ERP_REVIEW_PREVIEW as base} from '../lib/erp-price-review.js';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE?pathToFileURL(process.env.PLAYWRIGHT_MODULE).href:'playwright');
const browser=await chromium.launch({headless:true,...(process.env.EDGE_EXECUTABLE?{executablePath:process.env.EDGE_EXECUTABLE}:{})});
const now=Date.now(),ids=['a','b','c'];
const decisions=ids.map((id,i)=>({id,department:'pricing',reference_id:'p'+id,agent_name:'priceintel',outcome_status:'pending',input_summary:'https://meli.la/Test'+id,created_at:new Date(now-5000).toISOString(),decision_json:JSON.stringify({amount:1000+i,source:'mercadolivre',collector:'win-collector'}),priceReview:{eligible:i!==2,reason:i===2?'Cotação desatualizada.':'',checkedAt:now-5000,link:'https://meli.la/Test'+id,fingerprint:id.repeat(64)}}));
const products=ids.map(id=>({id:'p'+id,name:'Produto '+id,link:'https://meli.la/Test'+id}));
try{
 for(const width of [1280,390]){
  const page=await browser.newPage({viewport:{width,height:800}});
  const requests=[],errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());
  await page.route('**/*',async route=>{
   const u=new URL(route.request().url());if(u.origin!==base)return route.abort();
   if(u.pathname==='/admin/aprovacoes')return route.fulfill({contentType:'text/html',body:await (await onRequestGet({request:new Request(u)})).text()});
   if(u.pathname==='/admin/erp-data'){
    if(route.request().method()==='POST'){requests.push(route.request().postDataJSON());return route.fulfill({json:{ok:true,approved:1}})}
    return route.fulfill({json:{decisions,products,policies:[],tasks:[],sync:[],serverTime:now}});
   }
   if(/^\/assets\/[a-z0-9.-]+$/i.test(u.pathname)&&existsSync('.'+u.pathname))return route.fulfill({contentType:u.pathname.endsWith('.js')?'text/javascript':u.pathname.endsWith('.css')?'text/css':'image/svg+xml',body:readFileSync('.'+u.pathname)});
   return route.fulfill({json:{items:[],alerts:[]}});
  });
  await page.goto(base+'/admin/aprovacoes?aba=erp#erp-decisions-tab');
  const a=page.locator('[data-approval-record="a"]'),b=page.locator('[data-approval-record="b"]'),c=page.locator('[data-approval-record="c"]'),batch=page.locator('#erp-approve-all');
  await a.waitFor();assert.ok(await batch.isDisabled());assert.ok(await c.getByRole('checkbox').isDisabled());assert.ok(await c.getByRole('button',{name:'Aprovar',exact:true}).isDisabled());
  await a.getByRole('checkbox').check();assert.match(await batch.textContent(),/\(1\)/);await b.getByRole('checkbox').check();assert.match(await batch.textContent(),/\(2\)/);await b.getByRole('checkbox').uncheck();
  await Promise.all([page.waitForResponse(r=>r.url().endsWith('/admin/erp-data')&&r.request().method()==='POST'),batch.click()]);
  assert.deepEqual(requests[0],{action:'approve_selected_pricing',rows:[{id:'a',fingerprint:'a'.repeat(64)}],confirmed:true});
  await page.waitForFunction(()=>document.querySelector('#erp-approve-all')?.disabled===true);
  await Promise.all([page.waitForResponse(r=>r.url().endsWith('/admin/erp-data')&&r.request().method()==='POST'),b.getByRole('button',{name:'Aprovar',exact:true}).click()]);
  assert.deepEqual(requests[1],{action:'evaluate_decision',id:'b',outcome_status:'approved',fingerprint:'b'.repeat(64),confirmed:true});
  assert.deepEqual(errors,[]);assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));await page.close();console.log('ERP '+width+'px: seleção exata, vencido bloqueado e aprovação individual');
 }
}finally{await browser.close()}
