// Offline production-candidate UI, real route markup and assets; all D1/actions mocked.
import assert from 'node:assert/strict';
import {existsSync,readFileSync,mkdirSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {onRequestGet as approvals} from '../functions/admin/aprovacoes.js';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE?pathToFileURL(process.env.PLAYWRIGHT_MODULE).href:'playwright');
const base=process.env.APPROVAL_TEST_ORIGIN||'https://meccartplace.pages.dev';
assert.ok(['https://meccartplace.pages.dev','https://feature-control-theme.meccartplace.pages.dev'].includes(base),'Use apenas a origem de fixture prevista.');
const listing='https://produto.mercadolivre.com.br/MLB-123456789';
const browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{})});
const context=await browser.newContext(),posts=[],gets=[],erpPosts=[];
const exact='fixture-quote-a1',pix='fixture-quote-pix',now=Date.now();
let ready=true,fail=false,verified=false,approved=false;
function products(){return [{id:'fixture1',name:'Redmi (simulação)',link:'https://meli.la/TestFixture',listing,condition:'regular',availability:'available',seller:'Loja teste',variant:'preto',last:null},
{id:'fixture2',name:'Apple (simulação)',link:'https://meli.la/AppleFixture',listing:'https://produto.mercadolivre.com.br/MLB-987654321',condition:'pix',availability:'available',seller:'',variant:'',last:null},
{id:'fixture3',name:'Sem vínculo (simulação)',link:'https://meli.la/NoProofFixture',listing:verified?listing:'',blockedReason:'Vínculo afiliado não verificado.',condition:'regular',availability:'available',last:null},
{id:'fixture4',name:'Indisponível (simulação)',link:'https://meli.la/OutFixture',listing,condition:'regular',availability:'unavailable',last:null}];}
function decision(id,pid,eligible,condition='regular',outcome_status='pending'){return {id,reference_id:pid,department:'pricing',decision_json:JSON.stringify({amount:11990,executor:'browser_manual',collector:'browser-manual',condition}),obs_note:'browser-manual',outcome_status,priceReview:{eligible,fingerprint:(id===exact?'a':'b').repeat(64),reason:eligible?'':'Pix condicional; preço regular ausente.',checkedAt:now,expiresAt:now+86400000},created_at:now}}
await context.route('**/*',async route=>{
 const req=route.request(),u=new URL(req.url());
 if(u.origin!==base)return route.fulfill({status:200,body:'Fixture externo, nenhuma requisição real.'});
 if(u.pathname==='/admin/aprovacoes'){const r=await approvals({request:new Request(u)});return route.fulfill({status:r.status,contentType:'text/html',body:await r.text()});}
 if(u.pathname==='/admin/browser-manual'){
  if(req.method()==='POST'){
   assert.equal(req.headers()['x-sync-key'],undefined);const body=req.postDataJSON();posts.push(body);
   if(fail)return route.fulfill({status:409,json:{error:'Anúncio mudou.'}});
   if(body.action==='verify_link'){verified=true;return route.fulfill({json:{ok:true}})}
   if(body.availability!=='available')return route.fulfill({json:{ok:true,pending:false,reviewable:false,reason:'Tentativa sem preço; validade não renovada.'}});
   return route.fulfill({json:{ok:true,id:body.condition==='pix'?pix:exact,pending:true,reviewable:body.condition!=='pix',reason:body.condition==='pix'?'Pix condicional; preço regular ausente.':''}});
  }
  return route.fulfill({json:{ready,revision:1,products:ready?products():[]}});
 }
 if(u.pathname==='/admin/erp-data'){
  if(req.method()==='POST'){erpPosts.push(req.postDataJSON());approved=true;return route.fulfill({json:{ok:true}})}
  gets.push(u.searchParams.get('decisao'));
  const ds=[decision(pix,'fixture2',false,'pix'),decision(exact,'fixture1',!approved,'regular',approved?'approved':'pending'),{id:'independent',reference_id:'social',department:'sales_meta',decision_json:'{"topic":"Resposta independente"}',salesReview:{fingerprint:'f'.repeat(64)},outcome_status:'pending',created_at:now}];
  return route.fulfill({json:{requestedDecision:u.searchParams.get('decisao'),serverTime:now,products:products(),decisions:ds,policies:[],tasks:[],sync:[]}});
 }
 if(u.pathname==='/admin/collection-health')return route.fulfill({json:{status:'available',updatedAt:now,paused:false,counts:{active:4,over12h:1,over24h:1,noValid:1,never:1,failed:0},items:[]}});
 if(u.pathname==='/admin/decision-center-data')return route.fulfill({json:{now,reviews:{items:[{id:'seo1',kind:'update_seo',title:'SEO independente',status:'awaiting_review',actionable:true,ceoSupported:true,reviewFingerprint:'c'.repeat(64),created_at:now,preview:{revision:1,result:{label:'Pendente'},changes:[],alerts:[]}}],alerts:[]},erp:{decisions:[decision(pix,'fixture2',false,'pix')],products:products(),siteRevision:1},ceo:{proposals:[]},sourceMeta:{reviews:{state:'loaded'},erp:{state:'loaded'},ceo:{state:'loaded'}}}});
 if(u.pathname==='/admin/team-data')return route.fulfill({json:u.searchParams.get('scope')==='reviews'?{items:[{id:'seo1',kind:'update_seo',title:'SEO independente',status:'awaiting_review',actionable:true,created_at:now,preview:{result:{label:'Pendente'},changes:[]}}],alerts:[]}:{proposals:[]}});
 if(u.pathname.startsWith('/assets/')){const f=resolve(u.pathname.slice(1));if(existsSync(f))return route.fulfill({body:readFileSync(f),contentType:u.pathname.endsWith('.css')?'text/css':u.pathname.endsWith('.svg')?'image/svg+xml':'text/javascript'});}
 return route.fulfill({status:404,body:''});
});
try{
 const p=await context.newPage();p.on('dialog',dialog=>dialog.accept());
 const errors=[];p.on('pageerror',e=>errors.push(e.message));
 for(const width of [360,1280]){
  approved=false;verified=false;
  await p.setViewportSize({width,height:900});
  await p.goto(base+'/admin/aprovacoes?aba=erp#fila-hoje');
  const cards=p.locator('[data-bm-card]'),card=cards.first(),form=card.locator('[data-bm-form]');
  await card.waitFor();
  assert.equal(await form.locator('[name=price]').getAttribute('inputmode'),'decimal');
  assert.equal(await form.locator('[name=condition]').inputValue(),'regular');
  assert.equal(await form.locator('[name=listingUrl]').inputValue(),listing);
  assert.equal(await card.locator('.bm-open').getAttribute('target'),'_blank');
  assert.ok((await card.locator('.bm-open').boundingBox()).height>=44);
  assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth+2),false);
  if(process.env.BROWSER_ARTIFACT_DIR){mkdirSync(process.env.BROWSER_ARTIFACT_DIR,{recursive:true});await p.locator('[data-browser-manual]').screenshot({path:join(process.env.BROWSER_ARTIFACT_DIR,'conferencia-producao-'+width+'.png')});}
  const noProof=cards.nth(2);assert.equal(await noProof.locator('[data-bm-form]').count(),0);await noProof.getByText('Vínculo afiliado não verificado.').waitFor();
  await noProof.getByRole('button',{name:'Pular / adiar'}).click();assert.equal(await noProof.locator('.bm-body').isVisible(),false);await noProof.getByRole('button',{name:'Retomar conferência'}).click();
  await noProof.getByText('Conferir vínculo',{exact:true}).click();const linkform=noProof.locator('[data-bm-link]');await linkform.locator('[name=listingUrl]').fill(listing);await linkform.locator('[name=confirmed]').check();await linkform.getByRole('button',{name:'Registrar vínculo verificado'}).click();await noProof.locator('[data-bm-form]').waitFor();assert.equal(posts.at(-1).action,'verify_link');
  const pixCard=cards.nth(1);await pixCard.locator('[name=price]').fill('99,90');await pixCard.locator('[name=confirmed]').check();await pixCard.getByRole('button',{name:'Registrar cotação pendente'}).click();await pixCard.locator('.bm-result').getByText('Pix condicional; preço regular ausente.').waitFor();assert.equal(await pixCard.locator('.bm-review').count(),0);
  const unavailable=cards.nth(3);assert.equal(await unavailable.locator('[name=price]').isDisabled(),true);await unavailable.locator('[name=confirmed]').check();await unavailable.getByRole('button',{name:'Registrar tentativa sem preço'}).click();await unavailable.getByText('Tentativa sem preço; validade não renovada.').waitFor();
  await form.locator('[name=price]').fill('119,90');await form.locator('[name=confirmed]').check();const submit=card.getByRole('button',{name:'Registrar cotação pendente'});
  fail=true;await submit.click();await card.getByText('Anúncio mudou.').waitFor();assert.equal(await form.locator('[name=price]').inputValue(),'119,90');fail=false;
  await submit.click();await card.locator('.bm-review').waitFor();assert.equal(erpPosts.length,width===360?0:1,'No automatic approval');assert.equal(posts.at(-1).price,'119,90');
  await card.locator('.bm-review').click();await p.locator('[data-approval-record="'+exact+'"]').waitFor();
  assert.equal(new URL(p.url()).searchParams.get('decisao'),exact);assert.ok(gets.includes(exact));
  const exactCard=p.locator('[data-approval-record="'+exact+'"]');assert.equal(await exactCard.getAttribute('data-exact'),'true');
  if(base.includes('feature-control-theme')&&width===1280&&await p.locator('#erp-deferred [data-approval-record="'+pix+'"]').count()){
    assert.equal(await p.locator('#erp-decisions [data-approval-record="'+pix+'"]').count(),0,'Adiamento sobrevive à navegação nesta aba');
    await p.locator('#erp-deferred summary').click();await p.locator('#erp-deferred [data-approval-record="'+pix+'"]').getByRole('button',{name:'Retomar'}).click();
  }
  const blocked=p.locator('#erp-decisions [data-approval-record="'+pix+'"]');assert.equal(await blocked.getByRole('button',{name:'Aprovar',exact:true}).isDisabled(),true);
  await blocked.getByRole('button',{name:'Pular / adiar'}).click();assert.equal(await p.locator('#erp-decisions [data-approval-record="'+pix+'"]').count(),0);
  assert.equal(await p.locator('#erp-decisions [data-approval-record="independent"]').getByRole('button',{name:'Aprovar'}).isEnabled(),true);
  await exactCard.getByRole('button',{name:'Aprovar',exact:true}).click();await p.locator('#erp-msg').getByText('Decisão registrada.').waitFor();assert.equal(erpPosts.at(-1).review_scope,'exact');assert.equal(erpPosts.at(-1).id,exact);assert.ok(erpPosts.at(-1).fingerprint);
  await p.goto(base+'/admin/aprovacoes');await p.getByText('SEO independente').waitFor();if(!(await p.getByRole('button',{name:'Site e SEO',exact:false}).isVisible()))await p.getByText('Buscar e filtrar decisões',{exact:true}).click();await p.getByRole('button',{name:'Site e SEO',exact:false}).click();assert.equal(await p.getByText('SEO independente').isVisible(),true);
  assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth+2),false);
  if(process.env.BROWSER_ARTIFACT_DIR)await p.screenshot({path:join(process.env.BROWSER_ARTIFACT_DIR,'fila-producao-'+width+'.png'),fullPage:true});
  console.log('PASS '+base+' '+width+'px: conferência e vínculo separados, Pix sem CTA, erro preserva valor, indisponível, adiar, link exato, escolha humana com fingerprint, SEO independente, sem largura excedente.');
 }
 ready=false;await p.goto(base+'/admin/aprovacoes?aba=erp');await p.getByText('Migration 004 pendente.',{exact:false}).waitFor();assert.equal(await p.locator('[data-bm-card]').count(),0);assert.deepEqual(errors,[]);
 console.log('PASS migration ausente bloqueia formulário; nenhum erro JS nem requisição externa real.');
}finally{await browser.close()}
