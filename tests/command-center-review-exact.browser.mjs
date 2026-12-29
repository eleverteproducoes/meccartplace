import assert from 'node:assert/strict';
import {readFile,stat} from 'node:fs/promises';
import {resolve,sep} from 'node:path';
import {pathToFileURL} from 'node:url';
import {onRequestGet} from '../functions/admin/revisoes.js';
const {chromium}=await import(pathToFileURL(process.env.PW_CORE).href);
const root=resolve(import.meta.dirname,'..'),base='https://feature-control-theme.meccartplace.pages.dev';
const browser=await chromium.launch({executablePath:process.env.EDGE_EXE,args:['--no-sandbox','--disable-gpu'],headless:true});
const hash='a'.repeat(64),otherHash='b'.repeat(64);
const stateVersion='c'.repeat(64);
const row=(id,reviewFingerprint=hash,kind='campaign_draft')=>({id,kind,title:'TESTE proposta '+id,status:'awaiting_review',created_at:Date.now(),author_id:'copywriter',reviewFingerprint,reviewDecisionVersion:stateVersion,actionable:true,ceoSupported:true,payload:{},votes:{},preview:{impact:'marketing',result:{label:'Pendente'},revision:17,path:[],alerts:[],editorUrl:'/admin/marketing#campanhas',changes:[]}});
try{
 for(const width of [360,1280]){
  const page=await browser.newPage({viewport:{width,height:800}});
  const posts=[],errors=[];let rows=[row('a'),row('b',otherHash)],fail=false;
  page.on('pageerror',e=>errors.push(e.message));
  page.on('dialog',dialog=>dialog.accept());
  await page.route('**/*',async route=>{
   const request=route.request(),u=new URL(request.url());
   if(u.origin!==base)return route.abort();
   if(u.pathname==='/admin/review-data'&&request.method()==='POST'){
    posts.push(request.postDataJSON());return route.fulfill({status:409,contentType:'application/json',body:'{"error":"TESTE versão mudou"}'});
   }
   if(request.method()!=='GET')return route.abort();
   if(u.pathname==='/admin/revisoes')return route.fulfill({status:200,contentType:'text/html',body:await onRequestGet({request:new Request(u)}).text()});
   if(u.pathname.startsWith('/assets/')){
    const f=resolve(root,u.pathname.slice(1));
    if(f.startsWith(root+sep)&&(await stat(f).catch(()=>null))?.isFile())return route.fulfill({status:200,contentType:f.endsWith('.js')?'application/javascript':f.endsWith('.css')?'text/css':'application/octet-stream',body:await readFile(f)});
   }
   if(u.pathname==='/admin/team-data')return route.fulfill({status:fail?503:200,contentType:'application/json',body:JSON.stringify({items:u.searchParams.get('view')==='history'?[]:rows,alerts:[]})});
   return route.fulfill({status:503,contentType:'application/json',body:'{}'});
  });
  const exact=base+'/admin/revisoes?id=a&exata=1&versao='+hash+'#propostas';
  await page.goto(exact);
  await page.locator('#review-detail').getByRole('heading',{name:'TESTE proposta a'}).waitFor();
  assert.equal(await page.locator('#review-detail').getByText('Aprovar e criar rascunho',{exact:true}).count(),1);
  assert.equal(await page.getByText('Aprovar para vitrine Preview',{exact:true}).count(),0);
  await page.locator('#review-detail').getByRole('button',{name:'Aprovar e criar rascunho'}).click();
  await page.waitForFunction(()=>document.querySelector('#review-status').textContent==='TESTE versão mudou');
  assert.equal(posts.length,1);assert.equal(posts[0].id,'a');assert.equal(posts[0].reviewFingerprint,hash);assert.equal(posts[0].reviewDecisionVersion,stateVersion);assert.equal(posts[0].revision,17);assert.ok(!Object.hasOwn(posts[0],'autoVitrine'));
  rows=[row('a',otherHash),row('b',otherHash)];
  await page.locator('#review-refresh').click();
  await page.locator('#review-detail').getByText(/A versão não corresponde/).waitFor();
  assert.equal(await page.locator('#review-detail .review-actions').count(),0);
  rows=[{...row('b'),selected_match:true}];
  await page.locator('#review-refresh').click();
  await page.getByText('A versão pedida não está nesta fila. Nenhuma outra proposta foi aberta.',{exact:true}).waitFor();
  assert.equal(await page.locator('#review-detail').isVisible(),false);
  await page.locator('#review-refresh').click();
  await page.getByText('A versão pedida não está nesta fila. Nenhuma outra proposta foi aberta.',{exact:true}).waitFor();
  assert.equal(await page.locator('#review-detail').isVisible(),false);
  rows=[row('a',null),row('b')];await page.goto(base+'/admin/revisoes?id=a&exata=1#propostas');
  await page.locator('#review-detail').getByText(/A versão não corresponde/).waitFor();
  assert.equal(await page.locator('#review-detail .review-actions').count(),0);
  rows=[row('a'),row('b')];await page.goto(exact);
  await page.locator('#review-detail').getByRole('heading',{name:'TESTE proposta a'}).waitFor();
  fail=true;await page.locator('#review-refresh').click();
  await page.waitForFunction(()=>document.querySelector('#review-status').textContent==='Fila de revisão indisponível.');
  assert.equal(await page.locator('#review-detail').isVisible(),false);
  assert.equal(posts.length,1);assert.deepEqual(errors,[]);
  console.log('PASS versão exata, ID substituto bloqueado, ausência de fingerprint, falha, refresh e rascunho sem autoVitrine · '+width+'px');
  await page.close();
 }
} finally{await browser.close();}
