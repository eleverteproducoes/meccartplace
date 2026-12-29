import assert from 'node:assert/strict';
import {readFile,stat,mkdir} from 'node:fs/promises';
import {resolve,sep} from 'node:path';
import {pathToFileURL} from 'node:url';
import {onRequestGet as sala} from '../functions/admin/publicacao.js';
const {chromium}=await import(pathToFileURL(process.env.PW_CORE).href);
const base='https://feature-control-theme.meccartplace.pages.dev',root=resolve(import.meta.dirname,'..');
const id='sr-01234567-89ab-cdef-0123-456789abcdef',fingerprint='a'.repeat(64),now=Date.now();
const path='/admin/publicacao?release='+id+'&versao='+fingerprint+'#site-releases';
const browser=await chromium.launch({executablePath:process.env.EDGE_EXE,args:['--no-sandbox','--disable-gpu'],headless:true});
try{
 for(const width of [360,1280]){
  const page=await browser.newPage({viewport:{width,height:850}}),posts=[],errors=[];
  let available=true,empty=false,confirm=false,conflict=false,reads=0;
  const task=(productId,kind,state,attempts,reason)=>({id:id+':'+productId+':'+kind,productId,kind,state,attempts,reason,availableAt:now,updatedAt:now,finishedAt:['done','failed','skipped'].includes(state)?now:null,outputId:state==='done'?'fixture-guide':null,leaseExpiresAt:state==='running'?now+60000:null});
  const failedTask=task('produto-ficticio','gallery','failed',4,'Limite de tentativas no ambiente de teste.');
  const items=[failedTask,task('produto-ficticio','creative','retry',1,'Dados do agente indisponíveis.'),task('produto-ficticio','seo','pending',0,'Aguardando Worker.'),task('outro-ficticio','creative','running',1,'Em processamento.'),task('outro-ficticio','seo','done',1,'Encaminhamento registrado.'),task('outro-ficticio','gallery','skipped',0,'Produto deixou de estar visível.')];
  const counts=()=>Object.fromEntries([...['pending','running','retry','done','skipped','failed'].map(s=>[s,available&&!empty?items.filter(r=>r.state===s).length:0]),['total',available&&!empty?items.length:0]]);
  const row=(detail=false)=>({id,fingerprint,status:'published',kind:'site',source:'editor',baseRevision:3,publishedRevision:4,createdAt:now-300000,approvedAt:now-150000,decidedAt:now,title:'Publicação fictícia · TESTE',postPublish:'pending_c4',comparisonBase:{fields:{seoTitle:'Versão antiga'},products:[]},content:{fields:{seoTitle:'Versão nova'},products:[]},outbox:{available,counts:counts(),...(detail?{items:available&&!empty?items:[]}: {})}});
  page.on('dialog',d=>confirm?d.accept():d.dismiss());page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',async route=>{
   const req=route.request(),u=new URL(req.url());if(u.origin!==base)return route.abort();
   if(u.pathname.startsWith('/assets/')){
    const f=resolve(root,u.pathname.slice(1));if(!f.startsWith(root+sep)||!(await stat(f).catch(()=>null))?.isFile())return route.fulfill({status:404,body:''});
    return route.fulfill({body:await readFile(f),contentType:f.endsWith('.js')?'application/javascript':f.endsWith('.css')?'text/css':'application/octet-stream'});
   }
   if(u.pathname==='/admin/publicacao')return route.fulfill({status:200,contentType:'text/html; charset=utf-8',body:await sala({request:new Request(u.href)}).text()});
   if(u.pathname==='/admin/site-release'){
    if(req.method()==='POST'){
     const body=req.postDataJSON();posts.push(body);assert.equal(body.action,'retry_task');assert.equal(body.id,id);assert.equal(body.fingerprint,fingerprint);assert.equal(body.taskId,failedTask.id);assert.equal(body.expectedUpdatedAt,failedTask.updatedAt);assert.equal(body.expectedAttempts,failedTask.attempts);assert.equal(body.confirmed,true);
     if(conflict){conflict=false;failedTask.updatedAt+=50;failedTask.attempts++;return route.fulfill({status:409,json:{error:'Tarefa mudou.'}});}
     failedTask.state='pending';failedTask.reason='Nova tentativa registrada.';failedTask.updatedAt+=50;
     return route.fulfill({json:{ok:true,id,state:'pending',taskId:failedTask.id,attempts:failedTask.attempts,updatedAt:failedTask.updatedAt}});
    }
    reads++;return route.fulfill({json:u.searchParams.has('id')?{request:row(true),currentRevision:4}:{requests:[row()],currentRevision:4}});
   }
   return route.fulfill({status:503,json:{error:'Fixture indisponível'}});
  });
  await page.goto(base+'/admin/publicacao#site-releases');
  const outbox=page.locator('.site-outbox');
  await outbox.getByText('3 de 6 tarefas encerradas. Encaminhadas: 1 · Puladas: 1 · Falhas: 1.').waitFor();
  assert.equal(await page.getByRole('button',{name:'Solicitar nova tentativa'}).count(),0);
  // Only explicit refresh, not background polling.
  const readBefore=reads;await page.waitForTimeout(250);assert.equal(reads,readBefore);
  await page.getByRole('link',{name:'Acompanhar esta versão e tarefas'}).click();await page.waitForURL(base+path);
  await page.locator('.site-outbox-task').first().waitFor();assert.equal(await page.getByRole('button',{name:'Solicitar nova tentativa'}).count(),2);
  await page.locator('.site-outbox-task[data-task-state=done]').getByText(/não comprova que o agente concluiu/).waitFor();
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>document.documentElement.clientWidth+1),false);
  if(process.env.C4_UI_SCREENSHOTS){
   await mkdir(process.env.C4_UI_SCREENSHOTS,{recursive:true});
   await page.locator('.site-outbox h4').scrollIntoViewIfNeeded();await page.screenshot({path:resolve(process.env.C4_UI_SCREENSHOTS,'outbox-status-'+width+'.png')});
   await page.locator('.site-outbox-task[data-task-state=failed]').scrollIntoViewIfNeeded();await page.screenshot({path:resolve(process.env.C4_UI_SCREENSHOTS,'outbox-failure-'+width+'.png')});
  }
  const failed=page.locator('.site-outbox-task[data-task-state=failed]'),retry=failed.getByRole('button',{name:'Solicitar nova tentativa'});
  await retry.click();assert.equal(posts.length,0,'cancelamento não envia POST');
  confirm=true;conflict=true;await retry.click();
  await page.locator('#site-release-status').getByText(/Conflito \(409\)/).waitFor();
  assert.equal(posts.length,1);assert.equal(await failed.getByText(/Tentativas: 5/).count(),1);
  await retry.click();await page.locator('#site-release-status').getByText(/Nova tentativa solicitada/).waitFor();
  assert.equal(posts.length,2);assert.equal(await failed.count(),0);
  assert.equal(posts[1].expectedUpdatedAt,posts[0].expectedUpdatedAt+50);
  assert.equal(posts[1].expectedAttempts,posts[0].expectedAttempts+1);
  await page.locator('.site-outbox-task').getByText('Nova tentativa registrada.').waitFor();
  available=false;await page.locator('#site-release-refresh').click();await page.locator('.site-outbox').getByText(/Estado das tarefas indisponível/).waitFor();
  assert.equal(await page.getByRole('button',{name:'Solicitar nova tentativa'}).count(),0);
  available=true;empty=true;await page.locator('#site-release-refresh').click();await page.locator('.site-outbox').getByText('Nenhuma tarefa registrada nesta versão.').waitFor();
  await page.goto(base+path.replace(fingerprint,'b'.repeat(64)));await page.getByText(/Registro ou versão exata não encontrado/).waitFor();
  assert.equal(await page.getByRole('button',{name:'Solicitar nova tentativa'}).count(),0);assert.deepEqual(errors,[]);
  console.log('PASS C4: outbox status/contagens, cancelamento sem POST, 409 e nova tentativa exata, zero vs indisponível, fingerprint e largura · '+width+'px');
  await page.close();
 }
}finally{await browser.close()}
