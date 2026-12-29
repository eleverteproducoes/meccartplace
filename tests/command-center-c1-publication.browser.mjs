import assert from 'node:assert/strict';
import {readFile,stat} from 'node:fs/promises';
import {resolve,sep} from 'node:path';
import {pathToFileURL} from 'node:url';
import {onRequestGet as studio} from '../functions/admin/criativos.js';
import {onRequestGet as sala} from '../functions/admin/publicacao.js';
const {chromium}=await import(pathToFileURL(process.env.PW_CORE).href);
const base='https://feature-control-theme.meccartplace.pages.dev',root=resolve(import.meta.dirname,'..');
const browser=await chromium.launch({executablePath:process.env.EDGE_EXE,args:['--no-sandbox','--disable-gpu'],headless:true});
const id='cr-fixture1',version=12345,caption='Publicidade · criativo ficcional de teste.';
try{
 for(const width of [360,1280]){
  const page=await browser.newPage({viewport:{width,height:850}}),posts=[],errors=[];
  let approved=false,stale=false,confirm=false;
  page.on('dialog',dialog=>confirm?dialog.accept():dialog.dismiss());page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',async route=>{
   const req=route.request(),u=new URL(req.url());if(u.origin!==base)return route.abort();
   if(u.pathname.startsWith('/assets/')){const f=resolve(root,u.pathname.slice(1));if(!f.startsWith(root+sep)||!(await stat(f).catch(()=>null))?.isFile())return route.fulfill({status:404,body:''});
    return route.fulfill({body:await readFile(f),contentType:f.endsWith('.js')?'application/javascript':f.endsWith('.css')?'text/css':f.endsWith('.svg')?'image/svg+xml':'application/octet-stream'});}
   if(u.pathname==='/admin/criativos'||u.pathname==='/admin/publicacao'){
    const fn=u.pathname==='/admin/criativos'?studio:sala;
    return route.fulfill({status:200,contentType:'text/html; charset=utf-8',body:await fn({request:new Request(u.href)}).text()});
   }
   if(u.pathname==='/admin/team-data'){
    if(req.method()==='POST'){
     posts.push(req.postDataJSON());approved=true;
    }
    const creative={id,updated_at:stale?version+1:version,product_id:'test-prod',format:'story',status:approved?'approved':'pending_review',humanReceipt:approved&&!stale,title:'Criativo TESTE',caption,story_headline:'Teste',story_cta:'Teste',image_url:'',campaign_id:'story-preview',reelScript:{durationSeconds:15,scenes:[]}};
    return route.fulfill({json:{creatives:[creative],insights:{catalog:[]},publishQueue:[]}});
   }
   if(u.pathname==='/admin/publication-handoff'){
    const body=req.postDataJSON();posts.push(body);
    return route.fulfill({json:body.action==='prepare'?{packet:{id,version,caption,shareUrl:'https://meli.la/Teste123',channel:'facebook',status:'approved',destination:'https://business.facebook.com/',affiliateVerified:true}}:{ok:true}});
   }
   return route.fulfill({status:503,json:{error:'fixture indisponível'}});
  });
  await page.goto(base+'/admin/criativos#criativos-salvos');
  const approve=page.locator('#cr-list').getByRole('button',{name:'Aprovar',exact:true});
  await approve.waitFor();
  await approve.click();assert.equal(posts.length,0,'cancelar não envia POST');
  confirm=true;await approve.click();
  await page.locator('#cr-list').getByRole('button',{name:'Sala de Publicação'}).waitFor();
  assert.deepEqual(posts,[{action:'creative_status',id,version,status:'approved',confirmed:true}]);
  stale=true;await page.locator('#cr-list').getByRole('button',{name:'Sala de Publicação'}).click();
  await page.waitForURL('**/admin/publicacao?creative='+id+'&versao='+version+'#editar-criativo');
  await page.locator('#pub-status').getByText('A versão solicitada mudou ou está indisponível. Nenhuma outra foi selecionada.').waitFor();
  assert.equal(await page.locator('#pub-creative-select').inputValue(),'');
  assert.equal(posts.length,1);
  stale=false;await page.reload();
  await page.waitForFunction(id=>document.querySelector('#pub-creative-select').value===id,id);
  await page.locator('#pub-handoff-title').click();
  await page.locator('#pub-handoff-prepare').click();
  await page.locator('#pub-handoff-record').waitFor({state:'visible'});
  assert.deepEqual(posts.at(-1),{action:'prepare',id,version});
  confirm=false;await page.locator('#pub-handoff-record').click();
  assert.equal(posts.length,2,'cancelar registro não envia POST');
  confirm=true;await page.locator('#pub-handoff-record').click();await page.locator('#pub-handoff-status').getByText('Publicação manual registrada no painel.').waitFor();
  assert.deepEqual(posts.at(-1),{action:'record_published',id,version,confirmed:true});
  assert.equal(posts.length,3);assert.deepEqual(errors,[]);
  console.log(`PASS Studio aprovação confirmada, versão exata, registro confirmado/cancelado · ${width}px`);
  await page.close();
 }
}finally{await browser.close();}
