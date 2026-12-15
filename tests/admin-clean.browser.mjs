import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {onRequestGet} from '../functions/admin/index.js';
import {PANEL_PREVIEW} from '../assets/panel-navigation-model.js';

const {chromium}=createRequire(import.meta.url)('playwright');
const browser=await chromium.launch({headless:true,args:['--no-sandbox'],executablePath:process.env.TEST_CHROMIUM_PATH});
const allowed=new Set(['admin-funnel.js','admin-workdesk.js','control-nav.js','admin-route-model.js','admin-route-compat.js',
 'admin-theme.js','panel-navigation-model.js','panel-ux.js','operation-audit.js']);
try{
 for(const width of [320,375,760,1280]){
  const page=await browser.newPage({viewport:{width,height:850},isMobile:width<=760,hasTouch:width<=760});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  const now=Date.now(),quiet=width===375;
  await page.route('**/*',async r=>{
   const u=new URL(r.request().url()),p=u.pathname;
   if(u.origin!==PANEL_PREVIEW)return r.abort();
   assert.equal(r.request().method(),'GET');
   if(p==='/admin')return r.fulfill({contentType:'text/html',body:await onRequestGet({request:new Request(u)}).text()});
   if(/^\/assets\/[a-z0-9.-]+$/i.test(p)&&existsSync('.'+p)){
    const type=p.endsWith('.js')?'text/javascript':p.endsWith('.css')?'text/css':'application/octet-stream';
    return r.fulfill({contentType:type,body:p.endsWith('.js')&&!allowed.has(p.slice(8))?'':readFileSync('.'+p)});
   }
   const items=quiet?[]:[{productId:'lattafa-asad',productName:'Asad de teste',
    actions:[{kind:'price_claim',status:'hold',reason:'Dados não confirmados para esta oferta.'}]}];
   const v={
    '/api/offers':{offers:{}},
    '/admin/operator-data':{now,reviews:{items:[]},agents:{items:[]},pipeline:[]},
    '/admin/review-data':{alerts:[]},
    '/admin/erp-data':{decisions:quiet?[]:[{department:'pricing',outcome_status:'pending'}]},
    '/admin/council-action-data':{items},
    '/admin/review-publication':{items:[]},
    '/admin/workdesk-data':{entries:[{kind:'revision',title:'Versão de teste',time:now}]},
    '/admin/operation-audit':{now,config:{enabled:0,emergency_stop:0,version:1},results:[
     {key:'missing',title:'Métricas ausentes',count:quiet?0:2,tip:'Diagnóstico técnico interno.',href:'/admin/auditoria'},
     {key:'ok',title:'Rotina conferida',count:0,tip:'Rotina sem falhas.',href:'/admin/erp'}
    ],events:[]},
   }[p];
   return r.fulfill({json:v||{},status:v?200:404});
  });
  await page.goto(PANEL_PREVIEW+'/admin');
  await page.locator('#command-quick [data-quick-count][data-state=checked]').first().waitFor();
  await page.locator('#desk-review .clean-status-line').waitFor();
  assert.equal(await page.locator('#command-quick a').count(),3);
  assert.equal(await page.locator('#command-quick [data-quick-action=prices] [data-quick-state]').textContent(),quiet?'Sem pendências':'Pendente');
  assert.equal(await page.locator('#funil-operacional details[open]').count(),0);
  assert.equal(await page.locator('.dashboard-clean>.panel-guide').isVisible(),false);
  assert.equal(await page.getByRole('group',{name:'Ações rápidas',exact:true}).isVisible(),false);
  assert.equal(await page.locator('#trafego input[name=period]').count(),3);
  assert.equal(await page.locator('#funil-operacional').evaluate(el=>Boolean(el.compareDocumentPosition(document.getElementById('acoes'))&Node.DOCUMENT_POSITION_FOLLOWING)),true);
  assert.match(await page.locator('#desk-review .clean-status-line').textContent(),/Sem pendências/);
  assert.equal(await page.locator('#desk-changes details[open]').count(),0);
  if(!quiet){
   const card=page.locator('#desk-blocked .clean-card');
   assert.equal(await card.locator('.clean-badge').count(),1);
   assert.equal(await card.locator('.clean-card-actions>a').count(),1);
   assert.equal(await card.getByText('Dados não confirmados para esta oferta.',{exact:true}).isVisible(),false);
  }
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>document.documentElement.clientWidth+1),false);
  if(width===1280) {
   await page.locator('#control-theme').selectOption('dark');
   assert.equal(await page.locator('html').getAttribute('data-bs-theme'),'dark');
   assert.equal(await page.locator('#command-quick .clean-badge').first().evaluate(el=>getComputedStyle(el).getPropertyValue('--clean-pending-fg').trim()),'#ffda99');
  }
  await page.locator('a[href="#auditoria"]').first().click();
  await page.locator('#audit-results .audit-resolved > summary').waitFor();
  assert.equal(await page.locator('#audit-results .audit-resolved[open]').count(),0);
  assert.equal(await page.locator('#audit-results .clean-card').count(),quiet?0:1);
  assert.equal(await page.getByText('Diagnóstico técnico interno.',{exact:true}).count(),quiet?0:1);
  if(!quiet)assert.equal(await page.getByText('Diagnóstico técnico interno.',{exact:true}).isVisible(),false);
  assert.deepEqual(errors,[]);
  await page.close();
 }
 console.log('Comando: atalhos e funil compactos; filas vazias em barra, motivos e resolvidos recolhidos, claro/escuro a 320/375/760/1280 px.');
}finally{await browser.close();}
