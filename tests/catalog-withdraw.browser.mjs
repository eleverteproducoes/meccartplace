import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {initialSite} from '../lib/defaults.js';
import {REVIEW_PREVIEW} from '../lib/review-dedupe.js';
import {onRequestGet as editor} from '../functions/admin/editor.js';
import {onRequestGet as review} from '../functions/admin/revisoes.js';
import {onRequestGet as approvals} from '../functions/admin/aprovacoes.js';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE?pathToFileURL(process.env.PLAYWRIGHT_MODULE).href:'playwright');
const browser=await chromium.launch({headless:true,...(process.env.EDGE_EXECUTABLE?{executablePath:process.env.EDGE_EXECUTABLE}:{})});
try{
for(const width of [390,1280]){
 const page=await browser.newPage({viewport:{width,height:850}});const errors=[];page.on('pageerror',e=>errors.push(e.message));let withdrawn=false,posts=[],precheck=true;
 const card={id:'fixture-withdraw',title:'Teste retirada',kind:'campaign_draft',author_id:'copywriter',created_at:Date.now(),status:'awaiting_review',payload:{productId:'redmi-buds-6-play',caption:'Exemplo'},votes:{},reviewFingerprint:'fp',preview:{impact:'marketing',result:{label:'Aguarda revisão'},revision:1,changes:[],alerts:[],path:['Marketing'],editorUrl:'/admin/marketing'},actionable:false,liveEvidence:{ready:false,reason:'Sem cotação disponível.',checks:[]}};
 await page.route('**/*',async r=>{
  const u=new URL(r.request().url()),p=u.pathname;
  if(u.origin!==REVIEW_PREVIEW)return r.abort();
  if(p==='/admin/editor')return r.fulfill({contentType:'text/html',body:await editor({request:new Request(u)}).text()});
  if(p==='/admin/aprovacoes')return r.fulfill({contentType:'text/html',body:await approvals({request:new Request(u)}).text()});
  if(p==='/admin/revisoes')return r.fulfill({contentType:'text/html',body:await review({request:new Request(u)}).text()});
  if(p==='/admin/site')return r.fulfill({json:{revision:1,...initialSite}});
  if(p==='/admin/team-data')return r.fulfill({json:{alerts:[],items:(!withdrawn&&!precheck)?[{...card,actionable:true,liveEvidence:{ready:true,checks:[]}}]:[],held:(!withdrawn&&precheck)?[card]:[]}});
  if(p==='/admin/review-data'&&r.request().method()==='POST'){const body=r.request().postDataJSON();posts.push(body);assert.equal(body.action,'withdraw');withdrawn=true;return r.fulfill({json:{ok:true,status:'archived'}});}
  if(/^\/assets\/[a-z0-9/._-]+$/i.test(p)&&existsSync('.'+p)){const type=p.endsWith('.js')?'text/javascript':p.endsWith('.css')?'text/css':p.endsWith('.jpg')?'image/jpeg':'application/octet-stream';return r.fulfill({contentType:type,body:readFileSync('.'+p)});}
  return r.fulfill({json:{},status:200});
 });
 await page.goto(REVIEW_PREVIEW+'/admin/editor#catalogo');
 await page.locator('.catalog-rare summary').click();await page.getByRole('button',{name:'Seleção publicada (27/12)'}).click();
 await page.locator('#dialog-confirm').click();
 await page.getByText('Samsung WindFree AI Pro 12.000 BTU',{exact:true}).first().waitFor();
 const asad=page.locator('.studio-product-row').filter({hasText:'Lattafa Asad'});
 assert.ok(await asad.getByText('Oculto',{exact:true}).isVisible());
 const visible=page.locator('.studio-product-row').filter({hasText:'Samsung WindFree'});
 await visible.locator('details summary').click();assert.ok(await visible.getByRole('button',{name:'Ocultar da vitrine'}).isVisible());
 await visible.getByRole('button',{name:'Excluir produto'}).click();
 await page.locator('#dialog-cancel').click();
 assert.ok(await visible.isVisible());
 assert.ok(await page.locator('#publish').isEnabled());
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);
 await page.goto(REVIEW_PREVIEW+'/admin/revisoes?id='+card.id+'#propostas');
 try{await page.getByRole('heading',{name:'Fora da fila de aprovação'}).waitFor({timeout:6000});}catch(e){console.log(page.url(),(await page.locator('body').innerText()).slice(0,3000),errors);throw e;}
 const withdraw=page.getByRole('button',{name:'Tirar da fila',exact:true});
 await withdraw.waitFor();
 page.once('dialog',dialog=>dialog.dismiss());await withdraw.click();assert.equal(posts.length,0);
 page.once('dialog',dialog=>dialog.accept());await withdraw.click();
 await page.locator('#review-status').filter({hasText:'Proposta retirada. Histórico e votos preservados.'}).waitFor();
 assert.equal(posts.length,1);assert.equal(posts[0].reviewFingerprint,'fp');assert.equal(posts[0].expectedStatus,'awaiting_review');
 precheck=false;withdrawn=false;posts=[];
 await page.goto(REVIEW_PREVIEW+'/admin/revisoes?id='+card.id+'#propostas');
 await page.getByRole('heading',{name:card.title}).first().waitFor();
 const more=page.getByText('Mais opções',{exact:true});if(await more.count())await more.first().click();
 await page.getByRole('button',{name:'Tirar da fila',exact:true}).waitFor();
 page.once('dialog',dialog=>dialog.accept());await page.getByRole('button',{name:'Tirar da fila',exact:true}).click();
 await page.locator('#review-status').filter({hasText:'Proposta retirada. Histórico e votos preservados.'}).waitFor();
 assert.equal(posts.length,1);
 assert.deepEqual(errors,[]);await page.close();console.log('OK editor and precheck controls',width);
}
}finally{await browser.close();}
