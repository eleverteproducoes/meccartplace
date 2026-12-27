import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {onRequestGet} from '../functions/admin/index.js';
import {PANEL_PREVIEW} from '../assets/panel-navigation-model.js';
import {today} from '../assets/finance-model.js';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE?pathToFileURL(process.env.PLAYWRIGHT_MODULE).href:'playwright');
const browser=await chromium.launch({headless:true,...(process.env.EDGE_EXECUTABLE?{executablePath:process.env.EDGE_EXECUTABLE}:{})});
try{
 const page=await browser.newPage({viewport:{width:1280,height:900},reducedMotion:'reduce'});
 const scripts=new Set(['admin-theme.js','control-nav.js','panel-ux.js','panel-navigation-model.js','admin-route-model.js','admin-route-compat.js','panel-areas.js','affiliate-overview.js','affiliate-overview-model.js','social-metric-model.js','finance-model.js']);
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 let fail=false;
 const day=today(),data={start:'2026-12-01',end:'2026-12-26',captured:'2026-12-27'};
 await page.route('**/*',async r=>{
  const u=new URL(r.request().url());if(u.origin!==PANEL_PREVIEW)return r.abort();
  assert.equal(r.request().method(),'GET');
  if(u.pathname==='/admin')return r.fulfill({contentType:'text/html',body:await (await onRequestGet({request:new Request(u)})).text()});
  if(u.pathname==='/admin/social-metrics-data')return fail?r.fulfill({status:503,json:{}}):r.fulfill({json:{snapshots:[
   {...data,network:'youtube',metrics:{views:50}},{...data,network:'facebook',metrics:{views:20,clicks:3}},{...data,network:'instagram',metrics:{views:0,clicks:0}}
  ]}});
  if(u.pathname==='/admin/finance-data')return fail?r.fulfill({status:503,json:{}}):r.fulfill({json:{campaigns:[{id:'c',channel:'youtube'}],entries:[{kind:'commission',status:'received',cash_date:day,amount:1000,reference:'test-ref',campaign_id:'c'}]}});
  if(/^\/assets\/[a-z0-9.-]+$/i.test(u.pathname)&&existsSync('.'+u.pathname)){
   const name=u.pathname.slice(8);return r.fulfill({contentType:name.endsWith('.js')?'text/javascript':name.endsWith('.css')?'text/css':'image/svg+xml',body:name.endsWith('.js')&&!scripts.has(name)?'':readFileSync('.'+u.pathname)});
  }
  return r.fulfill({status:503,json:{}});
 });
 await page.goto(PANEL_PREVIEW+'/admin');await page.locator('#affiliate-views .affiliate-total').getByText('70',{exact:true}).waitFor();
 assert.equal(await page.locator('#affiliate-clicks .affiliate-total').textContent(),'3');
 assert.match(await page.locator('#affiliate-week .affiliate-total').textContent(),/10,00/);
 assert.match(await page.locator('#affiliate-views .affiliate-note').textContent(),/3\/5/);
 assert.equal(await page.locator('.affiliate-graph').count(),4);
 for(const width of [1280,1024,761,760,390,320]){
  await page.setViewportSize({width,height:844});await page.waitForTimeout(80);
  assert.ok(await page.locator('#affiliate-overview').evaluate(e=>e.scrollWidth<=e.clientWidth+1),'overview overflow '+width);
 }
 fail=true;await page.locator('#affiliate-overview-refresh').click();
 await page.locator('#affiliate-views .affiliate-total').getByText('—',{exact:true}).waitFor();
 assert.match(await page.locator('#affiliate-overview-status').textContent(),/não está disponível/);
 assert.deepEqual(errors,[]);
 console.log('Gráficos: dados reais de fixture, ausentes, comissões recebidas, erro API e 320–1280 px: OK');
}finally{await browser.close()}