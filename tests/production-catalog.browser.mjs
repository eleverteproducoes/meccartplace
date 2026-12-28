// Production candidate catalog UI; local fixtures only, one mock PUT rejection then success.
import assert from 'node:assert/strict';
import {existsSync,readFileSync,mkdirSync} from 'node:fs';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {initialSite} from '../lib/defaults.js';
import {onRequestGet as editor} from '../functions/admin/editor.js';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE?pathToFileURL(process.env.PLAYWRIGHT_MODULE).href:'playwright');
const browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{})});
const base='https://meccartplace.pages.dev',now=Date.now();
const products=Array.from({length:23},(_,i)=>({id:'p-test'+String(i).padStart(16,'0'),name:'Teste '+String(i+1).padStart(2,'0'),category:'Áudio e fones',description:'Dados fictícios para teste de edição.',image:'/assets/product-pages/redmi-buds-6-play.jpg',link:'https://meli.la/Teste'+(i+1),visible:i<21}));
const storage='meccartplace:studio:draft:v2';
try{for(const width of [360,1280]){
 const context=await browser.newContext({viewport:{width,height:900}}),page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
 let answer='accept';page.on('dialog',d=>d[answer]());let state={revision:5,fields:structuredClone(initialSite.fields),products:structuredClone(products)},put=0,conflict=true;
 await context.route('**/*',async r=>{
  const u=new URL(r.request().url()),p=u.pathname,m=r.request().method();
  if(u.origin!==base)return r.abort();
  if(p==='/admin/editor')return r.fulfill({contentType:'text/html',body:await editor({request:new Request(u)}).text()});
  if(p==='/admin/site'){if(m==='PUT'){put++;const payload=r.request().postDataJSON();assert.equal(payload.revision,5);if(conflict){conflict=false;return r.fulfill({status:409,json:{error:'Outra versão já salva.'}})}state=structuredClone(payload);state.revision++;return r.fulfill({json:{revision:state.revision}})}return r.fulfill({json:state})}
  assert.equal(m,'GET');
  if(p==='/')return r.fulfill({contentType:'text/html',body:'<body data-site-revision="'+state.revision+'"></body>'});
  if(p==='/admin/offer-health')return r.fulfill({json:{offers:[{id:products[0].id,link:products[0].link,source:'official',amount:11000,checkedAt:now-300000},{id:products[1].id,link:products[1].link,source:'official',amount:12000,checkedAt:now-7200000}]}});
  if(p==='/api/offers')return r.fulfill({json:{offers:{},radar:{[products[2].id]:{link:products[2].link,source:'manual',amount:13000,checked:now-90000000}}}});
  if(p==='/admin/offer-history')throw Error('History without listing should not be requested');
  if(/^\/assets\/[a-z0-9/._-]+$/i.test(p)&&existsSync('.'+p))return r.fulfill({contentType:p.endsWith('.js')?'text/javascript':p.endsWith('.css')?'text/css':p.endsWith('.jpg')?'image/jpeg':'image/svg+xml',body:readFileSync('.'+p)});
  return r.fulfill({json:{items:[],alerts:[]}});
 });
 await page.goto(base+'/admin/editor#catalogo');await page.locator('#catalog-price-status').getByText('Última conferência',{exact:false}).waitFor();
 const rows=page.locator('.studio-product-row');assert.equal(await rows.count(),10);assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));assert.equal(await rows.first().locator('[data-price-state]').textContent(),'Conferido');
 assert.equal(await rows.nth(1).locator('[data-price-state]').textContent(),'Desatualizado');assert.equal(await rows.nth(2).locator('[data-price-state]').textContent(),'Desatualizado');
 await page.locator('#product-filter').selectOption('stale');assert.equal(await rows.count(),2);await page.locator('#product-filter').selectOption('all');
 if(process.env.BROWSER_ARTIFACT_DIR){mkdirSync(process.env.BROWSER_ARTIFACT_DIR,{recursive:true});await rows.first().waitFor({state:'visible'});await rows.first().scrollIntoViewIfNeeded();await page.waitForTimeout(300);await page.screenshot({animations:'disabled',path:join(process.env.BROWSER_ARTIFACT_DIR,'catalogo-'+width+'.png')});}
 await page.locator('#product-search').fill('Teste');await page.locator('#catalog-next').click();assert.match(await page.locator('#catalog-page-label').textContent(),/Página 2 de 3/);
 const drawer=page.locator('#product-detail');await rows.first().getByRole('button',{name:'Editar',exact:true}).click();await drawer.getByLabel('Nome do produto').fill('Teste 11 alterado');
 assert.match(await drawer.locator('#catalog-edit-note').textContent(),/não salvas/);
 if(process.env.BROWSER_ARTIFACT_DIR)await page.screenshot({path:join(process.env.BROWSER_ARTIFACT_DIR,'editar-produto-'+width+'.png')});
 await drawer.locator('#catalog-edit-save').click();await drawer.waitFor({state:'hidden'});
 assert.match(await page.locator('#catalog-page-label').textContent(),/Página 2 de 3/);assert.equal(await page.locator('#product-search').inputValue(),'Teste');
 let draft=await page.evaluate(k=>JSON.parse(localStorage.getItem(k)),storage);assert.equal(draft.products[10].name,'Teste 11 alterado');for(let i=0;i<23;i++)if(i!==10)assert.deepEqual(draft.products[i],products[i]);assert.equal(put,0);
 await rows.nth(1).getByRole('button',{name:'Editar',exact:true}).click();await drawer.getByLabel('Nome do produto').fill('Não salvar');answer='dismiss';await drawer.getByRole('button',{name:'Fechar edição'}).click();assert.ok(await drawer.isVisible());answer='accept';await drawer.getByRole('button',{name:'Fechar edição'}).click();await drawer.waitFor({state:'hidden'});draft=await page.evaluate(k=>JSON.parse(localStorage.getItem(k)),storage);assert.equal(draft.products[11].name,products[11].name);
 await rows.nth(1).locator('details summary').click();await rows.nth(1).getByRole('button',{name:'Excluir produto'}).click();await page.locator('#dialog-confirm').click();assert.equal(put,0);
 await page.locator('#publish').click();await page.locator('#dialog-confirm').click();await page.locator('#message').getByText('Outra versão já salva.').waitFor();assert.equal(state.products.length,23);assert.equal(put,1);
 await page.locator('#publish').click();await page.locator('#dialog-confirm').click();await page.locator('#message').getByText('Publicado!',{exact:false}).waitFor();assert.equal(state.products.length,22);assert.equal(put,2);
 for(const prod of products.filter(p=>![products[10].id,products[11].id].includes(p.id)))assert.deepEqual(state.products.find(x=>x.id===prod.id),prod);
 assert.deepEqual(errors,[]);await context.close();console.log('PASS Catálogo produção '+width+'px: 1h/24h, filtro/paginação persistidos, edição isolada, confirmação e descarte, exclusão local, PUT fictício e 409 sem sobrescrever outros itens.');
}}finally{await browser.close()}
