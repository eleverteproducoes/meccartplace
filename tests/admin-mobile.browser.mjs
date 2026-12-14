import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { existsSync,readFileSync } from 'node:fs';
import { onRequestGet as admin } from '../functions/admin/index.js';
import { onRequestGet as offers } from '../functions/admin/ofertas.js';

const require=createRequire(import.meta.url);
const {chromium}=require('playwright');
const base='https://feature-control-theme.meccartplace.pages.dev';
const body={id:'lattafa-asad',name:'Lattafa Asad EDP 100 ml',visible:true,link:'https://meli.la/asad',price:159.90};
const another={...body,id:'lattafa-yara',name:'Lattafa Yara EDP 100 ml'};
const limited={...body,referenceChecks:[{listing:true,result:'unknown',checkedAt:Date.now()}],cloudReview:{status:'insufficient',reason:'Nenhuma cotação agendada válida nas últimas 24 horas.'}};
const other={...limited,...another};
const block={productId:body.id,productName:body.name,actions:[{kind:'price_claim',status:'hold',reason:'Ainda não há cotação recente na nuvem.'}]};
const executablePath=process.env.TEST_CHROMIUM_PATH||(existsSync('/usr/lib/chromium/chromium')?'/usr/bin/chromium':undefined);
const browser=await chromium.launch({headless:true,args:['--no-sandbox'],executablePath});
try{
 const context=await browser.newContext({viewport:{width:375,height:780},isMobile:true,deviceScaleFactor:1,hasTouch:true});
 const page=await context.newPage();
 const errors=[];page.on('pageerror',err=>errors.push(err.message));
 // Exercise actual HTML and assets without live credentials, writes or real affiliate traffic.
 await page.route('**/*',async route=>{
   const url=new URL(route.request().url());
   if(url.origin!==base)return route.abort();
   const p=url.pathname;
   if(p.startsWith('/assets/')){
     const safe=/^\/assets\/[a-z0-9][a-z0-9./_-]*$/i.test(p)&&!p.includes('..');
     if(!safe||!existsSync('.'+p))return route.fulfill({status:404,body:''});
     const type=p.endsWith('.js')?'application/javascript':p.endsWith('.css')?'text/css':p.endsWith('.svg')?'image/svg+xml':'application/octet-stream';
     return route.fulfill({status:200,contentType:type,body:readFileSync('.'+p)});
   }
   if(p==='/admin'||p==='/admin/ofertas'){
     const response=(p==='/admin'?admin:offers)({request:new Request(url)});
     return route.fulfill({status:response.status,contentType:'text/html',body:await response.text()});
   }
   const data={
    '/admin/offer-health':{offers:[limited,other]},
    '/admin/offer-fallback-data':{products:[body,another],sources:[]},
    '/admin/site':{products:[body,another]},
    '/api/offers':{offers:{}},
    '/admin/operator-data':{reviews:{items:[]},agents:{items:[]}},
    '/admin/council-action-data':{items:[block]},
    '/admin/workdesk-data':{entries:[{kind:'revision',title:'Revisão 24 da vitrine',time:Date.now()}]},
   }[p];
   return route.fulfill({status:data?200:503,contentType:'application/json',body:JSON.stringify(data||{})});
 });
 await page.goto(base+'/admin');
 await page.getByRole('heading',{name:'O que fazer agora',exact:true}).waitFor();
 await page.getByText('Preview',{exact:true}).waitFor();
 const opener=page.locator('#mc-open');
 await opener.click();
 await page.getByRole('dialog',{name:'Menu de módulos'}).waitFor();
 assert.equal(await opener.getAttribute('aria-expanded'),'true');
 assert.ok(await page.locator('#mc-results a[aria-current="page"]').count());
 await page.keyboard.press('Escape');
 // Native dialog dispatches its close event on the next task in some Chromium builds.
 await page.waitForFunction(()=>document.getElementById('mc-open')?.getAttribute('aria-expanded')==='false');
 assert.equal(await opener.getAttribute('aria-expanded'),'false');
 assert.ok(await opener.evaluate(e=>e===document.activeElement));
 await page.locator('#desk-blocked').getByRole('link',{name:'Ver evidências'}).click();
 await page.getByRole('heading',{name:body.name,exact:true}).waitFor();
 assert.match(page.url(),/produto=lattafa-asad&origem=acoes#comparativo$/);
 assert.equal(await page.locator('#offer-compare-list').getByRole('heading',{name:another.name,exact:true}).count(),0);
 await page.getByText('Dados insuficientes',{exact:true}).waitFor();
 await page.getByRole('link',{name:'Consultar fontes alternativas'}).click();
 await page.waitForFunction(()=>document.querySelector('#fallback-product')?.value==='lattafa-asad');
 await page.getByRole('link',{name:'Voltar à fila de ações'}).click();
 await page.getByRole('heading',{name:'O que fazer agora',exact:true}).waitFor();
 assert.ok(page.url().endsWith('/admin#acoes'));
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>document.documentElement.clientWidth+1),false);
 for(const width of [320,760]) {
   await page.setViewportSize({width,height:780});
   await opener.click();
   await page.getByRole('dialog',{name:'Menu de módulos'}).waitFor();
   assert.equal(await page.getByRole('searchbox',{name:'Buscar módulos'}).isVisible(),true);
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>document.documentElement.clientWidth+1),false);
   await page.keyboard.press('Escape');
   await page.waitForFunction(()=>!document.getElementById('mc-finder')?.open && document.getElementById('mc-open')?.getAttribute('aria-expanded')==='false');
 }
 const desktop=await browser.newContext({viewport:{width:1280,height:900}});
 const p2=await desktop.newPage();
 await p2.route('**/*',async route=>{
   const url=new URL(route.request().url()); if(url.origin!==base)return route.abort();
   if(url.pathname==='/admin')return route.fulfill({contentType:'text/html',body:await admin({request:new Request(url)}).text()});
   if(/^\/assets\/[a-z0-9][a-z0-9._-]*$/i.test(url.pathname)&&existsSync('.'+url.pathname))
     return route.fulfill({contentType:url.pathname.endsWith('.js')?'application/javascript':'text/css',body:readFileSync('.'+url.pathname)});
   return route.fulfill({status:503,body:'{}'});
 });
 await p2.goto(base+'/admin');
 const sidebar=p2.getByRole('navigation',{name:'Administração'});
 assert.deepEqual(await sidebar.locator('summary').allTextContents(),['Início','Produtos e Preços','Marketing','Conselho','Financeiro','Configurações']);
 assert.equal(await sidebar.locator('[aria-current="page"]').count(),1);
 await p2.locator('#control-theme').selectOption('dark');
 assert.equal(await p2.locator('html').getAttribute('data-bs-theme'),'dark');
 assert.equal(errors.length,0,errors.join('\n'));
 console.log('Admin: menu e tema no desktop; 320/375/760 px, foco, bloqueio do Asad, evidências e volta no celular.');
}finally{await browser.close();}
