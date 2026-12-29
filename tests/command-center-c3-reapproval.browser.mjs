import assert from 'node:assert/strict';
import {readFile,stat,mkdir} from 'node:fs/promises';
import {resolve,sep} from 'node:path';
import {pathToFileURL} from 'node:url';
import {onRequestGet as studio} from '../functions/admin/criativos.js';
import {onRequestGet as sala} from '../functions/admin/publicacao.js';
import {onRequestGet as review} from '../functions/admin/revisoes.js';
const {chromium}=await import(pathToFileURL(process.env.PW_CORE).href);
const base='https://feature-control-theme.meccartplace.pages.dev',root=resolve(import.meta.dirname,'..');
const browser=await chromium.launch({executablePath:process.env.EDGE_EXE,args:['--no-sandbox','--disable-gpu'],headless:true});
const proposalId='editorial-fixture',fingerprint='a'.repeat(64),decisionVersion='b'.repeat(64),pubVersion='c'.repeat(64);
const creativeId='legacy-creative',creativeVersion=12345,caption='Publicidade · criativo fictício.';
try{
 for(const width of [360,1280]){
  const page=await browser.newPage({viewport:{width,height:850}}),posts=[],errors=[];
  let proposalReceipt=false,creativeReceipt=false,confirm=false,published=false;
  page.on('dialog',d=>confirm?d.accept():d.dismiss());page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',async route=>{
   const req=route.request(),u=new URL(req.url());if(u.origin!==base)return route.abort();
   if(u.pathname.startsWith('/assets/')){
    const f=resolve(root,u.pathname.slice(1));if(!f.startsWith(root+sep)||!(await stat(f).catch(()=>null))?.isFile())return route.fulfill({status:404,body:''});
    return route.fulfill({body:await readFile(f),contentType:f.endsWith('.js')?'application/javascript':f.endsWith('.css')?'text/css':'application/octet-stream'});
   }
   const renderer={'/admin/criativos':studio,'/admin/publicacao':sala,'/admin/revisoes':review}[u.pathname];
   if(renderer)return route.fulfill({status:200,contentType:'text/html; charset=utf-8',body:await renderer({request:new Request(u.href)}).text()});
   if(u.pathname==='/admin/team-data'){
    if(u.searchParams.get('scope')==='reviews'){
     const item={id:proposalId,kind:'organic_editorial',title:'Editorial antigo TESTE',status:'applied',created_at:Date.now(),author_id:'copywriter',detail:'Rascunho histórico',reviewFingerprint:fingerprint,reviewDecisionVersion:decisionVersion,humanReceipt:proposalReceipt,actionable:false,ceoSupported:true,payload:{caption},votes:{},preview:{impact:'marketing',result:{label:'Aprovado'},revision:0,path:[],alerts:[],editorUrl:'/admin/marketing#campanhas',changes:[]}};
     return route.fulfill({json:{items:u.searchParams.get('view')==='history'?[item]:[],alerts:[]}});
    }
    if(req.method()==='POST'){posts.push(req.postDataJSON());creativeReceipt=true;}
    const c={id:creativeId,updated_at:creativeVersion,product_id:'test-prod',format:'story',status:'approved',humanReceipt:creativeReceipt,title:'Criativo antigo TESTE',caption,story_headline:'Teste',story_cta:'Teste',image_url:'',campaign_id:'story-preview',reelScript:{durationSeconds:15,scenes:[]}};
    return route.fulfill({json:{creatives:[c],insights:{catalog:[]},publishQueue:[]}});
   }
   if(u.pathname==='/admin/review-data'&&req.method()==='POST'){
    posts.push(req.postDataJSON());proposalReceipt=true;return route.fulfill({json:{ok:true,status:'applied',humanReceipt:true,detail:'Revisão humana registrada. Nada foi publicado.'}});
   }
   if(u.pathname==='/admin/review-publication'){
    if(req.method()==='POST'){
     const body=req.postDataJSON();posts.push(body);
     if(body.action==='prepare')return route.fulfill({json:{url:'https://meli.la/Teste123'}});
     if(body.action==='approve_vitrine'){published=true;return route.fulfill({json:{published:true}})}
     throw Error('Ação inesperada '+body.action);
    }
    return route.fulfill({json:{items:[{id:proposalId,kind:'organic_editorial',title:'Editorial antigo TESTE',state:proposalReceipt?'ready':'hold',reauthorize:!proposalReceipt,review:true,reviewFingerprint:fingerprint,version:pubVersion,reason:proposalReceipt?'Versão autorizada':'Reconfirme a versão.'}],automatic:published?[{id:proposalId,title:'Editorial antigo TESTE',visible:true}]:[]}});
   }
   return route.fulfill({status:503,json:{error:'Fixture indisponível'}});
  });
  await page.goto(base+'/admin/publicacao?revisao='+proposalId+'#canais-publicacao');
  await page.locator('#channel-manual summary').click();
  await page.locator('#channel-manual-status').getByRole('link',{name:'Rever aprovação da versão exata'}).waitFor();
  assert.equal(await page.locator('#channel-copy').isDisabled(),true);assert.equal(await page.locator('#channel-record').isDisabled(),true);
  assert.equal(await page.locator('#channel-direct').isVisible(),false);assert.equal(posts.length,0);
  await page.goto(base+'/admin/publicacao?revisao='+proposalId+'#decisoes-publicacao');
  const legacy=page.locator('#pub-decisions-list').getByRole('link',{name:'Rever aprovação da versão exata'});
  await legacy.waitFor();assert.equal(await page.locator('#pub-decisions-list').getByRole('button',{name:'Publicar agora na vitrine Preview'}).count(),0);
  if(process.env.C3_UI_SCREENSHOTS){await mkdir(process.env.C3_UI_SCREENSHOTS,{recursive:true});await legacy.scrollIntoViewIfNeeded();await page.screenshot({path:resolve(process.env.C3_UI_SCREENSHOTS,'legacy-reapproval-'+width+'.png')})}
  await legacy.click();await page.waitForURL('**/admin/revisoes?id='+proposalId+'&exata=1&versao='+fingerprint+'&origem=publicacao#propostas');
  const reapprove=page.locator('#review-detail').getByRole('button',{name:'Reaprovar versão exata'});
  await reapprove.waitFor();await reapprove.click();assert.equal(posts.length,0);
  confirm=true;await reapprove.click();await page.locator('#review-status').getByText(/Nova aprovação humana registrada/).waitFor();
  assert.deepEqual(posts,[{action:'reapprove_publication',id:proposalId,reviewFingerprint:fingerprint,reviewDecisionVersion:decisionVersion,confirmed:true}]);assert.equal(published,false);
  await page.goto(base+'/admin/publicacao?revisao='+proposalId+'#decisoes-publicacao');
  const publish=page.locator('#pub-decisions-list').getByRole('button',{name:'Publicar agora na vitrine Preview'});
  await publish.waitFor();confirm=false;await publish.click();await page.waitForFunction(()=>!document.querySelector('#pub-decisions-refresh').disabled);
  assert.equal(posts.at(-1).action,'prepare');assert.equal(published,false);
  confirm=true;await publish.click();await page.locator('#pub-decisions-status').getByText('Publicada na vitrine Preview.').waitFor();assert.equal(posts.at(-1).action,'approve_vitrine');assert.equal(published,true);
  await page.goto(base+'/admin/publicacao?creative='+creativeId+'&versao='+creativeVersion+'#editar-criativo');
  await page.locator('#pub-human-receipt').getByText(/Aprovação histórica sem recibo humano/).waitFor();
  assert.equal(await page.locator('#pub-dl-story').isDisabled(),true);assert.equal(await page.locator('#pub-handoff-prepare').isDisabled(),true);
  await page.locator('#pub-human-review').click();await page.waitForURL('**/admin/criativos?creative='+creativeId+'&versao='+creativeVersion+'#criativos-salvos');
  confirm=false;const creativeApprove=page.locator('#cr-list').getByRole('button',{name:'Reaprovar versão exata'});await creativeApprove.waitFor();
  const before=posts.length;await creativeApprove.click();assert.equal(posts.length,before);
  confirm=true;await creativeApprove.click();await page.locator('#cr-list').getByRole('button',{name:'Sala de Publicação'}).click();
  await page.locator('#pub-human-receipt').getByText(/Recibo humano registrado/).waitFor();
  assert.equal(await page.locator('#pub-dl-story').isDisabled(),false);assert.equal(posts.at(-1).action,'creative_status');assert.equal(posts.at(-1).confirmed,true);
  assert.deepEqual(errors,[]);
  console.log('PASS C3: reaprovação editorial exata, cancelamento, publicação separada explícita, Studio legado bloqueado e reconfirmado · '+width+'px');
  await page.close();
 }
}finally{await browser.close()}
