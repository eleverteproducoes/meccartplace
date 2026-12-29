import assert from 'node:assert/strict';
import {readFile,stat,mkdir} from 'node:fs/promises';
import {resolve,sep} from 'node:path';
import {pathToFileURL} from 'node:url';
import {onRequestGet as editor} from '../functions/admin/editor.js';
import {initialSite} from '../lib/defaults.js';
import {PREVIEW_ORIGIN as base} from '../lib/human-publication-policy.js';
const {chromium}=await import(pathToFileURL(process.env.PW_CORE).href);
const root=resolve(import.meta.dirname,'..'),hash='a'.repeat(64);
const site={revision:1,...initialSite,products:initialSite.products.map((p,i)=>({...p,visible:i!==0}))};
const hidden=site.products[0],visible=site.products[1];
const browser=await chromium.launch({executablePath:process.env.EDGE_EXE,args:['--no-sandbox','--disable-gpu'],headless:true});
try{
 for(const width of [360,1280]){
  const page=await browser.newPage({viewport:{width,height:850}});const requests=[],errors=[];
  let stale=false;
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',async route=>{
   const req=route.request(),u=new URL(req.url());
   if(u.origin!==base)return route.abort();
   if(req.method()!=='GET'){requests.push({method:req.method(),path:u.pathname});return route.fulfill({status:400,json:{error:'Fixture blocks mutations'}})}
   if(u.pathname.startsWith('/assets/')){
    const f=resolve(root,u.pathname.slice(1));if(!f.startsWith(root+sep)||!(await stat(f).catch(()=>null))?.isFile())return route.fulfill({status:404,body:''});
    return route.fulfill({body:await readFile(f),contentType:f.endsWith('.js')?'application/javascript':f.endsWith('.css')?'text/css':f.endsWith('.svg')?'image/svg+xml':'application/octet-stream'});
   }
   if(u.pathname==='/admin/editor')return route.fulfill({status:200,contentType:'text/html; charset=utf-8',body:await editor({request:new Request(u.href)}).text()});
   if(u.pathname==='/admin/site')return route.fulfill({json:{...site,releaseFingerprint:hash,productFingerprints:{}}});
   if(u.pathname==='/admin/product-cleanup-plan'){
    requests.push({method:'GET',id:u.searchParams.get('id')});assert.equal(u.searchParams.get('id'),hidden.id);
    return route.fulfill({json:{product:{id:hidden.id,name:hidden.name,currentState:'hidden'},siteRevision:stale?2:1,releaseFingerprint:hash,canPrepareRemoval:true,canCleanup:false,coverage:'partial',groups:[{kind:'candidate',label:'Tentativas de coleta',count:2},{kind:'review',label:'Criativos',count:null},{kind:'preserve',label:'Versões publicadas',count:4}],blockers:['Dependências ainda exigem revisão.'],reason:'Prévia somente leitura; nenhum dado alterado.'}});
   }
   return route.fulfill({status:503,json:{error:'Fixture indisponível'}});
  });
  await page.goto(base+'/admin/editor#catalogo');
  const row=p=>page.locator('.studio-product-row').filter({hasText:p.name});
  const hiddenRow=row(hidden),visibleRow=row(visible);
  await hiddenRow.waitFor();
  assert.equal(await visibleRow.getByRole('button',{name:'Preparar exclusão e limpeza'}).count(),0);
  async function open(){
   await hiddenRow.locator('summary').click();
   await hiddenRow.getByRole('button',{name:'Preparar exclusão e limpeza'}).click();
  }
  const modal=page.locator('#product-cleanup-dialog'),proceed=page.locator('#product-cleanup-prepare');
  await open();await modal.getByText('Versões publicadas: 4').waitFor();
  assert.equal(await modal.getByText('Criativos: Indisponível').count(),1);
  assert.equal(await modal.evaluate(el=>el.scrollWidth>el.clientWidth+1),false);
  if(process.env.CLEANUP_SCREENSHOTS){await mkdir(process.env.CLEANUP_SCREENSHOTS,{recursive:true});await page.screenshot({path:resolve(process.env.CLEANUP_SCREENSHOTS,'cleanup-plan-'+width+'.png')});}
  await page.locator('#product-cleanup-cancel').click();assert.ok(await hiddenRow.isVisible());
  stale=true;await open();await modal.getByText(/Catálogo ou plano mudou/).waitFor();assert.ok(await proceed.isDisabled());
  await page.locator('#product-cleanup-cancel').click();stale=false;
  await open();await proceed.click();await page.locator('#dialog-cancel').click();assert.ok(await hiddenRow.isVisible());
  await visibleRow.locator('summary').click();await visibleRow.getByRole('button',{name:'Ocultar da vitrine'}).click();
  await open();await page.locator('#message').getByText(/Salve ou descarte/).waitFor();assert.equal(requests.length,3);assert.equal(await modal.evaluate(e=>e.open),false);
  await page.locator('#discard').click();await page.locator('#dialog-confirm').click();
  await open();await proceed.click();await page.locator('#dialog-confirm').click();assert.equal(await hiddenRow.count(),0);
  assert.ok(await visibleRow.isVisible());assert.ok(await page.locator('#publish').isEnabled());
  assert.equal(requests.filter(r=>r.method!=='GET').length,0);assert.equal(requests.length,4);assert.deepEqual(errors,[]);
  await page.close();console.log('PASS cleanup plan read-only, cancel, stale, draft-only removal, '+width+'px');
 }
}finally{await browser.close()}