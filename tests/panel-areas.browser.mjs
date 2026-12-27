import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {previewNavigation,PANEL_PREVIEW} from '../assets/panel-navigation-model.js';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE?pathToFileURL(process.env.PLAYWRIGHT_MODULE).href:'playwright');
const browser=await chromium.launch({headless:true,...(process.env.EDGE_EXECUTABLE?{executablePath:process.env.EDGE_EXECUTABLE}:{})});
const prod='https://meccartplace.pages.dev';
const urls=[...previewNavigation.flatMap(([,links])=>links.map(([href])=>href))];
const js=new Set(['admin-theme.js','control-nav.js','panel-ux.js','panel-navigation-model.js','admin-route-model.js','admin-route-compat.js','panel-areas.js']);
async function fixture(viewport,origin=PANEL_PREVIEW){
 const page=await browser.newPage({viewport,reducedMotion:'reduce'});const errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/*',async r=>{
  const u=new URL(r.request().url());if(u.origin!==origin)return r.abort();
  assert.equal(r.request().method(),'GET','no real writes');
  if(/^\/admin(?:\/[a-z-]+)?$/.test(u.pathname)){
   const file=u.pathname.slice(7)||'index';
   if(existsSync('functions/admin/'+file+'.js')){
    const m=await import('../functions/admin/'+file+'.js');
    if(m.onRequestGet){const res=await m.onRequestGet({request:new Request(u),env:{}});return r.fulfill({status:res.status,contentType:'text/html',body:await res.text()});}
   }
  }
  if(/^\/assets\/[a-z0-9.-]+$/i.test(u.pathname)&&existsSync('.'+u.pathname)){
   const name=u.pathname.slice(8),type=name.endsWith('.js')?'text/javascript':name.endsWith('.css')?'text/css':'image/svg+xml';
   return r.fulfill({contentType:type,body:name.endsWith('.js')&&!js.has(name)?'':readFileSync('.'+u.pathname)});
  }
  return r.fulfill({json:{items:[],alerts:[]}});
 });
 return {page,errors};
}
async function visibleLinks(page){return page.locator('#admin-navigation a:not([hidden])').evaluateAll(a=>a.map(x=>x.getAttribute('href')).sort())}
const fixed=['/admin','/admin/aprovacoes#propostas','/admin/publicacao#decisoes-publicacao'];
const expected={
 loja:[...fixed,'/admin/editor#catalogo','/admin/ofertas','/admin/parceiros'],
 conteudo:[...fixed,'/admin/publicacao?aba=campanhas#fluxo','/admin/criativos','/admin/conexoes','/admin/equipe'],
 dinheiro:[...fixed,'/admin/financeiro','/admin/financeiro?aba=inteligencia#prioridades'],
 ajustes:[...fixed,'/admin/erp','/admin/sistema#rotinas','/admin/sistema?aba=seguranca#saude-plataforma','/admin/sistema?aba=infraestrutura#servicos','/admin/editor#conteudo']
};
try{
 const {page,errors}=await fixture({width:1280,height:900});
 await page.goto(PANEL_PREVIEW+'/admin/editor#catalogo');
 await page.locator('html.mc-ready.mc-areas').waitFor();
 const rail=page.locator('.mc-rail');assert.ok(await rail.isVisible());
 for(const [area,links] of Object.entries(expected)){
  await rail.locator('button[data-area="'+area+'"]').click();
  assert.deepEqual(await visibleLinks(page),links.sort(),area);
  assert.equal(await rail.locator('[aria-pressed=true]').getAttribute('data-area'),area);
 }
 assert.equal(await page.locator('#admin-navigation a').count(),urls.length);
 await page.keyboard.press('Control+k');const dialog=page.locator('#mc-finder');await dialog.waitFor();
 await dialog.locator('#mc-query').fill('metricas das redes');
 assert.ok(await dialog.locator('a[href="/admin/conexoes#metricas-redes"]').count());
 await dialog.locator('button[aria-label="Fechar menu"]').click();
 await page.goto(PANEL_PREVIEW+'/admin/financeiro');await page.locator('.mc-rail button[data-area=dinheiro][aria-pressed=true]').waitFor();
 await page.goto(PANEL_PREVIEW+'/admin/inteligencia#prioridades');await page.locator('.mc-rail button[data-area=dinheiro][aria-pressed=true]').waitFor();assert.ok(page.url().includes('/admin/financeiro?aba=inteligencia'));
 await page.goto(PANEL_PREVIEW+'/admin/publicacao?aba=campanhas#fluxo');await page.locator('.mc-rail button[data-area=conteudo][aria-pressed=true]').waitFor();await page.goto(PANEL_PREVIEW+'/admin/sistema?aba=seguranca#saude-plataforma');await page.locator('.mc-rail button[data-area=ajustes][aria-pressed=true]').waitFor();assert.equal(await page.locator('#admin-navigation a[aria-current=page]').getAttribute('href'),'/admin/sistema?aba=seguranca#saude-plataforma');await page.goto(PANEL_PREVIEW+'/admin/editor#conteudo');await page.locator('.mc-rail button[data-area=ajustes][aria-pressed=true]').waitFor();
 await page.evaluate(()=>location.hash='catalogo');await page.locator('.mc-rail button[data-area=loja][aria-pressed=true]').waitFor();
 await page.setViewportSize({width:390,height:844});await page.waitForFunction(()=>!document.querySelector('#admin-navigation [hidden]'));
 assert.equal(await rail.isVisible(),false);assert.deepEqual(await visibleLinks(page),urls.sort());
 await page.getByRole('button',{name:'Menu de módulos'}).click();await dialog.locator('#mc-query').fill('bases dos agentes');await dialog.getByRole('link',{name:'Bases dos Agentes',exact:true}).waitFor();
 await dialog.locator('button[aria-label="Fechar menu"]').click();
 for(const width of [760,761,1024,1280]){
  await page.setViewportSize({width,height:844});await page.waitForTimeout(80);
  assert.equal(await rail.isVisible(),width>760);
  if(width<=760)assert.deepEqual(await visibleLinks(page),urls.sort());
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'overflow at '+width);
 }
 assert.deepEqual(errors,[]);
 await page.close();
 const pm=await fixture({width:1280,height:900},prod);
 await pm.page.goto(prod+'/admin');await pm.page.locator('html.mc-ready').waitFor();
 assert.equal(await pm.page.locator('.mc-rail').count(),0);assert.equal(await pm.page.locator('#admin-navigation a').count(),23);assert.deepEqual(pm.errors,[]);await pm.page.close();
 console.log('4 áreas, 17 links e 3 atalhos fixos, Ctrl+K, hash/aliases, 390/760/761/1024/1280 px, produção sem rail: OK');
} finally{await browser.close();}
