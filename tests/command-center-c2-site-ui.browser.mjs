import assert from 'node:assert/strict';
import {readFile,stat,mkdir} from 'node:fs/promises';
import {resolve,sep} from 'node:path';
import {pathToFileURL} from 'node:url';
import {onRequestGet as editor} from '../functions/admin/editor.js';
import {onRequestGet as reviews} from '../functions/admin/revisoes.js';
import {onRequestGet as sala} from '../functions/admin/publicacao.js';
import {initialSite} from '../lib/defaults.js';
const {chromium}=await import(pathToFileURL(process.env.PW_CORE).href);
const base='https://feature-control-theme.meccartplace.pages.dev',root=resolve(import.meta.dirname,'..');
const id='sr-01234567-89ab-cdef-0123-456789abcdef',fingerprint='a'.repeat(64),baseFingerprint='b'.repeat(64);
const site={revision:0,...initialSite,products:[]};
const exactUrl=base+'/admin/publicacao?release='+id+'&versao='+fingerprint+'#site-releases';
const browser=await chromium.launch({executablePath:process.env.EDGE_EXE,args:['--no-sandbox','--disable-gpu'],headless:true});
try{
 for(const width of [360,1280]){
  const page=await browser.newPage({viewport:{width,height:850}});const mutations=[],errors=[];
  let record=null,currentRevision=0,stale=false,conflict=false,accept=false,proposalApproved=false;
  const proposalId='test-seo-guide',proposalHash='c'.repeat(64),decisionHash='d'.repeat(64);
  const guideId='sr-11234567-89ab-cdef-0123-456789abcdef',guideFingerprint='e'.repeat(64);
  const proposal={id:proposalId,kind:'seo_guide',title:'Guia fictício',status:'awaiting_review',created_at:Date.now(),author_id:'seo',reviewFingerprint:proposalHash,reviewDecisionVersion:decisionHash,actionable:true,ceoSupported:true,payload:{},votes:{},preview:{impact:'seo',result:{label:'Pendente'},revision:1,path:[],alerts:[],editorUrl:'/admin/editor#seo',changes:[]}};
  page.on('dialog',d=>accept?d.accept():d.dismiss());page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',async route=>{
   const req=route.request(),u=new URL(req.url());if(u.origin!==base)return route.abort();
   if(u.pathname.startsWith('/assets/')){const f=resolve(root,u.pathname.slice(1));if(!f.startsWith(root+sep)||!(await stat(f).catch(()=>null))?.isFile())return route.fulfill({status:404,body:''});
    return route.fulfill({body:await readFile(f),contentType:f.endsWith('.js')?'application/javascript':f.endsWith('.css')?'text/css':f.endsWith('.svg')?'image/svg+xml':'application/octet-stream'});}
   if(u.pathname==='/admin/editor'||u.pathname==='/admin/publicacao')return route.fulfill({status:200,contentType:'text/html; charset=utf-8',body:await (u.pathname.endsWith('/editor')?editor:sala)({request:new Request(u.href)}).text()});
   if(u.pathname==='/admin/revisoes')return route.fulfill({status:200,contentType:'text/html; charset=utf-8',body:await reviews({request:new Request(u.href)}).text()});
   if(u.pathname==='/admin/team-data'&&u.searchParams.get('scope')==='reviews'){
    return route.fulfill({json:{items:[proposalApproved?{...proposal,status:'reviewed',actionable:false}:proposal],alerts:[]}});
   }
   if(u.pathname==='/admin/review-data'&&req.method()==='POST'){
    const body=req.postDataJSON();mutations.push({path:u.pathname,body});assert.deepEqual(body,{id:proposalId,approve:true,revision:1,reviewFingerprint:proposalHash,reviewDecisionVersion:decisionHash});proposalApproved=true;
    record={id:guideId,fingerprint:guideFingerprint,status:'approved',kind:'guide',source:'proposal',title:'Guia fictício',baseRevision:1,createdAt:Date.now(),approvedAt:Date.now(),proposal:{id:proposalId},content:{slug:'guia-ficticio',title:'Guia fictício',summary:'Exemplo',bodyHtml:'<p>Conteúdo de teste</p>',products:[],faq:[]},guideBase:null};
    return route.fulfill({json:{ok:true,status:'reviewed',detail:'Conteúdo aprovado; aguardando aplicação explícita.',release:{id:guideId,fingerprint:guideFingerprint,status:'approved'}}});
   }
   if(u.pathname==='/admin/site'){
    if(req.method()==='PUT'){
     const body=req.postDataJSON();mutations.push({path:u.pathname,body});assert.equal(body.revision,0);assert.equal(body.expectedRevision,0);assert.equal(body.baseFingerprint,baseFingerprint);assert.equal(body.confirmed,true);
     record={id,fingerprint,status:'draft',kind:'site',source:'editor',baseRevision:0,createdAt:Date.now(),title:'Alteração fictícia',content:{fields:body.fields,products:body.products},comparisonBase:site};
     return route.fulfill({json:{id,fingerprint,status:'draft',baseRevision:0}});
    }
    return route.fulfill({json:{...site,releaseFingerprint:baseFingerprint,productFingerprints:{}}});
   }
   if(u.pathname==='/admin/site-release'){
    if(req.method()==='POST'){
     const body=req.postDataJSON();mutations.push({path:u.pathname,body});assert.deepEqual(body,{id,fingerprint,action:body.action,confirmed:true});
     if(conflict){conflict=false;stale=true;return route.fulfill({status:409,json:{error:'Base mudou.'}})}
     if(body.action==='approve'){assert.equal(record.status,'draft');record.status='approved';record.approvedAt=Date.now();}
     else if(body.action==='publish'){assert.equal(record.status,'approved');record.status='published';record.decidedAt=Date.now();record.publishedRevision=++currentRevision;}
     return route.fulfill({json:{id,fingerprint,status:record.status,postPublish:'pending_c4'}});
    }
    return route.fulfill({json:u.searchParams.has('id')?{request:record&&{...record,stale},currentRevision}:{requests:record?[{...record,stale}]:[],currentRevision}});
   }
   return route.fulfill({status:503,json:{error:'Fixture indisponível'}});
  });
  await page.goto(base+'/admin/editor#seo');
  await page.getByLabel('Título para buscadores').fill('SEO fictício alterado');
  const save=page.getByRole('button',{name:'Salvar rascunho no servidor'});
  await save.click();await page.locator('#dialog-cancel').click();assert.equal(mutations.length,0);
  await save.click();await page.locator('#dialog-confirm').click();
  const handoff=page.locator('#site-draft-handoff');await handoff.getByText('Rascunho salvo · não publicado').waitFor();
  assert.equal(mutations.length,1);assert.equal(currentRevision,0);
  await handoff.getByRole('link').click();await page.waitForURL(exactUrl);
  await page.locator('#site-release-list').getByText('SEO fictício alterado',{exact:true}).waitFor();
  const approve=page.locator('#site-release-list').getByRole('button',{name:'Aprovar versão exata'});
  await approve.click();assert.equal(mutations.length,1);
  accept=true;await approve.click();
  const publish=page.locator('#site-release-list').getByRole('button',{name:'Publicar versão aprovada no Preview'});
  await publish.waitFor();assert.equal(mutations.length,2);assert.equal(currentRevision,0);
  accept=false;await publish.click();assert.equal(mutations.length,2);
  const screenshotDir=process.env.C2_UI_SCREENSHOTS;
  if(screenshotDir){await mkdir(screenshotDir,{recursive:true});await page.locator('#site-releases').scrollIntoViewIfNeeded();await page.screenshot({path:resolve(screenshotDir,'site-release-'+width+'.png')});}
  accept=true;conflict=true;await publish.click();
  await page.locator('#site-release-status').getByText(/Conflito \(409\)/).waitFor();assert.equal(currentRevision,0);assert.equal(await publish.isDisabled(),true);
  stale=false;await page.locator('#site-release-refresh').click();await publish.waitFor();await publish.click();
  await page.locator('#site-release-status').getByText(/Publicação confirmada/).waitFor();assert.equal(currentRevision,1);
  assert.deepEqual(mutations.map(m=>m.body.action??'save'),['save','approve','publish','publish']);
  const failedUrl=exactUrl.replace(fingerprint,'f'.repeat(64));await page.goto(failedUrl);
  await page.locator('#site-release-status').getByText(/Registro ou versão exata não encontrado/).waitFor();assert.equal(await page.locator('#site-release-list button').count(),0);
  assert.equal(mutations.length,4);
  await page.goto(base+'/admin/revisoes?id='+proposalId+'&exata=1&versao='+proposalHash+'#propostas');
  const proposalApprove=page.locator('#review-detail').getByRole('button',{name:'Aprovar versão para aplicação'});
  await proposalApprove.waitFor();accept=false;await proposalApprove.click();assert.equal(mutations.length,4);
  accept=true;await proposalApprove.click();
  const guideLink=page.locator('#review-next-action').getByRole('link',{name:'Revisar versão aprovada na Sala de Publicação'});
  await guideLink.waitFor();await guideLink.click();
  await page.waitForURL(base+'/admin/publicacao?release='+guideId+'&versao='+guideFingerprint+'#site-releases');
  await page.locator('#site-release-list').getByText('Aprovado · não publicado').waitFor();
  await page.locator('#site-release-list').getByText('<p>Conteúdo de teste</p>',{exact:true}).waitFor();
  assert.equal(mutations.length,5);assert.equal(currentRevision,1);assert.equal(mutations.at(-1).path,'/admin/review-data');assert.deepEqual(errors,[]);
  console.log('PASS Editor rascunho separado · comparação · aprovação · publicação confirmada/cancelada · 409 · versão exata · guia aprovado sem publicar · '+width+'px');
  await page.close();
 }
}finally{await browser.close()}
