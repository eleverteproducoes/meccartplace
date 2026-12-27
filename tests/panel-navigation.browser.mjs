import { adminWorkspaces,canonicalAdminHref } from '../assets/admin-route-model.js';
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {adminModules,PANEL_PREVIEW} from '../assets/panel-navigation-model.js';
const require=createRequire(import.meta.url),{chromium}=require(process.env.PLAYWRIGHT_CJS || 'playwright');
const browser=await chromium.launch({headless:true,args:['--no-sandbox'],executablePath:process.env.TEST_CHROMIUM_PATH});
const HTML=new Map(),renderers=new Map();
let phase2Active=false;
for(const path of [...new Set([...Object.keys(adminModules),...Object.keys(adminWorkspaces)])]){
 const file=path.slice(7)||'index',m=await import('../functions/admin/'+file+'.js');
 renderers.set(path,m.onRequestGet);
 const r=await m.onRequestGet({request:new Request(PANEL_PREVIEW+path),env:{}});
 HTML.set(path,await r.text());
}
const js=new Set(['admin-theme.js','control-nav.js','panel-ux.js','panel-navigation-model.js','admin-route-model.js','admin-route-compat.js','publication-channels.js','routine-evidence.js','social-browser-model.js','publishing-permissions.js']);
try{
 const page=await browser.newPage({viewport:{width:375,height:790},isMobile:true,hasTouch:true,reducedMotion:'reduce'});
 const errors=[];page.on('pageerror',err=>errors.push([page.url(),err.message]));
 await page.route('**/*',async route=>{
  const request=route.request(),url=new URL(request.url()),p=url.pathname;
  if(url.origin!==PANEL_PREVIEW)return route.abort();
  if(request.method()!=='GET')throw Error('O teste de navegação não deve gravar dados.');
  if(renderers.has(p)&&(phase2Active||url.search)){
   const html=await renderers.get(p)({request:new Request(url),env:{}});
   return route.fulfill({status:html.status,contentType:'text/html',body:await html.text()});
  }
  if(HTML.has(p))return route.fulfill({contentType:'text/html',body:HTML.get(p)});
  if(/^\/assets\/[a-z0-9.-]+$/i.test(p)&&existsSync('.'+p)){
   const file=p.slice(8),type=p.endsWith('.js')?'text/javascript':p.endsWith('.css')?'text/css':'image/svg+xml';
   return route.fulfill({contentType:type,body:p.endsWith('.js')&&(!js.has(file)||file==='admin-route-compat.js'&&!phase2Active)?'':readFileSync('.'+p)});
  }
  return route.fulfill({json:{items:[],alerts:[]}});
 });
 let tabs=0,buttons=0;
 const overflow=[];
 for(const [path,{tabs:config}] of Object.entries(adminModules)){
  await page.goto(PANEL_PREVIEW+path);
  await page.locator('html.has-panel-guide').waitFor();
  const panel=page.locator('main');
  assert.equal(await panel.locator('.panel-guide,.editorial-route').count(),1,path);
  assert.equal(await panel.locator('.panel-workspace-nav a').count(),config.length,path);
  for(const [id] of config){
   const anchor=panel.locator('.panel-workspace-nav a[href="#'+id+'"]');
   assert.equal(await anchor.count(),1,path+'#'+id);
   assert.equal(await panel.locator('[id="'+id+'"]').count(),1,path+'#'+id);
  }
  tabs+=config.length;
  buttons+=await page.locator('[data-panel-intent]').count();
  const tooWide=await page.evaluate(()=>document.documentElement.scrollWidth>document.documentElement.clientWidth+2);
  if(tooWide)overflow.push([path,await page.evaluate(()=>[...document.querySelectorAll('main *')].filter(el=>{
   const r=el.getBoundingClientRect();return r.width>0&&r.right>innerWidth+4&&!el.closest('[hidden],[data-workspace-inactive]');
  }).slice(0,5).map(el=>el.tagName+'.'+el.className))]);
 }
 assert.ok(HTML.size>=25);
 assert.ok(tabs>=65);
 assert.ok(buttons>=100);
 assert.deepEqual(errors,[]);
 assert.deepEqual(overflow,[]);
 phase2Active=true;
 await page.goto(PANEL_PREVIEW+'/admin/financeiro');
 await page.locator('.panel-workspace-nav').waitFor();
 assert.deepEqual(await page.locator('.panel-workspace-nav>a').allTextContents(),['Pendências','Lançamentos','Fluxo de caixa']);
 await page.keyboard.press('Control+k');
 const menu=page.getByRole('dialog',{name:'Menu de módulos'});
 const search=menu.getByRole('searchbox',{name:'Buscar módulos'});
 await search.fill('bases dos agentes');
 await menu.getByRole('link',{name:'Bases dos Agentes',exact:true}).waitFor();
 assert.equal(await menu.getByRole('link',{name:'Radar de Mercado',exact:true}).count(),0);
 for(const [term,anchor] of [
  ['erp preços sincronização','erp-sync-tab'],['erp regras','erp-policies-tab'],
  ['erp ordens de serviço','erp-tasks-tab'],['aprovar em lote','erp-decisions-tab'],
 ]){
  await search.fill(term);
  const exact=menu.locator('a[href="'+canonicalAdminHref('/admin/erp#'+anchor)+'"]');
  await exact.waitFor();
  assert.equal(await exact.count(),1,term);
 }
 await menu.locator('a[href="/admin/aprovacoes?aba=erp#erp-decisions-tab"]').click();
 await page.waitForURL(PANEL_PREVIEW+'/admin/aprovacoes?aba=erp#erp-decisions-tab');
 await page.locator('#erp-decisions-tab').waitFor();
 assert.equal(await page.locator('#erp-cycle').count(),0);
 assert.equal(await page.locator('#erp-sync').count(),0);
 await page.waitForFunction(()=>document.querySelector('#admin-navigation a[href="/admin/aprovacoes#propostas"]')?.getAttribute('aria-current')==='page');
 await page.goto(PANEL_PREVIEW+'/admin/erp#erp-decisions-tab');
 await page.waitForURL(PANEL_PREVIEW+'/admin/aprovacoes?aba=erp#erp-decisions-tab');
 await page.locator('#erp-decisions-tab').waitFor();

 await page.getByRole('button',{name:'Menu de módulos'}).click();
 await search.fill('registrar shopee');
 await menu.getByRole('link',{name:'Registrar Shopee',exact:true}).click();
 await page.locator('#links-shopee').waitFor({state:'visible'});
 assert.equal(await page.locator('.panel-workspace-nav a[aria-current="location"]').getAttribute('href'),'#links-shopee');
 await page.goto(PANEL_PREVIEW+'/admin/publicacao?revisao=og-teste#canais-publicacao');
 await page.getByRole('heading',{name:'Publicar por canal'}).waitFor({state:'visible'});
 assert.equal(await page.getByRole('link',{name:'Conferir Feed do Instagram'}).getAttribute('href'),'/admin/instagram-feed-preview?revisao=og-teste');
 await page.getByLabel('Canal e formato').selectOption('facebook');
 assert.equal(await page.getByRole('link',{name:'Conferir post do Facebook'}).getAttribute('href'),'/admin/instagram-feed-preview?revisao=og-teste&canal=facebook');
 await page.getByLabel('Canal e formato').selectOption('youtube');
 await page.getByRole('link',{name:'Abrir YouTube Studio'}).waitFor();
 assert.equal(await page.locator('#channel-direct').isVisible(),false);
 assert.equal(await page.locator('#pub-meta-check').count(),0);
 assert.equal(await page.locator('main a[href="#canais-publicacao"]').count(),1);
 await page.goto(PANEL_PREVIEW+'/admin/conexoes#canais');
 await page.getByRole('link',{name:'Autorizar publicação no Facebook'}).waitFor();
 assert.equal(await page.getByRole('link',{name:'Autorizar publicação no Facebook'}).count(),1);
 await page.goto(PANEL_PREVIEW+'/admin/revisoes?id=teste&view=precheck#propostas');
 await page.waitForURL(PANEL_PREVIEW+'/admin/aprovacoes?id=teste&view=precheck#propostas');
 await page.locator('#review-list').waitFor({state:'attached'});
 assert.equal(await page.locator('#erp-decisions-tab').count(),0);
 await page.getByRole('navigation',{name:'Seções do módulo'}).getByRole('link',{name:'Conselho e CEO'}).click();
 await page.locator('#ceo-pendencias').waitFor({state:'attached'});
 assert.equal(await page.locator('#review-list').count(),0);
 await page.goto(PANEL_PREVIEW+'/admin/seguranca#backup-conteudo');
 await page.waitForURL(PANEL_PREVIEW+'/admin/sistema?aba=seguranca#backup-conteudo');
 await page.locator('#backup-conteudo').waitFor();
 await page.getByRole('navigation',{name:'Seções do módulo'}).getByRole('link',{name:'Automações',exact:true}).click();
 await page.locator('#rotinas').waitFor();
 assert.equal(await page.locator('#backup-conteudo').count(),0);
 const editor=await browser.newPage({viewport:{width:1280,height:900}});
 await editor.route('**/*',async route=>{
  const u=new URL(route.request().url());
  if(u.origin!==PANEL_PREVIEW)return route.abort();
  if(u.pathname==='/admin/editor')return route.fulfill({contentType:'text/html',body:HTML.get('/admin/editor')});
  if(/^\/assets\/[a-z0-9.-]+$/i.test(u.pathname)&&existsSync('.'+u.pathname)){
   const type=u.pathname.endsWith('.js')?'text/javascript':u.pathname.endsWith('.css')?'text/css':'image/svg+xml';
   return route.fulfill({contentType:type,body:u.pathname.endsWith('.js')&&!js.has(u.pathname.slice(8))?'':readFileSync('.'+u.pathname)});
  }
  return route.fulfill({json:{items:[]}});
 });
 await editor.goto(PANEL_PREVIEW+'/admin/editor#midias');
 await editor.locator('.panel-guide').waitFor();
 assert.equal(await editor.locator('a[href="#midias"]').first().count()>0,true);
 const more=editor.locator('.studio-tabs [data-workspace-more]');
 assert.equal(await more.getAttribute('open'),'');
 assert.equal(await editor.locator('#publish').getAttribute('data-panel-intent'),'decision');
 assert.equal(await editor.locator('#discard').getAttribute('data-panel-intent'),'critical');
 assert.equal(await editor.locator('#import-template').getAttribute('data-panel-intent'),'read');
 const prod='https://meccartplace.pages.dev';
 const production=await browser.newPage({viewport:{width:1280,height:900}});
 await production.route('**/*',async route=>{
  const url=new URL(route.request().url());
  if(url.origin!==prod)return route.abort();
  if(url.pathname==='/admin'){
   const {onRequestGet}=await import('../functions/admin/index.js');
   return route.fulfill({contentType:'text/html',body:await onRequestGet({request:new Request(url)}).text()});
  }
  if(url.pathname.startsWith('/assets/')&&existsSync('.'+url.pathname)&&!url.pathname.includes('..')){
   const type=url.pathname.endsWith('.js')?'text/javascript':url.pathname.endsWith('.css')?'text/css':'image/svg+xml';
   return route.fulfill({contentType:type,body:url.pathname.endsWith('.js')&&!js.has(url.pathname.slice(8))?'':readFileSync('.'+url.pathname)});
  }
  return route.fulfill({status:404,body:''});
 });
 await production.goto(prod+'/admin');
 await production.locator('html.mc-ready').waitFor();
 assert.equal(await production.locator('#admin-navigation a').count(),23);
 assert.equal(await production.locator('#command-quick').count(),0);
 console.log('Painel: '+HTML.size+' páginas, '+tabs+' abas, '+buttons+' controles classificados; navegação móvel e desktop sem gravar dados.');
}finally{await browser.close();}
