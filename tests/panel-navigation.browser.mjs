import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {adminModules,PANEL_PREVIEW} from '../assets/panel-navigation-model.js';
const require=createRequire(import.meta.url);
const {chromium}=process.env.PW_CORE?await import(pathToFileURL(process.env.PW_CORE).href):require('playwright');
const browser=await chromium.launch({headless:true,args:['--no-sandbox'],executablePath:process.env.TEST_CHROMIUM_PATH});
const HTML=new Map();
for(const path of Object.keys(adminModules)){
 const file=path.slice(7)||'index',m=await import('../functions/admin/'+file+'.js');
 const r=await m.onRequestGet({request:new Request(PANEL_PREVIEW+path),env:{}});
 HTML.set(path,await r.text());
}
const js=new Set(['admin-theme.js','control-nav.js','panel-ux.js','panel-navigation-model.js','publication-channels.js','social-browser-model.js','publishing-permissions.js']);
try{
 const page=await browser.newPage({viewport:{width:375,height:790},isMobile:true,hasTouch:true,reducedMotion:'reduce'});
 let receiptState='absent';
 const errors=[];page.on('pageerror',err=>errors.push([page.url(),err.message]));
 await page.route('**/*',async route=>{
  const request=route.request(),url=new URL(request.url()),p=url.pathname;
  if(url.origin!==PANEL_PREVIEW)return route.abort();
  if(request.method()!=='GET')throw Error('O teste de navegação não deve gravar dados.');
  if(p==='/admin/publicacao'&&url.search){
   const {onRequestGet}=await import('../functions/admin/publicacao.js');
   return route.fulfill({contentType:'text/html',body:await onRequestGet({request:new Request(url)}).text()});
  }
  if(HTML.has(p))return route.fulfill({contentType:'text/html',body:HTML.get(p)});
  if(/^\/assets\/[a-z0-9.-]+$/i.test(p)&&existsSync('.'+p)){
   const file=p.slice(8),type=p.endsWith('.js')?'text/javascript':p.endsWith('.css')?'text/css':'image/svg+xml';
   return route.fulfill({contentType:type,body:p.endsWith('.js')&&!js.has(file)?'':readFileSync('.'+p)});
  }
  if(p==='/admin/review-publication'){
   const row={id:'og-teste',title:'Peça fictícia',kind:'organic_editorial',version:'b'.repeat(64),reviewFingerprint:'a'.repeat(64)};
   return route.fulfill({json:{items:receiptState==='absent'?[]:[{...row,state:receiptState==='ready'?'ready':'hold',reauthorize:receiptState==='legacy'}],alerts:[]}});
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
 await page.goto(PANEL_PREVIEW+'/admin/financeiro');
 await page.locator('.panel-workspace-nav').waitFor();
 assert.deepEqual(await page.locator('.panel-workspace-nav>a').allTextContents(),['Pendências','Lançamentos','Fluxo de caixa']);
 await page.getByRole('button',{name:'Menu de módulos'}).click();
 const menu=page.getByRole('dialog',{name:'Menu de módulos'});
 const search=menu.getByRole('searchbox',{name:'Buscar módulos'});
 await search.fill('bases dos agentes');
 await menu.getByRole('link',{name:'Bases dos Agentes',exact:true}).waitFor();
 await search.fill('registrar shopee');
 await menu.getByRole('link',{name:'Registrar Shopee',exact:true}).click();
 await page.locator('#links-shopee').waitFor({state:'visible'});
 assert.equal(await page.locator('.panel-workspace-nav a[aria-current="location"]').getAttribute('href'),'#links-shopee');
 await page.goto(PANEL_PREVIEW+'/admin/publicacao?revisao=og-teste#canais-publicacao');
 await page.getByRole('heading',{name:'Publicar por canal'}).waitFor({state:'visible'});
 await page.locator('#channel-manual summary').click();
 await page.locator('#channel-manual-status').getByText('Não há uma versão liberada para envio manual, ou o envio já foi registrado.').waitFor();
 assert.equal(await page.locator('#channel-direct').isVisible(),false);
 assert.equal(await page.locator('#channel-copy').isDisabled(),true);
 assert.equal(await page.locator('#channel-record').isDisabled(),true);
 receiptState='legacy';await page.reload();
 await page.locator('#channel-manual summary').click();
 const exact=page.getByRole('link',{name:'Rever aprovação da versão exata'});
 await exact.waitFor();assert.equal(await exact.getAttribute('href'),'/admin/revisoes?id=og-teste&exata=1&versao='+'a'.repeat(64)+'&origem=publicacao#propostas');
 assert.equal(await page.locator('#channel-direct').isVisible(),false);
 receiptState='ready';await page.reload();
 await page.getByRole('link',{name:'Conferir Feed do Instagram'}).waitFor();
 assert.equal(await page.locator('#channel-copy').isDisabled(),false);
 assert.equal(await page.getByRole('link',{name:'Conferir Feed do Instagram'}).getAttribute('href'),'/admin/instagram-feed-preview?revisao=og-teste');
 await page.getByLabel('Canal e formato').selectOption('facebook');
 await page.locator('#channel-mode').getByText('Prévia · envio manual',{exact:true}).waitFor();
 await page.locator('#channel-detail').getByText(/Publicação direta desativada/).waitFor();
 assert.equal(await page.getByRole('link',{name:'Conferir post do Facebook'}).getAttribute('href'),'/admin/instagram-feed-preview?revisao=og-teste&canal=facebook');
 await page.getByLabel('Canal e formato').selectOption('youtube');
 await page.getByRole('link',{name:'Abrir YouTube Studio'}).waitFor();
 assert.equal(await page.locator('#channel-direct').isVisible(),false);
 assert.equal(await page.locator('#pub-meta-check').count(),0);
 assert.equal(await page.locator('main a[href="#canais-publicacao"]').count(),1);
 await page.goto(PANEL_PREVIEW+'/admin/conexoes#canais');
 await page.getByText('Publicação direta desativada. Use a Meta Business Suite manualmente.',{exact:true}).waitFor();
 assert.equal(await page.getByRole('link',{name:'Autorizar publicação no Facebook'}).count(),0);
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
 assert.equal(await editor.locator('#publish').getAttribute('data-panel-intent'),'write');
 assert.equal(await editor.locator('#discard').getAttribute('data-panel-intent'),'critical');
 assert.equal(await editor.locator('#import-template').getAttribute('data-panel-intent'),'read');
 console.log('Painel: '+HTML.size+' páginas, '+tabs+' abas, '+buttons+' controles classificados; navegação móvel e desktop sem gravar dados.');
}finally{await browser.close();}
