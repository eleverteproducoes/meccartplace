import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {existsSync,readFileSync} from 'node:fs';
import {browserManualView} from '../lib/browser-manual-view.js';
const require=createRequire(import.meta.url);
const {chromium}=process.env.PW_CORE?await import(pathToFileURL(process.env.PW_CORE).href):require('playwright');
const executablePath=process.env.TEST_CHROMIUM_PATH||(existsSync('/usr/lib/chromium/chromium')?'/usr/bin/chromium':undefined);
const browser=await chromium.launch({headless:true,args:['--no-sandbox'],executablePath});
const base='https://feature-control-theme.meccartplace.pages.dev';
const product={id:'redmi-buds-6-play',name:'Produto teste',link:'https://meli.la/TestFixture',condition:'regular',availability:'available'};
const listing='https://produto.mercadolivre.com.br/MLB-123456789';
try{
 for(const width of [360,1280]){
  const page=await browser.newPage({viewport:{width,height:850}});
  let schemaReady=false,auditReady=false,observed='a'.repeat(64),verified=false,posts=0;
  await page.route('**/*',async route=>{
   const u=new URL(route.request().url());
   if(u.origin!==base)return route.abort();
   if(u.pathname==='/admin/aprovacoes')return route.fulfill({contentType:'text/html',body:'<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/assets/admin.css"><link rel="stylesheet" href="/assets/browser-manual.css">'+browserManualView()+'<script type="module" src="/assets/browser-manual.js"></script>'});
   if(u.pathname.startsWith('/assets/')){
    if(!/^\/assets\/[a-z0-9][a-z0-9./_-]*$/i.test(u.pathname)||u.pathname.includes('..')||!existsSync('.'+u.pathname))return route.fulfill({status:404,body:''});
    return route.fulfill({contentType:u.pathname.endsWith('.js')?'application/javascript':'text/css',body:readFileSync('.'+u.pathname)});
   }
   if(u.pathname==='/admin/browser-manual'){
    if(route.request().method()==='POST'){
     const payload=route.request().postDataJSON();posts++;
     assert.equal(payload.action,'verify_link');assert.equal(payload.observation,observed);
     assert.equal(payload.listingUrl,listing);assert.equal(payload.confirmed,true);
     if(posts===1){observed='b'.repeat(64);return route.fulfill({status:409,json:{error:'A versão do vínculo mudou. Atualize a fila.'}});}
     verified=true;return route.fulfill({json:{ok:true,verified:true}});
    }
    if(!schemaReady)return route.fulfill({json:{ready:false,products:[]}});
    return route.fulfill({json:{ready:true,revision:1,linkAuditReady:auditReady,products:[{...product,listing:verified?listing:'',linkObservation:auditReady?observed:null,last:null}]}});
   }
   return route.fulfill({json:{}});
  });
  await page.goto(base+'/admin/aprovacoes#fila-hoje');
  const section=page.locator('[data-browser-manual]'),form=section.locator('[data-bm-link]'),button=form.locator('.bm-submit');
  await section.getByText(/migrations 004 e 013/).waitFor();
  assert.equal(await form.count(),0,'schema 013 pendente não pode liberar o formulário');assert.equal(posts,0);
  schemaReady=true;await section.locator('[data-bm-refresh]').click();
  await form.waitFor({state:'attached'});
  await section.getByText('Conferir vínculo',{exact:true}).click();
  assert.equal(await button.isDisabled(),true,'absent migration disables proof only');
  auditReady=true;await section.locator('[data-bm-refresh]').click();
  await page.waitForFunction(()=>document.querySelector('[data-bm-link]')?.dataset.linkObservation==='a'.repeat(64));
  await section.getByText('Conferir vínculo',{exact:true}).click();
  await form.locator('[name=listingUrl]').fill(listing);await form.locator('[name=confirmed]').check();await button.click();
  await form.getByText('A versão do vínculo mudou. Atualize a fila.').waitFor();
  assert.equal(await button.isDisabled(),true);assert.equal(await form.locator('[name=confirmed]').isChecked(),false);
  await section.locator('[data-bm-refresh]').click();
  await page.waitForFunction(()=>document.querySelector('[data-bm-link]')?.dataset.linkObservation==='b'.repeat(64));
  await section.getByText('Conferir vínculo',{exact:true}).click();
  await form.locator('[name=listingUrl]').fill(listing);await form.locator('[name=confirmed]').check();await button.click();
  await section.locator('[data-bm-form]').waitFor();assert.equal(posts,2);
  console.log('C4 Fila vínculo '+width+'px: migration 013/010 ausentes, stale, atualização e cotação separada OK (simulado)');
  await page.close();
 }
}finally{await browser.close();}
