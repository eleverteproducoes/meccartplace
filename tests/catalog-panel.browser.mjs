import assert from 'node:assert/strict';
import {existsSync,readFileSync,mkdirSync} from 'node:fs';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {initialSite} from '../lib/defaults.js';
import {onRequestGet as editor} from '../functions/admin/editor.js';
import {PANEL_PREVIEW as base} from '../assets/panel-navigation-model.js';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE?pathToFileURL(process.env.PLAYWRIGHT_MODULE).href:'playwright');
const browser=await chromium.launch({headless:true,...(process.env.EDGE_EXECUTABLE?{executablePath:process.env.EDGE_EXECUTABLE}:{})});
const now=Date.now(),img=['/assets/product-pages/redmi-buds-6-play.jpg','/assets/product-pages/apple-usbc-20w.jpg','/assets/product-pages/samsung-windfree.jpg'];
const profiles=['Fone sem fio','Carregador USB-C','Ar-condicionado'];
const products=Array.from({length:23},(_,i)=>({id:'p-test'+String(i).padStart(16,'0'),name:'Teste '+String(i+1).padStart(2,'0')+' · '+profiles[i%3],category:['Áudio e fones','Acessórios para celular','Climatização'][i%3],description:'Produto de demonstração para validação da interface. Nenhuma oferta real.',image:img[i%3],link:'https://meli.la/Teste'+(i+1),visible:i<21}));
const fixture=()=>({revision:5,fields:structuredClone(initialSite.fields),products:structuredClone(products)});
const storageKey='meccartplace:studio:draft:v2';
const screen=process.env.CATALOG_SCREENSHOT_DIR;if(screen)mkdirSync(screen,{recursive:true});
try{
for(const width of [1280,390]){
 const context=await browser.newContext({viewport:{width,height:width===390?844:900},reducedMotion:'reduce'});
 await context.addInitScript(()=>localStorage.setItem('meccartplace:control-theme:v1','dark'));
 const page=await context.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));let state=fixture(),put=0,conflict=true,failed=false;
 await context.route('**/*',async r=>{
  const u=new URL(r.request().url()),p=u.pathname,method=r.request().method();
  if(u.origin!==base)return r.abort();
  if(p==='/admin/editor')return r.fulfill({contentType:'text/html',body:await editor({request:new Request(u)}).text()});
  if(p==='/admin/site'){
   if(method==='PUT'){put++;const data=r.request().postDataJSON();assert.equal(data.revision,5);
    if(conflict){conflict=false;return r.fulfill({status:409,json:{error:'Outra versão já foi salva.'}})}
    state=structuredClone(data);state.revision++;return r.fulfill({json:{revision:state.revision}});
   }
   assert.equal(method,'GET');return r.fulfill({json:state});
  }
  assert.equal(method,'GET','fixture only, no external writes');
  if(p==='/')return r.fulfill({contentType:'text/html',body:'<body data-site-revision="'+state.revision+'"></body>'});
  if(p==='/admin/offer-health')return failed?r.fulfill({status:503,json:{error:'fixture'}}):r.fulfill({json:{offers:[
   {id:products[0].id,link:products[0].link,source:'official',amount:11391,checkedAt:now-300000},
   {id:products[3].id,link:products[3].link,source:'manual',amount:7890,checkedAt:now-10000}
  ]}});
  if(p==='/api/offers')return failed?r.fulfill({status:503,json:{error:'fixture'}}):r.fulfill({json:{offers:{},radar:{[products[1].id]:{link:products[1].link,source:'manual',amount:15990,checked:now-90000000}}}});
  if(p==='/admin/offer-history')return r.fulfill({json:{rows:u.searchParams.get('product')===products[2].id?[{source:'official',amount:189900,checked_at:now-7200000}]:[]}});
  if(/^\/assets\/[a-z0-9/._-]+$/i.test(p)&&existsSync('.'+p))return r.fulfill({contentType:p.endsWith('.js')?'text/javascript':p.endsWith('.css')?'text/css':p.endsWith('.jpg')?'image/jpeg':'image/svg+xml',body:readFileSync('.'+p)});
  return r.fulfill({json:{items:[],alerts:[]}});
 });
 await page.goto(base+'/admin/editor#catalogo');
 await page.locator('#catalog-price-status').getByText('Última conferência',{exact:false}).waitFor();
 const rows=page.locator('.studio-product-row');assert.equal(await rows.count(),10);
 await page.locator('#add').click();await page.locator('#product-detail').getByLabel('Nome do produto').fill('Novo teste não salvo');await page.locator('#product-detail').getByRole('button',{name:'Fechar edição'}).click();await page.locator('#dialog-confirm').click();await page.locator('#product-detail').waitFor({state:'hidden'});assert.equal(await page.evaluate(k=>localStorage.getItem(k),storageKey),null);assert.equal(put,0);
 await page.locator('.studio-tabs a[href="#importar"]').click();
 await page.locator('#import-file').setInputFiles({name:'teste.csv',mimeType:'text/csv',buffer:Buffer.from('nome;categoria;descricao;imagem;link;visivel\nTeste importado;Áudio e fones;Dados simulados;'+img[0]+';https://meli.la/TesteCSV;sim','utf8')});
 await page.locator('#import-apply').getByText('Adicionar 1 ao rascunho',{exact:true}).waitFor();await page.locator('#import-apply').click();
 assert.equal(await page.evaluate(k=>JSON.parse(localStorage.getItem(k)).products.length,storageKey),24);assert.equal(put,0);
 await page.locator('#discard').click();await page.locator('#dialog-confirm').click();await page.locator('.studio-tabs a[href="#catalogo"]').click();await page.locator('#catalog-count').getByText('23 de 23 produtos',{exact:true}).waitFor();
 assert.match(await page.locator('#catalog-page-label').textContent(),/Página 1 de 3/);
 assert.equal(await rows.nth(0).locator('[data-price-state]').textContent(),'Conferido');
 assert.equal(await rows.nth(1).locator('[data-price-state]').textContent(),'Desatualizado');
 assert.equal(await rows.nth(2).locator('[data-price-state]').textContent(),'Desatualizado');
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'catalog overflow '+width);
 if(width===1280){for(const w of [320,375,760,761,1024,1280]){await page.setViewportSize({width:w,height:900});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'catalog overflow '+w)}}
 assert.equal(await page.locator('html').getAttribute('data-bs-theme'),'dark');
 if(screen){if(width===390){await page.screenshot({path:join(screen,'produtos-celular-inicio.png')});await page.locator('#catalogo').evaluate(e=>e.scrollIntoView({block:'start'}))}await page.screenshot({path:join(screen,width===390?'produtos-celular.png':'produtos-desktop.png')});}
 const staleDate=await rows.nth(1).locator('.catalog-price small').textContent();failed=true;await page.locator('#catalog-price-refresh').click();await page.locator('#catalog-price-status').getByText('Parte das consultas falhou',{exact:false}).waitFor();assert.equal(await rows.nth(1).locator('.catalog-price small').textContent(),staleDate);assert.equal(await rows.nth(1).locator('[data-price-state]').textContent(),'Desatualizado');failed=false;await page.locator('#catalog-price-refresh').click();await page.locator('#catalog-price-status').getByText('Última conferência',{exact:false}).waitFor();
 await page.locator('#product-filter').selectOption('stale');assert.equal(await rows.count(),2);
 await page.locator('#product-filter').selectOption('all');await page.locator('#product-search').fill('Teste');
 await page.locator('#catalog-next').click();assert.match(await page.locator('#catalog-page-label').textContent(),/Página 2 de 3/);
 const product=rows.first(),name=products[10].name;assert.ok(await product.getByText(name,{exact:true}).isVisible());
 await product.getByRole('button',{name:'Editar',exact:true}).click();
 const drawer=page.locator('#product-detail');await drawer.waitFor();
 await drawer.getByLabel('Nome do produto').fill(name+' alterado');
 assert.match(await drawer.locator('#catalog-edit-note').textContent(),/não salvas/);
 if(screen)await page.screenshot({path:join(screen,width===390?'edicao-celular.png':'edicao-desktop.png')});
 await drawer.locator('#catalog-edit-save').click();await drawer.waitFor({state:'hidden'});
 assert.equal(await page.locator('#product-search').inputValue(),'Teste');assert.equal(await page.locator('#product-filter').inputValue(),'all');
 assert.match(await page.locator('#catalog-page-label').textContent(),/Página 2 de 3/);
 let draft=await page.evaluate(k=>JSON.parse(localStorage.getItem(k)),storageKey);
 assert.equal(draft.products[10].name,name+' alterado');
 for(let i=0;i<products.length;i++)if(i!==10)assert.deepEqual(draft.products[i],products[i]);
 assert.equal(put,0);
 await rows.nth(1).getByRole('button',{name:'Editar',exact:true}).click();await drawer.getByLabel('Nome do produto').fill('Mudança descartada');
 await drawer.getByRole('button',{name:'Fechar edição'}).click();await page.locator('#studio-dialog').waitFor();
 await page.locator('#dialog-cancel').click();assert.ok(await drawer.isVisible());
 await drawer.getByRole('button',{name:'Fechar edição'}).click();await page.locator('#dialog-confirm').click();await drawer.waitFor({state:'hidden'});
 draft=await page.evaluate(k=>JSON.parse(localStorage.getItem(k)),storageKey);assert.equal(draft.products[11].name,products[11].name);
 const candidate=rows.nth(1);
 await candidate.locator('details summary').click();await candidate.getByRole('button',{name:'Excluir produto'}).click();await page.locator('#dialog-cancel').click();assert.equal(await rows.count(),10);
 await candidate.locator('details summary').click();await candidate.getByRole('button',{name:'Excluir produto'}).click();await page.locator('#dialog-confirm').click();assert.equal(put,0);
 draft=await page.evaluate(k=>JSON.parse(localStorage.getItem(k)),storageKey);assert.equal(draft.products.length,22);assert.ok(!draft.products.some(p=>p.id===products[11].id));
 await page.locator('#publish').click();await page.locator('#dialog-cancel').click();assert.equal(put,0);
 await page.locator('#publish').click();await page.locator('#dialog-confirm').click();await page.locator('#message').getByText('Outra versão já foi salva.',{exact:true}).waitFor();assert.equal(put,1);assert.equal(state.products.length,23);
 await page.locator('#publish').click();await page.locator('#dialog-confirm').click();await page.locator('#message').getByText('Publicado!',{exact:false}).waitFor();assert.equal(put,2);
 assert.equal(state.products.length,22);assert.equal(state.products.find(p=>p.id===products[10].id).name,name+' alterado');
 for(const p of products.filter(p=>![products[10].id,products[11].id].includes(p.id)))assert.deepEqual(state.products.find(x=>x.id===p.id),p);
 if(width===1280){
  const second=await context.newPage();await second.goto(base+'/admin/editor#catalogo');await second.locator('.studio-product-row').first().getByRole('button',{name:'Editar',exact:true}).click();await second.locator('#product-detail').getByLabel('Nome do produto').fill('Teste 01 · Rascunho em outra aba');await second.locator('#catalog-edit-save').click();await second.locator('#product-detail').waitFor({state:'hidden'});
  await page.locator('#message').getByText('Outro acesso alterou o rascunho.',{exact:false}).waitFor();
  await rows.first().getByRole('button',{name:'Editar',exact:true}).click();await drawer.getByLabel('Nome do produto').fill('Tentativa concorrente');await drawer.locator('#catalog-edit-save').click();await drawer.locator('#catalog-edit-note').getByText('Outro rascunho mudou.',{exact:false}).waitFor();assert.equal(await page.evaluate(k=>JSON.parse(localStorage.getItem(k)).products[0].name,storageKey),'Teste 01 · Rascunho em outra aba');assert.equal(put,2);await second.close();
 }
 assert.deepEqual(errors,[]);
 await context.close();console.log('Catálogo '+width+'px: filtro e paginação, preços, edição isolada, descarte, exclusão e PUT simulado/409: OK');
}
}finally{await browser.close()}
