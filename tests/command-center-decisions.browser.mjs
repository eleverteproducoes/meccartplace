import assert from 'node:assert/strict';
import {readFile,stat,mkdir} from 'node:fs/promises';
import {resolve,sep} from 'node:path';
import {pathToFileURL} from 'node:url';
import {onRequestGet as approvals} from '../functions/admin/aprovacoes.js';
const root=resolve(import.meta.dirname,'..'),origin='https://feature-control-theme.meccartplace.pages.dev';
const {chromium}=await import(pathToFileURL(process.env.PW_CORE).href);
const browser=await chromium.launch({headless:true,executablePath:process.env.EDGE_EXE,args:['--no-sandbox','--disable-gpu']});
const now=Date.now(),listing='https://produto.mercadolivre.com.br/MLB-123456789',manualID='fixture-manual',pixID='fixture-pix',collectorID='fixture-collector',fingerprint='a'.repeat(64),otherFingerprint='b'.repeat(64);
const product={id:'test-redmi',name:'Redmi TESTE — não é oferta real',link:'https://meli.la/Fixture123',listing,condition:'regular',availability:'available',seller:'Loja TESTE',variant:'preto',last:null};
const products=[product,{...product,id:'test-apple',name:'Apple TESTE — Pix',condition:'pix'}];
function quote(id,pid,eligible,condition='regular',collector='browser-manual',state='pending'){
 return {id,reference_id:pid,department:'pricing',decision_json:JSON.stringify({observation:id,amount:12345,executor:collector==='browser-manual'?'browser_manual':'windows',collector,source:'mercadolivre',listingId:'MLB123456789',condition,seller:'Loja TESTE'}),outcome_status:state,input_summary:product.link,priceReview:{eligible,fingerprint:id===manualID?fingerprint:otherFingerprint,reason:eligible?'':'Pix condicional; preço regular ausente.',checkedAt:now,expiresAt:now+86400000,amount:12345,link:product.link,source:'mercadolivre'},created_at:now};
}
const manual=()=>quote(manualID,product.id,true,'regular');
const pix=quote(pixID,'test-apple',false,'pix'),collector=quote(collectorID,product.id,true,'regular','win-collector');
const officialReason='Identidade oficial do anúncio, vendedor ou vínculo não confirmada. Faça nova coleta.';
const officialMissing=quote('fixture-official-missing',product.id,false,'regular','official-monitor');
officialMissing.priceReview={...officialMissing.priceReview,reason:officialReason,source:'official'};
const independent={id:'fixture-sales',title:'Resposta independente TESTE',reference_id:'social',department:'sales_meta',decision_json:'{"topic":"Resposta independente TESTE"}',salesReview:{fingerprint:'c'.repeat(64)},outcome_status:'pending',created_at:now};
const seo={id:'fixture-seo',kind:'update_seo',title:'SEO TESTE — alteração de título',status:'awaiting_review',actionable:true,created_at:now,reviewFingerprint:fingerprint,preview:{revision:4,result:{label:'Mudança no site'},changes:[{label:'Título SEO',before:'Título anterior TESTE',after:'Título novo TESTE'}]}};
const img={id:'fixture-photo',kind:'update_image',title:'Foto TESTE — comparação',status:'awaiting_review',actionable:true,created_at:now+1,reviewFingerprint:otherFingerprint,preview:{revision:4,changes:[{label:'Foto principal',type:'images',before:['/media/'+'c'.repeat(64)+'.webp'],after:['/media/'+'d'.repeat(64)+'.webp','https://external.invalid/fake.jpg']}]}};
const posts=[],gets=[],errors=[],externals=[];let erpFail=false,postConflict=false,queueFail=false,approved=false,queueCount=0,manualPosted=false;
const ds=()=>[manual(),pix,collector,officialMissing,independent].map(x=>approved&&x.id===manualID?{...x,outcome_status:'approved',priceReview:null,reviewAudit:{actor:'admin-session:'+'e'.repeat(64),reviewedAt:now+1000,decision:'approved',fingerprint}}:x);
function snapshot(){return {now,reviews:{items:[seo,img],alerts:[]},erp:{decisions:ds(),products,serverTime:now},ceo:{proposals:[{id:'fixture-ceo',title:'CEO TESTE — decisão',status:'executive_review',created_at:now}]},sourceMeta:{reviews:{state:'loaded',limit:'TESTE · até 100 propostas'},erp:{state:'loaded',limit:'TESTE · até 30 registros'},ceo:{state:'loaded',limit:'TESTE'}}};}
async function setup(page){
 page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());
 await page.route('**/*',async route=>{
  const req=route.request(),u=new URL(req.url());
  if(u.origin!==origin){externals.push(u.hostname);return route.abort();}
  if(req.method()==='GET')gets.push([u.pathname,u.search]);else posts.push([u.pathname,req.postDataJSON()]);
  if(u.pathname==='/admin/aprovacoes'){const r=approvals({request:new Request(u)});return route.fulfill({status:r.status,contentType:'text/html',body:await r.text()});}
  if(u.pathname==='/admin/decision-center-data'){queueCount++;return queueFail?route.fulfill({status:503,json:{}}):route.fulfill({json:u.searchParams.get('vitrine')==='outside'?{...snapshot(),visibility:'outside',reviews:{items:[{...img,id:'fixture-hidden',title:'Produto fora da vitrine TESTE'}],alerts:[]},erp:{decisions:[],products,serverTime:now},ceo:{proposals:[]}}:snapshot()});}
  if(u.pathname==='/admin/erp-data'){
   if(req.method()==='POST'){
    if(postConflict){erpFail=true;return route.fulfill({status:409,json:{error:'Cotação mudou. Nenhuma decisão aplicada.'}});}
    approved=req.postDataJSON().id===manualID;
    return route.fulfill({json:{ok:true,approved:1}});
   }
   return erpFail?route.fulfill({status:503,json:{}}):route.fulfill({json:{decisions:ds(),products,policies:[],serverTime:now}});
  }
  if(u.pathname==='/admin/browser-manual'){
   if(req.method()==='POST'){manualPosted=true;return route.fulfill({json:{ok:true,pending:true,reviewable:true,id:manualID}});}
   return route.fulfill({json:{ready:true,revision:4,products}});
  }
  if(u.pathname==='/admin/collection-health')return route.fulfill({json:{status:'available',updatedAt:now,paused:false,counts:{active:2,over12h:1,over24h:1,noValid:1,never:1,failed:0},items:[]}});
  if(u.pathname==='/admin/review-data')return route.fulfill({json:{alerts:[]}});
  if(u.pathname.startsWith('/media/'))return route.fulfill({contentType:'image/png',body:await readFile(resolve(root,'assets',u.pathname.includes('ccc')?'admin-app-192.png':'admin-app-512.png'))});
  if(u.pathname.startsWith('/assets/')){const p=resolve(root,u.pathname.slice(1));if(!p.startsWith(root+sep)||!(await stat(p).catch(()=>null))?.isFile())return route.fulfill({status:404,body:''});return route.fulfill({body:await readFile(p),contentType:p.endsWith('.js')?'application/javascript':p.endsWith('.css')?'text/css':undefined});}
  return route.fulfill({status:404,body:''});
 });
}
async function capture(page,name,target=null){if(process.env.COMMAND_CENTER_SCREEN_DIR){await mkdir(process.env.COMMAND_CENTER_SCREEN_DIR,{recursive:true});await page.evaluate(()=>document.fonts.ready);if(target)await target.evaluate(n=>n.scrollIntoView({block:'start',behavior:'instant'}));else await page.evaluate(()=>scrollTo({top:0,behavior:'instant'}));await page.waitForTimeout(250);await page.screenshot({path:resolve(process.env.COMMAND_CENTER_SCREEN_DIR,name+'.png'),fullPage:false});}}
const noOverflow=async(page,width)=>assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth+2),'Overflow '+width);
try{
 const page=await browser.newPage({viewport:{width:1280,height:900},reducedMotion:'reduce'});await setup(page);
 await page.goto(origin+'/admin/aprovacoes');
 const seoCard=page.locator('[data-approval-key="proposal:fixture-seo"]'),imgCard=page.locator('[data-approval-key="proposal:fixture-photo"]');
 await seoCard.waitFor();
 assert.equal(queueCount,1);
 assert.equal(gets.filter(x=>x[0]==='/admin/team-data'||x[0]==='/admin/erp-data').length,0);
 assert.ok(await seoCard.getByText('fixture-seo',{exact:true}).isVisible());
 assert.ok(await seoCard.getByText(fingerprint,{exact:true}).isVisible());
 await seoCard.getByText('Comparar antes e depois',{exact:true}).click();
 assert.ok(await seoCard.getByText('Título anterior TESTE',{exact:true}).isVisible());
 assert.ok(await seoCard.getByText('Título novo TESTE',{exact:true}).isVisible());
 await imgCard.getByText('Comparar antes e depois',{exact:true}).click();
 assert.equal(await imgCard.locator('img').count(),2);
 assert.ok(await imgCard.locator('img').first().isVisible());
 assert.equal(externals.includes('external.invalid'),false);
 await capture(page,'p3-desktop-fila-fixture');await capture(page,'p3-desktop-comparacao-fixture',seoCard);
 await seoCard.getByRole('button',{name:'Pular / adiar'}).click();
 assert.equal(await seoCard.count(),0);await page.reload();await page.getByRole('button',{name:'Ver adiados (1)'}).waitFor();assert.equal(await seoCard.count(),0);await page.getByRole('button',{name:'Ver adiados (1)'}).click();
 await seoCard.getByRole('button',{name:'Retomar revisão'}).click();await page.getByRole('button',{name:'Voltar à fila (0 adiados)'}).click();
 assert.ok(await seoCard.isVisible());assert.equal(posts.length,0);
 await page.getByRole('button',{name:/Site e SEO/}).click();
 await seoCard.waitFor();assert.equal(await page.locator('[data-approval-key="erp:fixture-pix"]').count(),0);
 await page.getByRole('button',{name:/Todas/}).click();
 await page.locator('#approval-visibility').selectOption('outside');const hidden=page.locator('[data-approval-key="proposal:fixture-hidden"]');await hidden.waitFor();assert.equal(await seoCard.count(),0);assert.match(await hidden.getByRole('link',{name:'Abrir revisão exata'}).getAttribute('href'),/vitrine=outside/);assert.equal(posts.length,0);
 await page.locator('#approval-visibility').selectOption('active');await seoCard.waitFor();assert.equal(await hidden.count(),0);
 for(const width of [320,360,390,760,1280]){await page.setViewportSize({width,height:780});await noOverflow(page,width);}
 await page.setViewportSize({width:360,height:780});await capture(page,'p3-mobile-fila-fixture');await capture(page,'p3-mobile-card-fixture',seoCard);
 await page.locator('.approval-center-tabs').getByRole('link',{name:'Fila de Hoje e preços'}).click();
 const form=page.locator('[data-bm-card]').first().locator('[data-bm-form]');await form.waitFor();assert.equal(await form.locator('[name=price]').getAttribute('inputmode'),'decimal');
 await form.locator('[name=price]').fill('123,45');await form.locator('[name=confirmed]').check();await form.getByRole('button',{name:'Registrar cotação pendente'}).click();
 await page.locator('.bm-next .bm-review').waitFor();assert.ok(manualPosted);
 assert.equal(posts.filter(x=>x[0]==='/admin/erp-data').length,0);
 await page.locator('.bm-next .bm-review').click();assert.equal(new URL(page.url()).searchParams.get('decisao'),manualID);
 const exact=page.locator('#erp-decisions [data-approval-record="'+manualID+'"]');await exact.waitFor();assert.equal(await exact.getAttribute('data-exact'),'true');
 assert.ok(await exact.getByText(fingerprint,{exact:true}).isVisible());
 assert.ok(await page.locator('#erp-decisions [data-approval-record="'+pixID+'"]').getByRole('button',{name:'Aprovar',exact:true}).isDisabled());
 const official=page.locator('#erp-decisions [data-approval-record="fixture-official-missing"]');
 await official.getByText(officialReason,{exact:true}).waitFor();
 assert.ok(await official.getByRole('button',{name:'Aprovar',exact:true}).isDisabled());
 await capture(page,'p3-mobile-decisao-exata-fixture',exact);
 await page.locator('#erp-decisions [data-approval-record="'+pixID+'"]').getByRole('button',{name:'Pular / adiar'}).click();
 assert.equal(await page.locator('#erp-decisions [data-approval-record="'+pixID+'"]').count(),0);
 assert.ok(await page.locator('#erp-decisions [data-approval-record="fixture-sales"]').getByRole('button',{name:'Aprovar',exact:true}).isEnabled());
 await exact.getByRole('button',{name:'Aprovar',exact:true}).click();
 await page.locator('#erp-msg').filter({hasText:'aprovadas: 1'}).waitFor();
 assert.deepEqual(posts.at(-1)[1],{action:'evaluate_decision',id:manualID,outcome_status:'approved',fingerprint,confirmed:true,review_scope:'exact'});
 await page.waitForFunction(()=>document.getElementById('erp-resolved').open);const audit=page.locator('#erp-resolved [data-approval-record="'+manualID+'"]');await audit.getByText('Sessão administrativa').waitFor();
 // C1 sales_meta handoff is version-bound, not coupled to a blocked quotation.
 await page.goto(origin+'/admin/aprovacoes?aba=erp&decisao='+independent.id+'&versao='+'f'.repeat(64)+'#erp-decisions-tab');
 let salesCard=page.locator('#erp-decisions [data-approval-record="fixture-sales"]');await salesCard.waitFor();
 assert.ok(await salesCard.getByRole('button',{name:'Aprovar',exact:true}).isDisabled());
 assert.ok(await salesCard.getByRole('button',{name:'Rejeitar',exact:true}).isDisabled());
 await page.goto(origin+'/admin/aprovacoes?aba=erp&decisao='+independent.id+'&versao='+independent.salesReview.fingerprint+'#erp-decisions-tab');
 salesCard=page.locator('#erp-decisions [data-approval-record="fixture-sales"]');await salesCard.waitFor();
 await salesCard.getByRole('button',{name:'Rejeitar',exact:true}).click();
 await page.locator('#erp-msg').filter({hasText:'aprovadas: 1'}).waitFor();
 assert.deepEqual(posts.at(-1)[1],{action:'evaluate_decision',id:independent.id,outcome_status:'rejected',fingerprint:independent.salesReview.fingerprint,confirmed:true});
 await page.setViewportSize({width:1280,height:900});
 await page.goto(origin+'/admin/aprovacoes?aba=erp&busca=fixture-official-missing#erp-decisions-tab');
 await official.getByText(officialReason,{exact:true}).waitFor();assert.ok(await official.getByRole('button',{name:'Aprovar',exact:true}).isDisabled());
 assert.equal(posts.filter(([path,body])=>path==='/admin/erp-data'&&body.id==='fixture-official-missing').length,0);
 await page.goto(origin+'/admin/aprovacoes?aba=erp&decisao='+manualID+'&versao='+'f'.repeat(64)+'#erp-decisions-tab');
 // A stale link for a still-pending cotação must never bind a newer snapshot.
 approved=false;await page.reload();
 const stale=page.locator('#erp-decisions [data-approval-record="'+manualID+'"]');await stale.waitFor();
 assert.ok(await stale.getByRole('button',{name:'Aprovar',exact:true}).isDisabled());
 assert.ok(await stale.getByRole('button',{name:'Rejeitar',exact:true}).isDisabled());
 assert.ok(await stale.getByRole('link',{name:'Voltar à Central de Aprovações ↗'}).isVisible());
 await page.goto(origin+'/admin/aprovacoes?aba=erp&decisao='+collectorID+'#erp-decisions-tab');
 const collected=page.locator('#erp-decisions [data-approval-record="'+collectorID+'"]');await collected.waitFor();
 assert.ok(await collected.getByRole('button',{name:'Aprovar',exact:true}).isDisabled());
 await collected.getByRole('link',{name:'Abrir lista filtrada pelo ID ↗'}).click();
 await collected.waitFor();assert.equal(await page.locator('#erp-decisions [data-approval-record]').count(),1);
 assert.ok(await collected.getByRole('button',{name:'Aprovar',exact:true}).isEnabled());
 await capture(page,'p3-desktop-coleta-fixture',collected);
 postConflict=true;await collected.getByRole('button',{name:'Aprovar',exact:true}).click();await page.locator('#erp-msg').filter({hasText:'Não foi possível consultar decisões'}).waitFor();
 assert.equal(posts.at(-1)[1].id,collectorID);assert.equal(posts.at(-1)[1].review_scope,undefined);
 assert.ok(await collected.getByRole('button',{name:'Aprovar',exact:true}).isDisabled());assert.ok(await collected.getByRole('button',{name:'Rejeitar',exact:true}).isDisabled());
 postConflict=false;erpFail=false;await page.goto(origin+'/admin/aprovacoes');await seoCard.waitFor();queueFail=true;
 await page.getByRole('button',{name:'Atualizar fila',exact:true}).click();await page.locator('#approval-overview-status').filter({hasText:/parcial/i}).waitFor();
 assert.equal(await seoCard.count(),0);assert.equal(await page.locator('.approval-metric strong').first().textContent(),'—');
 assert.deepEqual(errors,[]);assert.equal(posts.filter(([p,b])=>p.includes('publicacao')||b?.action==='approve_all_pricing').length,0);
 console.log('P3: fila unificada por um GET, IDs e impressões, comparações texto e imagem local, filtros/adiar sem POST, cotações manual e Pix, decisão exata, coleta não-manual via lista filtrada, auditoria, evidência oficial ausente e 409/503 bloqueiam operação; 320/360/390/760/1280 sem overflow nem erros JS.');
}finally{await browser.close();}
