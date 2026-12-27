import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {onRequestGet} from '../functions/admin/aprovacoes.js';
import {PANEL_PREVIEW as base} from '../assets/panel-navigation-model.js';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE?pathToFileURL(process.env.PLAYWRIGHT_MODULE).href:'playwright');
const browser=await chromium.launch({headless:true,...(process.env.EDGE_EXECUTABLE?{executablePath:process.env.EDGE_EXECUTABLE}:{})});
const now=Date.now();
const proposal=(id,kind,title,extra={})=>({id,title,kind,author_id:'copywriter',status:'awaiting_review',created_at:now-60000,actionable:true,ceoSupported:true,votes:{},payload:{},reviewFingerprint:'test-'+id,preview:{impact:'catalog',result:{label:'Pendente de revisão'},revision:5,changes:[{label:'Descrição',before:'Texto anterior',after:'Texto novo'}],alerts:[],path:['Vitrine'],editorUrl:'/admin/editor#catalogo'},...extra});
const items=[proposal('test-a','update_product','Teste · Produto Áudio'),proposal('test-b','social_reply','Teste · Resposta')];
const held=[proposal('test-held','campaign_draft','Teste · Criativo sem preço',{actionable:false,liveEvidence:{ready:false,state:'missing',reason:'Preço não confirmado',checks:[]},preview:{...items[0].preview,impact:'marketing'}})];
const alerts=[{id:'partnerhunter',name:'Gabriel',status:'error'}];
try{
 for(const width of [1280,390]){
  const page=await browser.newPage({viewport:{width,height:900},reducedMotion:'reduce'});await page.addInitScript(()=>localStorage.setItem('meccartplace:control-theme:v1','dark'));const errors=[];page.on('pageerror',e=>errors.push(e.message));let fail=false;let pendingCalls=0;
  await page.route('**/*',async r=>{
   const u=new URL(r.request().url()),p=u.pathname;if(u.origin!==base)return r.abort();
   assert.equal(r.request().method(),'GET','A visão geral não pode gravar.');
   if(p==='/admin/aprovacoes')return r.fulfill({contentType:'text/html',body:await (await onRequestGet({request:new Request(u)})).text()});
   if(p==='/admin/team-data'&&u.searchParams.get('scope')==='reviews'){if(u.searchParams.get('view')==='pending')pendingCalls++;return r.fulfill({json:{items:u.searchParams.get('view')==='history'?[]:items,held,alerts}})}
   if(p==='/admin/team-data'&&u.searchParams.get('scope')==='council')return r.fulfill({json:{proposals:[{id:'test-ceo',title:'Teste · CEO',status:'executive_review',created_at:now}]}});
   if(p==='/admin/council-action-data')return r.fulfill({json:{checkedAt:now,items:[{productId:'test-product',productName:'Teste · Conselho',actions:[{kind:'paid',status:'hold',reason:'Sem comissão aprovada'}]}]}});
   if(p==='/admin/erp-data')return fail?r.fulfill({status:503,json:{error:'Fixture falha'}}):r.fulfill({json:{serverTime:now,products:[{id:'test-product',name:'Teste · ERP',link:'https://meli.la/teste'}],decisions:[{id:'test-erp',department:'pricing',reference_id:'test-product',input_summary:'https://meli.la/teste',outcome_status:'pending',created_at:new Date(now-60000).toISOString(),decision_json:JSON.stringify({amount:9990,source:'mercadolivre',collector:'win-collector',trustLabel:'Sinais favoráveis'})}],policies:[{policy_key:'price_max_age_hours',policy_value:'6'}],tasks:[],sync:[]}});
   if(p==='/admin/campaign-packages')return r.fulfill({json:fail?{enabled:false,items:[]}:{enabled:true,items:[{id:'test-pack',title:'Teste · Pacote',status:'pending_review',version:1,expiresAt:now+600000,mediaReady:true,releaseReady:true,affiliateUrl:'https://meli.la/abc',price:{amount:12345,checkedAt:now,source:'manual',currency:'BRL'},trust:{label:'Sinais favoráveis'}}]}});
   if(/^\/assets\/[a-z0-9.-]+$/i.test(p)&&existsSync('.'+p))return r.fulfill({contentType:p.endsWith('.js')?'text/javascript':p.endsWith('.css')?'text/css':'image/svg+xml',body:readFileSync('.'+p)});
   return r.fulfill({json:{alerts:[],items:[]}});
  });
  await page.goto(base+'/admin/aprovacoes#propostas');await page.locator('#approval-overview-status').getByText('Registros atualizados',{exact:false}).waitFor();
  const root=page.locator('#approval-overview'),rows=root.locator('.approval-record');
  assert.equal(await rows.count(),8);assert.equal(pendingCalls,1,'reutilização da consulta de propostas');
  assert.deepEqual(await root.locator('.approval-group').evaluateAll(xs=>xs.map(x=>x.dataset.approvalPriority)),['urgent','today','blocked','later']);
  assert.equal(await root.locator('[data-approval-category=product]').textContent(),'Produtos · 1');
  assert.equal(await root.locator('[data-approval-category=creative]').textContent(),'Criativos · 2');
  assert.equal(await root.getByRole('button',{name:'Aprovar',exact:true}).count(),0);
  assert.equal(await page.locator('#approval-legacy').getAttribute('open'),null);
  if(process.env.APPROVAL_SCREENSHOT_DIR){const fs=await import('node:fs'),path=await import('node:path');fs.mkdirSync(process.env.APPROVAL_SCREENSHOT_DIR,{recursive:true});await page.screenshot({path:path.join(process.env.APPROVAL_SCREENSHOT_DIR,width===390?'aprovacoes-celular.png':'aprovacoes-desktop.png')});}
  const priceRow=root.locator('[data-approval-key="erp:test-erp"]');
  assert.match(await priceRow.textContent(),/win-collector/);assert.match(await priceRow.textContent(),/Sinais favoráveis/);
  assert.equal(await priceRow.getByRole('link').getAttribute('href'),'/admin/aprovacoes?aba=erp&decisao=test-erp#erp-decisions-tab');
  const precheck=root.locator('[data-approval-key="proposal:test-held"]');assert.match(await precheck.textContent(),/Preço não confirmado/);
  assert.equal(await precheck.getByRole('link').getAttribute('href'),'/admin/aprovacoes?id=test-held&view=precheck#propostas');
  await root.locator('[data-approval-category=product]').click();assert.equal(await rows.count(),1);
  await root.locator('#approval-overview-search').fill('audio');assert.equal(await rows.count(),1);
  await rows.first().locator('summary').click();assert.ok(await rows.first().getByText('Texto anterior',{exact:true}).isVisible());
  await root.locator('#approval-overview-search').fill('');await root.locator('[data-approval-category=all]').click();
  for(const w of width===1280?[320,390,760,761,1280]:[390]){
   await page.setViewportSize({width:w,height:900});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'overflow '+w);
  }
  fail=true;await root.locator('#approval-overview-refresh').click();await root.locator('#approval-overview-status').getByText('Consulta parcial',{exact:false}).waitFor();
  assert.equal(await root.locator('#approval-source-status li[data-state=unavailable]').textContent(),'ERP: Indisponível');
  assert.equal(await root.locator('#approval-source-status li[data-state=disabled]').textContent(),'Pacotes: Desativados');
  assert.equal(await root.locator('[data-approval-category=price]').textContent(),'Preços · —');
  fail=false;await root.locator('#approval-overview-refresh').click();await root.locator('#approval-overview-status').getByText('Registros atualizados',{exact:false}).waitFor();
  await root.locator('[data-approval-key="proposal:test-a"] a').click();await page.waitForURL(base+'/admin/aprovacoes?id=test-a&view=pending#propostas');
  assert.equal(await page.locator('#approval-overview').count(),0);await page.locator('#review-list').waitFor();
  assert.ok(await page.locator('#review-detail').getByRole('button',{name:'Aprovar e aplicar no site'}).count(),'Ação original preservada');
  await page.goto(base+'/admin/aprovacoes?aba=erp&decisao=test-erp#erp-decisions-tab');
  const erpRow=page.locator('[data-approval-record="test-erp"]');await erpRow.getByRole('button',{name:'Aprovar',exact:true}).waitFor();assert.equal(await erpRow.getAttribute('tabindex'),'-1');
  await page.goto(base+'/admin/aprovacoes?aba=conselho&proposta=test-ceo#ceo-pendencias');
  const ceoRow=page.locator('[data-approval-proposal="test-ceo"]');await ceoRow.waitFor();assert.equal(await ceoRow.getAttribute('tabindex'),'-1');
  await page.goto(base+'/admin/aprovacoes?aba=conselho&produto=test-product#fila-de-decisoes');
  const councilRow=page.locator('[data-approval-product="test-product"]');await councilRow.waitFor();assert.equal(await councilRow.getAttribute('tabindex'),'-1');
  await page.goto(base+'/admin/aprovacoes?aba=pacotes&pacote=test-pack#pacotes-campanha');
  const pack=page.locator('[data-package-id="test-pack"]');await pack.waitFor();assert.ok(await pack.getByRole('button',{name:'Aprovar campanha'}).isEnabled());
  assert.deepEqual(errors,[]);await page.close();console.log('Aprovações '+width+'px: contagens, filtro, evidência, prioridade, falhas, links e ações legadas OK (somente GET)');
 }
}finally{await browser.close()}
