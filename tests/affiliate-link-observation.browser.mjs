import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { existsSync,readFileSync } from 'node:fs';
import { onRequestGet as marketing } from '../functions/admin/marketing.js';

const require=createRequire(import.meta.url);
const {chromium}=process.env.PW_CORE?await import(pathToFileURL(process.env.PW_CORE).href):require('playwright');
const base='https://feature-control-theme.meccartplace.pages.dev';
const executablePath=process.env.TEST_CHROMIUM_PATH||(existsSync('/usr/lib/chromium/chromium')?'/usr/bin/chromium':undefined);
const browser=await chromium.launch({headless:true,args:['--no-sandbox'],executablePath});
const link='https://meli.la/TestFixture',listing='https://produto.mercadolivre.com.br/MLB-123456789';
try{
 for(const width of [360,1280]){
  const page=await browser.newPage({viewport:{width,height:900}});
  let observed='a'.repeat(64),posts=0,confirmed=false;
  await page.route('**/*',async route=>{
   const u=new URL(route.request().url());
   if(u.origin!==base)return route.abort();
   if(u.pathname.startsWith('/assets/')){
    if(!/^\/assets\/[a-z0-9][a-z0-9./_-]*$/i.test(u.pathname)||u.pathname.includes('..')||!existsSync('.'+u.pathname))return route.fulfill({status:404,body:''});
    const type=u.pathname.endsWith('.js')?'application/javascript':u.pathname.endsWith('.css')?'text/css':u.pathname.endsWith('.svg')?'image/svg+xml':'application/octet-stream';
    return route.fulfill({contentType:type,body:readFileSync('.'+u.pathname)});
   }
   if(u.pathname==='/admin/marketing'){
    const response=marketing({request:new Request(u)});
    const html=await response.text();
    const section=html.match(/<section id="links-afiliado"[\s\S]*?<\/section>/)?.[0];
    assert.ok(section);
    return route.fulfill({status:response.status,contentType:'text/html',body:'<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="/assets/admin.css">'+section+'<script type="module" src="/assets/affiliate-link-guard-ui.js"></script>'});
   }
   if(u.pathname==='/admin/affiliate-link-guard'){
    if(route.request().method()==='POST'){
     const payload=route.request().postDataJSON();posts++;
     assert.deepEqual(payload,{action:'verify',scope:'catalog',productId:'lattafa-asad',link,observation:observed,listing,confirmed:true});
     if(posts===1){observed='b'.repeat(64);return route.fulfill({status:409,json:{code:'stale_observation',error:'A versão conferida mudou. Atualize a lista.'}});}
     confirmed=true;observed='c'.repeat(64);
    }
    return route.fulfill({json:{auditReady:true,products:[{id:'lattafa-asad',name:'Asad 100 ml (teste)',link,listing:confirmed?listing:'',confirmed,observation:observed}],shopee:[]}});
   }
   return route.fulfill({json:{}});
  });
  await page.goto(base+'/admin/marketing?produto=lattafa-asad#links-afiliado');
  const form=page.locator('#links-afiliado'),select=form.locator('#release-item'),button=form.locator('#release-save'),check=form.locator('#release-confirm');
  await select.locator('option[value="catalog:lattafa-asad"]').waitFor({state:'attached'});
  await select.selectOption('catalog:lattafa-asad');
  await form.locator('#release-listing').fill(listing);
  await check.check();await button.click();
  await form.getByText('A versão conferida mudou. Atualize a lista.').waitFor();
  assert.equal(await button.isDisabled(),true);
  assert.equal(await check.isChecked(),false);
  await form.locator('#release-refresh').click();
  await page.waitForFunction(()=>!document.querySelector('#release-save')?.disabled);
  await form.locator('#release-listing').fill(listing);
  await check.check();await button.click();
  await form.getByText('Link conferido. A publicação continua manual.').waitFor();
  assert.equal(posts,2);
  assert.equal(await check.isChecked(),false);
  await page.close();
  console.log('Conferência observada: stale + refresh + confirmação, '+width+'px, OK (tráfego simulado)');
 }
}finally{await browser.close();}
