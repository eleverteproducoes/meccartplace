import { canonicalAdminHref } from '../assets/admin-route-model.js';
import { onRequestGet as approvals } from '../functions/admin/aprovacoes.js';
import { linkHref } from '../assets/editorial-paths.js';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { existsSync,readFileSync } from 'node:fs';
import { onRequestGet as marketing } from '../functions/admin/marketing.js';
import { pilotEditorial } from '../lib/organic-editorial.js';
import { onRequestGet as admin } from '../functions/admin/index.js';
import { onRequestGet as reviews } from '../functions/admin/revisoes.js';
import { onRequestGet as partners } from '../functions/admin/parceiros.js';
import { onRequestGet as publica } from '../functions/admin/publicacao.js';
import { onRequestGet as offers } from '../functions/admin/ofertas.js';

const require=createRequire(import.meta.url);
const {chromium}=require(process.env.PLAYWRIGHT_CJS || 'playwright');
const settleNavigation=page=>page.evaluate(async()=>{
 await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
 const transitions=document.getAnimations().filter(a=>a.effect?.pseudoElement?.startsWith('::view-transition'));
 await Promise.allSettled(transitions.map(a=>a.finished));
});
const base='https://feature-control-theme.meccartplace.pages.dev';
const body={id:'lattafa-asad',name:'Lattafa Asad EDP 100 ml',visible:true,link:'https://meli.la/asad',price:159.90};
const another={...body,id:'lattafa-yara',name:'Lattafa Yara EDP 100 ml'};
const limited={...body,referenceChecks:[{listing:true,result:'unknown',checkedAt:Date.now()}],cloudReview:{status:'insufficient',reason:'Nenhuma cotação agendada válida nas últimas 24 horas.'}};
const other={...limited,...another};
const block={productId:body.id,productName:body.name,actions:[{kind:'price_claim',status:'hold',reason:'Ainda não há cotação recente na nuvem.'}]};
const executablePath=process.env.TEST_CHROMIUM_PATH||(existsSync('/usr/lib/chromium/chromium')?'/usr/bin/chromium':undefined);
const browser=await chromium.launch({headless:true,args:['--no-sandbox'],executablePath});
try{
 const context=await browser.newContext({viewport:{width:375,height:780},isMobile:true,deviceScaleFactor:1,hasTouch:true});
 const page=await context.newPage();
 const errors=[];page.on('pageerror',err=>errors.push(err.message));
 const now=Date.now();
 const newId='reel-atual',oldId='reel-anterior'; let archived=false,queued=false;
 const editorialId='og-'+'a'.repeat(32);
 const plannedId='c-'+'a'.repeat(24);
 const campaignFixture={id:plannedId,target:body.id,name:'Asad editorial recente',channel:'instagram',medium:'social',status:'planned',date:'2026-12-14',caption:'Publicidade | link de afiliado.',created:now,updated:now,version:2,views:0,clicks:0};
 const campaignRows=[{...campaignFixture,id:'c-'+'f'.repeat(24),name:'Rascunho anterior',created:now-10000},{...campaignFixture},
  {...campaignFixture,id:'c-'+'b'.repeat(24),name:'Campanha que já está ativa',status:'active',clicks:2,views:5},
  {...campaignFixture,id:'c-'+'c'.repeat(24),name:'Rascunho WhatsApp',channel:'whatsapp',medium:'message'},
  {...campaignFixture,id:'c-'+'d'.repeat(24),name:'Encerrada antes do teste',status:'finished'}];
 let campaignWrites=0,shopeeJob=null,linkProof=false,reviewRevoked=false,publicationRequests=0;
 let roundTrip=false,shopeeReady=false,shopeeChecked=false;
 const shopeeOrigin='https://shopee.com.br/product/123/456';

 const difference={label:'Preço',before:'R$ 159,90',after:'R$ 149,90'};
 const preview={impact:'marketing',result:{label:'Aguardando revisão',group:'review'},path:['Campanhas'],siteUrl:null,editorUrl:'/admin/marketing',revision:0,changes:[],alerts:[],product:{title:'Lattafa Asad EDP 100 ml'}};
 const core={kind:'campaign_draft',title:'Reel do Asad',author_id:'copywriter',status:'awaiting_review',duplicateCount:0,occurrences:[],
  payload:{},actionable:true,votes:{},versionGroup:'f'.repeat(64),preview};
 const latest={...core,id:newId,created_at:now,reviewFingerprint:'a'.repeat(64),versionChanges:['Preço'],previousVersion:{differences:[difference]}};
 const old={...core,id:oldId,created_at:now-10000,reviewFingerprint:'b'.repeat(64),versionChanges:[],
  replacement:{id:newId,title:core.title,createdAt:now,fingerprint:latest.reviewFingerprint,differences:[difference]}};

 // Exercise actual HTML and assets without live credentials, writes or real affiliate traffic.
 await page.route('**/*',async route=>{
   const url=new URL(route.request().url());
   if(url.origin!==base)return route.abort();
   const p=url.pathname;
   if(p.startsWith('/assets/')){
     const safe=/^\/assets\/[a-z0-9][a-z0-9./_-]*$/i.test(p)&&!p.includes('..');
     if(!safe||!existsSync('.'+p))return route.fulfill({status:404,body:''});
     const type=p.endsWith('.js')?'application/javascript':p.endsWith('.css')?'text/css':p.endsWith('.svg')?'image/svg+xml':'application/octet-stream';
     const asset=readFileSync('.'+p);
     // The fixture changes device size mid-navigation; suppress only the transition animation.
     const body=p==='/assets/admin.css'?String(asset).replace('@view-transition { navigation: auto; }','@view-transition { navigation: none; }'):asset;
     return route.fulfill({status:200,contentType:type,body});
   }
   if(p==='/admin'||p==='/admin/ofertas'||p==='/admin/revisoes'||p==='/admin/marketing'||p==='/admin/publicacao'||p==='/admin/aprovacoes'||p==='/admin/parceiros'){
     const response=await (p==='/admin'?admin:p==='/admin/aprovacoes'?approvals:p==='/admin/ofertas'?offers:p==='/admin/marketing'?marketing:p==='/admin/publicacao'?publica:p==='/admin/parceiros'?partners:reviews)({request:new Request(url)});
     return route.fulfill({status:response.status,contentType:'text/html',body:await response.text()});
   }
   if(p==='/admin/review-data'&&route.request().method()==='POST'){
     const body=route.request().postDataJSON();
     assert.deepEqual(body,{action:'archive_version',id:oldId,replacementId:newId,reason:'O preço foi atualizado.',reviewFingerprint:old.reviewFingerprint,replacementFingerprint:latest.reviewFingerprint});
     archived=true;return route.fulfill({json:{ok:true,id:oldId,replacementId:newId}});
   }
   const archiveCard={...old,status:'archived',actionable:false,replacement:null,archive_reason:'O preço foi atualizado.',
    replacement_id:newId,archived_at:now+2000,preview:{...preview,result:{group:'closed',label:'Arquivada sem exclusão'}}};
   if(p==='/admin/editorial-data'&&route.request().method()==='POST'){
     const request=route.request().postDataJSON();
     if(request.action==='lookup'){assert.equal(request.code,'6291108735411');return route.fulfill({json:{status:'missing'}});}
     assert.deepEqual(request,{action:'queue',productId:body.id});
     queued=true;return route.fulfill({json:{id:editorialId,created:true}});
   }
   const organic={...latest,id:editorialId,kind:'organic_editorial',title:'Editorial orgânico · '+body.name,
    payload:{...pilotEditorial,caption:'Publicidade | Podemos receber comissão pelo link de afiliado.'},
    versionChanges:[],previousVersion:null,preview:{...preview,product:null,alerts:['Sem alegação de preço, estoque ou desconto.']}};
   if(p==='/admin/marketing-data'&&route.request().method()==='POST'){
     const saving=route.request().postDataJSON();
     if(saving.action==='finish_drafts'){
       assert.deepEqual(saving.rows,[{id:'c-'+'f'.repeat(24),version:2},{id:plannedId,version:2}]);
       for(const row of saving.rows){
        const at=campaignRows.findIndex(c=>c.id===row.id);
        campaignRows[at]={...campaignRows[at],status:'finished',version:row.version+1};
       }
       campaignWrites++;
     }else{
     const idx=campaignRows.findIndex(c=>c.id===saving.campaign.id);
     assert.equal(saving.version,2);
     assert.equal(saving.campaign.status,'finished');
     assert.equal(saving.campaign.id,plannedId);
     assert.equal(saving.campaign.caption,campaignFixture.caption);
     campaignRows[idx]={...campaignRows[idx],...saving.campaign,version:saving.version+1};
     campaignWrites++;
     }
   }
   if(p==='/admin/shopee-links'&&route.request().method()==='POST'){
     const payload=route.request().postDataJSON();
     assert.deepEqual(payload,{campaignId:plannedId,action:'queue',origin:shopeeOrigin,confirmed:true});
     shopeeJob={campaignId:plannedId,origin:shopeeOrigin,label:'mc'+plannedId.replaceAll('-',''),link:'',state:'queued',name:campaignFixture.name,campaignStatus:'planned'};
   }
   if(p==='/admin/affiliate-link-guard'){
     const proofListing='https://produto.mercadolivre.com.br/MLB-123456789-asad';
     if(route.request().method()==='POST'){
       const payload=route.request().postDataJSON();
       if(payload.action==='campaign'){
         assert.equal(payload.id,plannedId);
         return linkProof?route.fulfill({json:{url:body.link,caption:campaignFixture.caption}}):
          route.fulfill({status:409,json:{error:'Confira o link de afiliado antes de liberar.'}});
       }
       if(payload.scope==='shopee'){
        assert.deepEqual(payload,{action:'verify',scope:'shopee',productId:body.id,campaignId:plannedId,
          link:'https://s.shopee.com.br/TestFixture',listing:shopeeOrigin,confirmed:true});
        shopeeChecked=true;
       }else{
        assert.deepEqual(payload,{action:'verify',scope:'catalog',productId:body.id,link:body.link,listing:proofListing,confirmed:true});
        linkProof=true;
       }
     }
     return route.fulfill({json:{products:[{id:body.id,name:body.name,link:body.link,listing:linkProof?proofListing:'',confirmed:linkProof}],shopee:shopeeReady?[{id:plannedId,productId:body.id,name:campaignFixture.name,link:'https://s.shopee.com.br/TestFixture',listing:shopeeOrigin,confirmed:shopeeChecked}]:[]}});
   }
   if(p==='/admin/review-publication'&&route.request().method()==='POST'){
     const payload=route.request().postDataJSON();
     assert.deepEqual(payload,{action:'prepare',id:editorialId,version:'d'.repeat(64),channel:'instagram'});
     publicationRequests++;
     return route.fulfill({status:409,json:{error:'A revisão mudou. Confira a versão atual antes de divulgar.'}});
   }
   const data={
    '/admin/partner-data':{platforms:[],bestsellers:[],messages:[]},
    '/admin/brand-selection':{brands:[{id:'lattafa',name:'Lattafa',status:'candidate',version:1,source:'https://lattafa.com/',note:'Fonte oficial'}],
     products:[{id:'lattafa-asad',name:'Asad 100 ml',status:'candidate',brandStatus:'candidate',version:1,source:'https://lattafa.com/product/asad/',note:'Piloto'}],decisions:[]},
    '/admin/publication-timeline':{items:[{id:editorialId,topic:'editorial:lattafa-asad',title:'Editorial do Asad',kind:'organic_editorial',status:'applied',eventCount:2}],
      selected:editorialId,focusFound:true,truncated:false,events:[
       {id:'event-2',event:'changed',title:'Editorial do Asad',status:'applied',beforeStatus:'awaiting_review',at:now,decisionTimeKnown:true,
        baseline:false,snapshot:{caption:'Pimenta-preta e café.'},changes:[{key:'caption',label:'Legenda',before:'Baunilha e café.',after:'Pimenta-preta e café.'}]},
       {id:'event-1',event:'observed',title:'Editorial do Asad',status:'awaiting_review',beforeStatus:'',at:now-1000,decisionTimeKnown:false,
        baseline:true,snapshot:{caption:'Baunilha e café.'},changes:[]},
      ]},
    '/admin/review-publication':{items:[{id:editorialId,state:roundTrip?(shopeeChecked?'ready':'hold'):(reviewRevoked?'closed':'ready'),kind:'organic_editorial',title:'Editorial do Asad',version:'d'.repeat(64),
      reason:roundTrip?(shopeeChecked?'Versão revisada e link conferido.':'O link da Shopee ainda não foi conferido.'):reviewRevoked?'Proposta rejeitada.':'Versão revisada e link conferido.',
      ...(roundTrip&&!shopeeChecked?{fix:linkHref({campaign:plannedId,product:body.id,review:editorialId,partner:'shopee'})}:{}),
      review:'/admin/revisoes?id='+editorialId+'#propostas'},...(roundTrip?[{id:newId,state:'ready',kind:'organic_editorial',title:'Outro material, não selecionado',version:'e'.repeat(64),review:'/admin/revisoes?id='+newId+'#propostas'}]:[])]},
    '/admin/team-data':{creatives:[],publishQueue:[],items:url.searchParams.get('id')===editorialId?[organic]:url.searchParams.get('view')==='history'?(archived?[archiveCard]:[]):url.searchParams.get('view')==='changes'?[latest]:archived?[latest]:[latest,old],alerts:[]},
    '/admin/editorial-data':{products:[{...body,brief:pilotEditorial,status:queued?'awaiting_review':'ready',proposalId:queued?editorialId:''}]},
    '/admin/campaign-pace':{level:0,version:1,current:{name:'Piloto',active:1,planned:3,launches:1},capacity:{active:1,planned:3},used:1,
      nextStart:now+86400000,evidence:{clicks:2,commissionCampaigns:0},history:[],next:{name:'Expansão controlada',clicks:25,commissionCampaigns:1},canAdvance:false},
    '/admin/marketing-flow':{review:{count:1,items:[{id:editorialId,name:'Editorial do Asad',label:'Aguardando revisão',note:'Aprovar cria apenas um rascunho.',action:'Abrir revisão',href:'/admin/revisoes?id='+editorialId+'#propostas'}]},
      blocked:{count:1,items:[{id:plannedId,name:campaignFixture.name,label:'Falta conferir o link de afiliado',note:'O link ainda não foi confirmado.',action:'Conferir link',href:'/admin/marketing?campanha='+plannedId+'&produto='+body.id+'#links-afiliado'}]},
      ready:{count:0,items:[]}, active:{count:0,items:[]},audit:{checked:1,editorial:0,price:0,hold:1}},
    '/admin/marketing-data':{items:campaignRows,products:[body],views:5,clicks:2,channels:{},ranking:[]},
    '/admin/shopee-links':{campaigns:[campaignFixture],jobs:shopeeJob?[shopeeJob]:[]},
    '/admin/offer-health':{offers:[limited,other]},
    '/admin/offer-fallback-data':{products:[body,another],sources:[]},
    '/admin/site':{products:[body,another]},
    '/api/offers':{offers:{}},
    '/admin/operator-data':{reviews:{items:[]},agents:{items:[]}},
    '/admin/council-action-data':{items:[block]},
    '/admin/erp-data':{decisions:[{department:'pricing',outcome_status:'pending'},{department:'pricing',outcome_status:'pending'},
      {department:'pricing',outcome_status:'approved'},{department:'sales_meta',outcome_status:'pending'}]},
    '/admin/workdesk-data':{entries:[{kind:'revision',title:'Revisão 24 da vitrine',time:Date.now()}]},
   }[p];
   return route.fulfill({status:data?200:503,contentType:'application/json',body:JSON.stringify(data||{})});
 });
 await page.goto(base+'/admin');
 await page.getByRole('heading',{name:'O que fazer agora',exact:true}).waitFor();
 const shortcuts=page.getByRole('navigation',{name:'Ações rápidas do Comando'});
 for(const [key,href,total] of [
   ['prices','/admin/erp#erp-decisions-tab','2'],
   ['council','/admin/sala#fila-de-decisoes','1'],
   ['publication','/admin/publicacao#decisoes-publicacao','1'],
 ]){
  const link=shortcuts.locator('[data-quick-action="'+key+'"]');
  assert.equal(await link.getAttribute('href'),canonicalAdminHref(href));
  await link.locator('[data-quick-count]').filter({hasText:new RegExp('^'+total+'$')}).waitFor();
 }
 assert.equal(await shortcuts.locator('a').count(),3);
 assert.match(await shortcuts.locator('[data-quick-action="prices"]').innerText(),/30 registros/);
 assert.match(await shortcuts.locator('[data-quick-action="publication"]').innerText(),/WhatsApp/);

 await page.getByText('Preview',{exact:true}).waitFor();
 const opener=page.locator('#mc-open');
 await opener.click();
 await page.getByRole('dialog',{name:'Menu de módulos'}).waitFor();
 assert.equal(await opener.getAttribute('aria-expanded'),'true');
 assert.ok(await page.locator('#mc-results a[aria-current="page"]').count());
 await page.keyboard.press('Escape');
 // Native dialog dispatches its close event on the next task in some Chromium builds.
 await page.waitForFunction(()=>document.getElementById('mc-open')?.getAttribute('aria-expanded')==='false');
 assert.equal(await opener.getAttribute('aria-expanded'),'false');
 assert.ok(await opener.evaluate(e=>e===document.activeElement));
 await page.locator('#desk-blocked').getByRole('link',{name:'Ver evidências'}).click();
 await page.getByRole('heading',{name:body.name,exact:true}).waitFor();
 assert.match(page.url(),/produto=lattafa-asad&origem=acoes#comparativo$/);
 assert.equal(await page.locator('#offer-compare-list').getByRole('heading',{name:another.name,exact:true}).count(),0);
 await page.getByText('Dados insuficientes',{exact:true}).waitFor();
 await page.getByText('Ver detalhes da cotação',{exact:true}).click();
 await page.getByRole('link',{name:'Consultar fontes alternativas'}).click();
 await page.waitForFunction(()=>document.querySelector('#fallback-product')?.value==='lattafa-asad');
 await page.getByRole('link',{name:'Voltar à fila de ações'}).click();
 await page.getByRole('heading',{name:'O que fazer agora',exact:true}).waitFor();
 assert.ok(page.url().endsWith('/admin#acoes'));
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>document.documentElement.clientWidth+1),false);
 for(const width of [320,760]) {
   await settleNavigation(page);
   await page.setViewportSize({width,height:780});
   await opener.click();
   await page.getByRole('dialog',{name:'Menu de módulos'}).waitFor();
   assert.equal(await page.getByRole('searchbox',{name:'Buscar módulos'}).isVisible(),true);
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>document.documentElement.clientWidth+1),false);
   await page.keyboard.press('Escape');
   await page.waitForFunction(()=>!document.getElementById('mc-finder')?.open && document.getElementById('mc-open')?.getAttribute('aria-expanded')==='false');
 }
 const openReviewDetails=async()=>{
  const details=page.locator('#review-detail .review-extra');
  await details.waitFor({state:'attached'});
  if(await details.getAttribute('open')===null)await details.locator('summary').first().click();
 };
 await page.goto(base+'/admin/revisoes?view=pending#propostas');
 await page.getByText('1 assunto(s) · 2 versão(ões)',{exact:true}).waitFor();
 await openReviewDetails();
 await page.getByText('Agora: R$ 149,90',{exact:true}).waitFor();
 await page.getByText('Ver 1 versão(ões) anterior(es) · 1 pendente(s)',{exact:true}).click();
 await page.locator('.review-version-list button').click();
 await openReviewDetails();
 await page.getByText('Arquivar esta versão anterior',{exact:true}).click();
 await page.getByRole('textbox',{name:'Motivo do arquivamento'}).fill('O preço foi atualizado.');
 await page.getByRole('button',{name:'Arquivar e manter no histórico'}).click();
 await page.getByText('1 assunto(s) · 1 versão(ões)',{exact:true}).waitFor();
 await page.getByRole('button',{name:'Histórico',exact:true}).click();
 await page.getByText('Motivo: O preço foi atualizado.',{exact:true}).waitFor();
 assert.equal(await page.getByRole('button',{name:'Aprovar para vitrine Preview'}).count(),0);
 await page.getByRole('button',{name:'Mudou desde a última revisão',exact:true}).click();
 await page.getByRole('heading',{name:'Diferenças desde a última revisão',exact:true}).waitFor();
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>document.documentElement.clientWidth+1),false);
 const desktop=await browser.newContext({viewport:{width:1280,height:900}});
 const p2=await desktop.newPage();
 await p2.route('**/*',async route=>{
   const url=new URL(route.request().url()); if(url.origin!==base)return route.abort();
   if(url.pathname==='/admin')return route.fulfill({contentType:'text/html',body:await admin({request:new Request(url)}).text()});
   if(/^\/assets\/[a-z0-9][a-z0-9._-]*$/i.test(url.pathname)&&existsSync('.'+url.pathname))
     return route.fulfill({contentType:url.pathname.endsWith('.js')?'application/javascript':'text/css',body:readFileSync('.'+url.pathname)});
   return route.fulfill({status:503,body:'{}'});
 });
 await p2.goto(base+'/admin');
 const sidebar=p2.getByRole('navigation',{name:'Administração'});
 await p2.waitForFunction(()=>document.querySelectorAll('#admin-navigation a').length===17);
 assert.deepEqual(await sidebar.locator('summary').allTextContents(),['Operação Diária','Loja','Conteúdo','Dinheiro','Ajustes']);
 await p2.locator('html.mc-areas .mc-rail').waitFor(); assert.equal(await sidebar.locator('details[open]:not([hidden])').count(),2);
 assert.equal(await sidebar.locator('details').first().getAttribute('open'),'');
 await sidebar.locator('summary').first().click();
 assert.equal(await sidebar.locator('details').first().getAttribute('open'),'');
 await p2.locator('#command-quick [data-quick-count][data-state="unavailable"]').first().waitFor();
 assert.deepEqual(await p2.locator('#command-quick [data-quick-count]').allTextContents(),['—','—','—']);
 assert.equal(await sidebar.locator('[aria-current="page"]').count(),1);
 await p2.locator('#control-theme').selectOption('dark');
 assert.equal(await p2.locator('html').getAttribute('data-bs-theme'),'dark');
 await settleNavigation(page);
 await page.setViewportSize({width:320,height:780});
 await page.goto(base+'/admin/marketing');
 const flow=page.locator('#fluxo');
 await flow.getByRole('heading',{name:'Próximo passo do marketing'}).waitFor();
 await flow.getByRole('link',{name:'Abrir revisão'}).waitFor();
 await flow.getByRole('heading',{name:'Ritmo das campanhas Piloto'}).waitFor();
 await flow.getByText('1 de 1 ativas · 3 de 3 planejadas · 1 de 1 ativações nos últimos 7 dias.',{exact:true}).waitFor();
 await flow.getByText('Sinais de demanda e mudança de nível',{exact:true}).click();
 await flow.getByText('Cliques não são vendas.',{exact:false}).waitFor();
 await flow.getByRole('button',{name:'Resolver pendência · 1'}).click();
 await flow.getByRole('link',{name:'Conferir link',exact:true}).waitFor();
 await flow.getByText('Conferência de informações',{exact:true}).click();
 await flow.getByText('1 com informação pendente.',{exact:false}).waitFor();
 assert.equal(await page.locator('#marketing-metrics').isVisible(),false);
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>document.documentElement.clientWidth+1),false);
 await page.goto(base+'/admin/marketing#editorial');
 await page.getByRole('heading',{name:'Editorial orgânico'}).waitFor();
 await page.getByText('Lattafa · ficha oficial do Asad',{exact:true}).waitFor();
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>document.documentElement.clientWidth+1),false);
 await page.locator('#organic-code').fill('6291108735411');
 await page.locator('#organic-lookup').getByRole('button',{name:'Buscar',exact:true}).click();
 await page.getByText('Não encontrei ficha para esse código.',{exact:false}).waitFor();
 await page.getByRole('button',{name:'Enviar para revisão',exact:true}).click();
 await page.getByText('Proposta na fila de revisão. Nada foi divulgado.',{exact:true}).waitFor();
 await page.getByRole('link',{name:'Abrir na revisão',exact:true}).click();
 await page.getByRole('textbox',{name:'Legenda editorial'}).waitFor();
 assert.match(await page.getByRole('textbox',{name:'Legenda editorial'}).inputValue(),/Publicidade/);
 const area=page.getByRole('group',{name:'Áreas de decisão'});
 await area.getByRole('button',{name:'Produto e imagens · 0',exact:true}).click();
 await page.getByText('Nenhuma proposta corresponde aos filtros.',{exact:true}).waitFor();
 await area.getByRole('button',{name:'Marketing · 1',exact:true}).click();
 await page.getByRole('textbox',{name:'Legenda editorial'}).waitFor();
 assert.ok(await page.getByRole('button',{name:'Aprovar para vitrine Preview',exact:true}).isVisible());
 const approvalEffect=page.getByText('Se aprovar: Publica na vitrine Preview',{exact:false});
 assert.equal(await page.locator('details.review-extra').getAttribute('open'),null);
 assert.equal(await approvalEffect.isVisible(),false);
 await openReviewDetails();
 await approvalEffect.waitFor();
 await page.goto(base+'/admin/marketing?campanha='+plannedId+'#links-shopee');
 const shopee=page.locator('#links-shopee');
 await shopee.getByRole('heading',{name:'Links Shopee',exact:true}).waitFor();
 await page.waitForFunction(id=>document.querySelector('#shopee-campaign')?.value===id,plannedId);
 assert.equal(await shopee.getByLabel('Sub ID usado no portal').isVisible(),true);
 await shopee.getByLabel('Operação').selectOption('queue');
 assert.equal(await shopee.getByLabel('Sub ID usado no portal').isVisible(),false);
 await shopee.getByLabel('Link direto do anúncio').fill(shopeeOrigin);
 await shopee.getByRole('checkbox').check();
 await shopee.getByRole('button',{name:'Deixar pedido na fila'}).click();
 await shopee.getByText('Na fila da API',{exact:false}).waitFor();
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>document.documentElement.clientWidth+1),false);
 await page.goto(base+'/admin/marketing?campanha='+plannedId+'#campanhas');
 const toCheck=page.locator('.campaign-highlight');
 await toCheck.getByRole('button',{name:'Copiar link',exact:true}).click();
 await page.locator('#marketing-message').filter({hasText:'Confira o link de afiliado antes de liberar.'}).waitFor();
 await toCheck.getByRole('link',{name:'Conferir link de afiliado'}).click();
 const verify=page.locator('#links-afiliado');
 await verify.getByRole('heading',{name:'Links de afiliado',exact:true}).waitFor();
 await page.waitForFunction(()=>document.querySelector('#release-item')?.value==='catalog:lattafa-asad');
 await verify.getByLabel('Anúncio direto do Mercado Livre').fill('https://produto.mercadolivre.com.br/MLB-123456789-asad');
 await verify.getByRole('checkbox').check();
 await verify.getByRole('button',{name:'Confirmar link'}).click();
 await verify.getByText('Link conferido. A publicação continua manual.').waitFor();
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>document.documentElement.clientWidth+1),false);
 await page.goto(base+'/admin/marketing#campanhas');
 const list=page.locator('#marketing-campaigns');
 await page.locator('#marketing-metrics').waitFor({state:'visible'});
 await list.getByText('Campanha que já está ativa',{exact:true}).waitFor();
 assert.equal(await list.getByText('Rascunho anterior',{exact:true}).count(),0);
 const planned=page.getByRole('button',{name:'Planejadas · 3',exact:true});
 await planned.click();
 const groups=list.locator('details.campaign-group');
 assert.equal(await groups.count(),2);
 assert.equal(await groups.first().getAttribute('open'),null);
 const insta=groups.filter({hasText:'Instagram · 2 rascunho(s)'});
 await insta.locator('summary').click();
 assert.equal(await insta.locator('article').first().getByText('Asad editorial recente',{exact:true}).isVisible(),true);
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>document.documentElement.clientWidth+1),false);
 await page.getByRole('navigation',{name:'Áreas desta página'}).getByRole('link',{name:'Editorial orgânico',exact:true}).click();
 await page.getByRole('heading',{name:'Editorial orgânico',exact:true}).waitFor();
 await opener.click();
 const modules=page.getByRole('dialog',{name:'Menu de módulos'});
 await modules.getByRole('searchbox',{name:'Buscar módulos'}).fill('editorial orgânico');
 const found=page.locator('#mc-results a[href$="#editorial"]');
 await found.waitFor({state:'attached'});
 assert.equal((await found.textContent()).trim(),'Editorial orgânico');
 await page.keyboard.press('Escape');
 await page.goto(base+'/admin/marketing?campanha='+plannedId+'#campanhas');
 const focused=list.locator('.campaign-highlight');
 await focused.getByText('Asad editorial recente',{exact:true}).waitFor();
 await focused.getByRole('button',{name:'Encerrar rascunho',exact:true}).click();
 const closeModal=page.locator('#marketing-dialog');
 await closeModal.getByRole('button',{name:'Cancelar',exact:true}).click();
 assert.equal(campaignWrites,0);
 await focused.getByRole('checkbox',{name:/Selecionar rascunho Asad editorial recente/}).check();
 await list.getByRole('checkbox',{name:/Selecionar rascunho Rascunho anterior/}).check();
 await page.getByRole('button',{name:'Encerrar selecionadas',exact:true}).click();
 const bulkModal=page.locator('#draft-batch-dialog');
 assert.equal(await bulkModal.locator('li').count(),2);
 await bulkModal.getByRole('button',{name:'Cancelar',exact:true}).click();
 assert.equal(campaignWrites,0);
 // Select in display order to exercise both older and newer rows.
 await page.getByRole('button',{name:'Limpar seleção',exact:true}).click();
 await list.getByRole('checkbox',{name:/Selecionar rascunho Rascunho anterior/}).check();
 await focused.getByRole('checkbox',{name:/Selecionar rascunho Asad editorial recente/}).check();
 await page.getByRole('button',{name:'Encerrar selecionadas',exact:true}).click();
 await bulkModal.getByRole('button',{name:'Confirmar encerramento',exact:true}).click();
 await page.getByRole('button',{name:'Planejadas · 1',exact:true}).waitFor();
 assert.equal(campaignWrites,1);
 await page.getByRole('button',{name:'Encerradas · 3',exact:true}).click();
 await list.getByText('Asad editorial recente',{exact:true}).waitFor();
 await list.getByText('Rascunho anterior',{exact:true}).waitFor();
 assert.equal(campaignRows.length,5);
 await page.goto(base+'/admin/publicacao?revisao='+editorialId+'#decisoes-publicacao');
 const sala=page.locator('#decisoes-publicacao');
 await sala.getByRole('heading',{name:'Decisões de revisão'}).waitFor();
 const choose=sala.getByRole('link',{name:'Escolher canal de publicação'});
 await choose.click();
 const channels=page.locator('#canais-publicacao');
 await channels.getByText('Envio manual desta peça',{exact:true}).click();
 const prepared=channels.getByRole('button',{name:'Copiar legenda e link aprovados'});
 await page.waitForFunction(()=>!document.getElementById('channel-copy')?.disabled);
 reviewRevoked=true;
 await prepared.click();
 await channels.getByText('A revisão mudou. Confira a versão atual antes de divulgar.',{exact:true}).waitFor();
 await page.goto(base+'/admin/publicacao?revisao='+editorialId+'#decisoes-publicacao');
 await sala.getByText('Não liberado',{exact:true}).waitFor();
 const reason=sala.getByText('Proposta rejeitada.',{exact:true});
 assert.equal(await reason.isVisible(),false);
 await sala.getByText('Mais opções deste material',{exact:true}).click();
 await reason.waitFor();
 assert.equal(await sala.getByRole('button',{name:'Não liberadas · 1'}).isVisible(),false);
 assert.equal(await choose.count(),0);
 assert.equal(publicationRequests,1);
 roundTrip=true;
 await page.reload();
 await sala.getByRole('link',{name:'Conferir link de afiliado',exact:true}).click();
 await page.getByText('O link desta campanha Shopee ainda não está disponível para conferência. Não selecionamos um anúncio do Mercado Livre.',{exact:true}).waitFor();
 assert.equal(await page.locator('#release-item').inputValue(),'');
 const register=page.locator('#links-afiliado').getByRole('link',{name:'Registrar link na Shopee'});
 assert.match(await register.getAttribute('href'),new RegExp('revisao='+editorialId));
 shopeeReady=true;
 await page.reload();
 await page.waitForFunction(id=>document.querySelector('#release-item')?.value==='shopee:'+id,plannedId);
 await page.locator('#links-afiliado').getByRole('checkbox').check();
 await page.locator('#links-afiliado').getByRole('button',{name:'Confirmar link'}).click();
 await page.getByRole('link',{name:'Voltar ao material na Sala'}).click();
 await sala.getByRole('heading',{name:'Editorial do Asad',exact:true}).waitFor();
 assert.equal(await sala.getByText('Outro material, não selecionado',{exact:true}).count(),0);
 assert.equal(campaignWrites,1);
 assert.equal(publicationRequests,1);
 await page.goto(base+'/admin/publicacao?revisao='+editorialId+'#historico-publicacao');
 const timeline=page.locator('#historico-publicacao');
 await timeline.getByRole('heading',{name:'O que mudou',exact:true}).waitFor();
 await timeline.locator('.pt-before').getByText('Baunilha e café.',{exact:false}).waitFor();
 await timeline.locator('.pt-after').getByText('Pimenta-preta e café.',{exact:false}).waitFor();
 assert.equal(await timeline.locator('.pt-compare-grid mark').count(),2);
 await timeline.getByRole('button',{name:/Versão existente/}).click();
 await timeline.getByText('Ponto de partida: não há uma versão anterior registrada para comparar.',{exact:true}).waitFor();
 await timeline.getByRole('searchbox',{name:'Buscar publicação'}).fill('não existe');
 await timeline.getByText('Nenhuma publicação encontrada.',{exact:true}).waitFor();
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>document.documentElement.clientWidth+1),false);
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>document.documentElement.clientWidth+1),false);
 await page.goto(base+'/admin/parceiros#selecao');
 const selection=page.locator('#selecao');
 await selection.getByRole('heading',{name:'Seleção de marcas e produtos'}).waitFor();
 await selection.getByText('Aguardando aprovação da marca',{exact:true}).waitFor();
 assert.equal(await selection.getByRole('button',{name:/Aprovar produto/}).count(),0);
 await selection.getByText('Documentar decisão sobre a marca',{exact:true}).click();
 assert.equal(await selection.getByRole('button',{name:/Aprovar marca/}).getAttribute('data-intent'),'decision');
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>document.documentElement.clientWidth+1),false);
 assert.equal(errors.length,0,errors.join('\n'));
 console.log('Admin: menu e tema no desktop; 320/375/760 px, foco, bloqueio do Asad, evidências e volta no celular.');
}finally{await browser.close();}
