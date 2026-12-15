import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {createRequire} from 'node:module';
import {onRequestGet as offers} from '../functions/admin/ofertas.js';
import { onRequestGet as renderApproval } from '../functions/admin/aprovacoes.js';
import {onRequestGet as publication} from '../functions/admin/publicacao.js';

const {chromium}=createRequire(import.meta.url)('playwright');
const executablePath=process.env.TEST_CHROMIUM_PATH||(existsSync('/usr/lib/chromium/chromium')?'/usr/bin/chromium':undefined);
const browser=await chromium.launch({headless:true,args:['--no-sandbox'],executablePath});
const base='https://feature-control-theme.meccartplace.pages.dev', now=Date.now();
const p={id:'produto-teste',name:'Produto de teste',link:'https://meli.la/TesteABC',visible:true};
const price={amount:15990,source:'mercadolivre',checkedAt:now,referenceUrl:p.link,note:'win-collector'};
const id='og-'+'a'.repeat(32),version='b'.repeat(64),copyLog=[];
const js=new Set(['control-nav.js','panel-navigation-model.js','panel-ux.js','admin-theme.js','admin-offers.js','routine-evidence.js',
 'offer-ranking.js','compare-offers.js','agent-reviews.js','social-creative.js','editorial-paths.js','decision-model.js',
 'review-publication-ui.js','publication-channels.js','social-browser-model.js','admin-route-model.js','admin-route-compat.js','erp.js','finance-model.js']);
const rv={id,kind:'campaign_draft',title:p.name,author_id:'copywriter',status:'awaiting_review',payload:{productId:p.id},
 created_at:now,actionable:true,votes:{},liveEvidence:{ready:true,checks:[{price:'R$ 159,90',title:p.name,checkedAt:now,seller:55}]},
 preview:{impact:'marketing',result:{label:'Aguardando revisão',group:'review'},path:['Produtos'],changes:[],alerts:[],revision:0,editorUrl:'/admin/ofertas'}};
const pub={id,title:p.name,kind:'organic_editorial',state:'ready',version,reason:'Versão revisada e link conferido. O envio é manual.'};
const context=await browser.newContext({viewport:{width:390,height:850},isMobile:true,hasTouch:true});
try{
 const page=await context.newPage();
 await page.addInitScript(()=>{Object.defineProperty(navigator,'clipboard',{configurable:true,value:{async writeText(text){window.fixtureClipboard=text;}}});});
 await page.route('**/*',async route=>{
   const req=route.request(),url=new URL(req.url()),path=url.pathname;
   if(url.origin!==base)return route.abort();
   if(/^\/assets\/[\w.-]+$/i.test(path)&&existsSync('.'+path)){
     const type=path.endsWith('.js')?'text/javascript':path.endsWith('.css')?'text/css':'application/octet-stream';
     return route.fulfill({contentType:type,body:path.endsWith('.js')&&!js.has(path.slice(8))?'':readFileSync('.'+path)});
   }
   if(['/admin/ofertas','/admin/revisoes','/admin/aprovacoes','/admin/publicacao'].includes(path)){
     const fn=path==='/admin/ofertas'?offers:path==='/admin/publicacao'?publication:renderApproval;
     const response=await fn({request:new Request(url),env:{}});
     const html=await response.text();
     assert.match(html,/\/assets\/admin-routine\.css/);
     return route.fulfill({status:response.status,contentType:'text/html',body:html});
   }
   if(path==='/admin/review-publication'&&req.method()==='POST'){
     const body=req.postDataJSON();copyLog.push(body);
     if(copyLog.length>1&&copyLog.length%2===0)return route.fulfill({status:409,json:{error:'A revisão mudou.'}});
     return route.fulfill({json:{caption:'Legenda revisada',url:p.link,channel:'whatsapp'}});
   }
   const payload={
     '/api/offers':{offers:{}},
     '/admin/site':{products:[p]},
     '/admin/offer-health':{offers:[{...p,...price,comparison:{sources:[price]}}]},
     '/admin/erp-data':{decisions:[{id:'audit',department:'pricing',outcome_status:'approved',reference_id:p.id,input_summary:p.link,
      created_at:new Date(now).toISOString().slice(0,19).replace('T',' '),
      decision_json:JSON.stringify({observation:'audit',amount:price.amount,source:price.source,collector:'win-collector',
       storeName:'Loja do exemplo',trustLabel:'Loja oficial confirmada'})},
      {id:'audit-pending',department:'pricing',outcome_status:'pending',reference_id:p.id,input_summary:p.link,
       decision_json:JSON.stringify({amount:price.amount,source:price.source,collector:'win-collector',
        storeName:'Loja do exemplo',trustLabel:'Loja oficial confirmada'})}]},

     '/admin/team-data':{items:[rv],held:[],alerts:[]},
     '/admin/review-data':{items:[rv],held:[],alerts:[]},
     '/admin/review-publication':{items:[pub]},
   }[path];
   return route.fulfill({status:payload?200:503,json:payload||{}});
 });
 const checkBefore=async(scope,first,second)=>assert.equal(await scope.evaluate((el,args)=>{
  const evidence=el.querySelector(args.first),action=el.querySelector(args.second);
  return !!(evidence&&action&&(evidence.compareDocumentPosition(action)&Node.DOCUMENT_POSITION_FOLLOWING));
 },{first,second}),true);
 for(const width of [320,375,760]){
  await page.setViewportSize({width,height:850});
  await page.goto(base+'/admin/ofertas#ofertas-vitrine');
  const row=page.locator('#offer-rows tr').first();
  await row.getByText(/Coletor Windows \(win-collector\)/).waitFor();
  await row.getByText(/Loja oficial confirmada · Loja do exemplo/).waitFor();
  await checkBefore(row,'.routine-trust-badge','button');
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>document.documentElement.clientWidth+2),false);

  await page.goto(base+'/admin/aprovacoes?aba=erp#erp-decisions-tab');
  const erp=page.locator('#erp-decisions > .clean-card').first();
  await erp.getByText(/Coletor Windows \(win-collector\)/).waitFor();
  await erp.getByText(/Loja oficial confirmada/).waitFor();
  await checkBefore(erp,'.erp-evidence','.erp-decision-actions');
  const canonical='/admin/aprovacoes';
  await page.goto(base+canonical+'#propostas');
  const review=page.locator('#review-detail article');
  await review.getByText('Vendedor conferido na fonte oficial').waitFor();
  await review.getByText('Consulta oficial do anúncio',{exact:true}).waitFor();
  await checkBefore(review,'.routine-evidence','.review-actions button');
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>document.documentElement.clientWidth+2),false);

  await page.goto(base+'/admin/publicacao#decisoes-publicacao');
  const card=page.locator('#pub-decisions-list article');
  await card.getByText('Não confirmada',{exact:true}).waitFor();
  await card.getByText('Não informada',{exact:true}).waitFor();
  await checkBefore(card,'.routine-evidence','.clean-card-actions > .btn-primary');
  assert.equal(await card.getByRole('button',{name:'Copiar disparo WhatsApp'}).count(),0);
  await card.getByText('Mais opções deste material',{exact:true}).click();
  await card.getByRole('button',{name:'Copiar disparo WhatsApp'}).click();
  await card.getByText('Legenda e link copiados. Nenhuma mensagem foi enviada.').waitFor();
  assert.equal(await page.evaluate(()=>window.fixtureClipboard),'Legenda revisada\n\n'+p.link);
  await page.evaluate(()=>{window.fixtureClipboard='';});
  await card.getByRole('button',{name:'Copiar disparo WhatsApp'}).click();
  await card.getByText('A revisão mudou.').waitFor();
  assert.equal(await page.evaluate(()=>window.fixtureClipboard),'');
 }
 assert.deepEqual(copyLog,Array.from({length:6},()=>({action:'prepare',id,version,channel:'whatsapp'})));
 console.log('Rotina a 320/375/760 px: evidência antes da ação, origem exata, fallback sem inferência e WhatsApp sem envio.');
}finally{await browser.close();}
