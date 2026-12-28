// Offline browser fixture using real Preview page, JS and styles. No real leads or offers.
import assert from 'node:assert/strict';
import {existsSync,readFileSync,mkdirSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {onRequestGet as approvals} from '../functions/admin/aprovacoes.js';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE?pathToFileURL(process.env.PLAYWRIGHT_MODULE).href:'playwright');
const base='https://feature-control-theme.meccartplace.pages.dev',listing='https://produto.mercadolivre.com.br/MLB-123456789';
const browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{})});
const context=await browser.newContext(),posts=[];let ready=true,fail=false;
const products=[{id:'fixture1',name:'Redmi Buds 6 Play preto · simulação',link:'https://meli.la/TestFixture',listing,condition:'regular',availability:'available',seller:'Loja teste',variant:'preto',last:null},
{id:'fixture2',name:'Apple USB-C 20W · simulação',link:'https://meli.la/AppleFixture',listing:'https://produto.mercadolivre.com.br/MLB-987654321',condition:'pix',availability:'unavailable',seller:'',variant:'',last:null}];
await context.route('**/*',async route=>{
 const req=route.request(),u=new URL(req.url());
 if(u.origin!==base)return route.fulfill({status:200,body:'Fixture externo, nenhuma requisição real.'});
 if(u.pathname==='/admin/aprovacoes'){const res=await approvals({request:new Request(u)});return route.fulfill({status:res.status,contentType:'text/html',body:await res.text()});}
 if(u.pathname==='/admin/browser-manual'){
  if(req.method()==='POST'){assert.equal(req.headers()['x-sync-key'],undefined);posts.push(req.postDataJSON());return route.fulfill(fail?{status:409,json:{error:'Anúncio mudou.'}}:{json:{ok:true,pending:posts.at(-1).availability==='available'}});}
  return route.fulfill({json:{ready,revision:1,products:ready?products:[]}});
 }
 if(u.pathname==='/admin/erp-data')return route.fulfill({json:{serverTime:Date.now(),products:[],decisions:[],policies:[],tasks:[],sync:[]}});
 if(u.pathname==='/admin/collection-health')return route.fulfill({json:{status:'available',updatedAt:Date.now(),paused:false,counts:{active:2,over12h:1,over24h:1,noValid:1,never:1,failed:0},items:[]}});
 if(u.pathname.startsWith('/assets/')){const file=resolve(u.pathname.slice(1));if(existsSync(file))return route.fulfill({body:readFileSync(file),contentType:u.pathname.endsWith('.css')?'text/css':u.pathname.endsWith('.svg')?'image/svg+xml':'text/javascript'});}
 return route.fulfill({status:404,body:''});
});
try{
 const p=await context.newPage();
 for(const width of [360,1280]){
  await p.setViewportSize({width,height:900});
  await p.goto(base+'/admin/aprovacoes?aba=erp&fixtureWidth='+width+'#erp-decisions-tab');
  const card=p.locator('[data-bm-card]').first(),form=card.locator('form');
  await card.waitFor();
  assert.equal(await form.locator('[name=price]').getAttribute('inputmode'),'decimal');
  assert.equal(await form.locator('[name=condition]').inputValue(),'regular');
  assert.equal(await form.locator('[name=availability]').inputValue(),'available');
  assert.equal(await form.locator('[name=listingUrl]').inputValue(),listing);
  assert.equal(await card.locator('a').getAttribute('target'),'_blank');
  assert.equal(await card.locator('a').getAttribute('href'),listing);
  assert.ok((await card.locator('a').boundingBox()).height>=44);
  const second=p.locator('[data-bm-card]').nth(1);
  assert.equal(await second.locator('[name=price]').isDisabled(),true);
  assert.equal(await second.locator('[name=condition]').inputValue(),'pix');
  assert.equal(await second.locator('[name=availability]').inputValue(),'unavailable');
  await card.scrollIntoViewIfNeeded();
  assert.equal(await p.locator('[data-browser-manual]').evaluate(el=>el.scrollWidth>el.clientWidth+2),false);
  assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth+2),false);
  const button=card.getByRole('button',{name:'Registrar cotação pendente'});
  const box=await button.boundingBox();assert.ok(box.height>=44);
  if(process.env.BROWSER_ARTIFACT_DIR){mkdirSync(process.env.BROWSER_ARTIFACT_DIR,{recursive:true});await p.locator('[data-browser-manual]').screenshot({path:join(process.env.BROWSER_ARTIFACT_DIR,'conferencia-'+width+'.png')});}
  await form.locator('[name=price]').fill('119,90');await form.locator('[name=confirmed]').check();
  fail=true;await button.click();await card.getByText('Anúncio mudou.').waitFor();assert.equal(await form.locator('[name=price]').inputValue(),'119,90');
  fail=false;await button.click();await card.getByText('Cotação pendente registrada. Revise abaixo.').waitFor();
  assert.equal(await button.isDisabled(),true);const body=posts.at(-1);assert.equal(body.price,'119,90');assert.equal(body.link,products[0].link);assert.equal(body.confirmed,true);
  assert.ok(!Object.hasOwn(body,'actor')&&!Object.hasOwn(body,'executor')&&!Object.hasOwn(body,'syncKey'));
  await second.locator('[name=confirmed]').check();await second.getByRole('button',{name:'Registrar tentativa sem preço'}).click();
  await second.getByText('Tentativa registrada sem preço; validade não renovada.').waitFor();
  assert.equal(posts.at(-1).availability,'unavailable');assert.equal(posts.at(-1).price,undefined);
  console.log('PASS Preview '+width+'px: sem overflow, toque 44px, decimal, defaults, URL, erro sem perder dados, pendente e indisponível.');
 }
 ready=false;await p.goto(base+'/admin/aprovacoes?aba=erp');await p.getByText('Migration 004 pendente.',{exact:false}).waitFor();assert.equal(await p.locator('[data-bm-card]').count(),0);
 console.log('PASS migration ausente desabilita formulário; nenhuma requisição externa real.');
}finally{await browser.close();}
