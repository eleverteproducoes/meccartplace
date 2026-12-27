import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE?pathToFileURL(process.env.PLAYWRIGHT_MODULE).href:'playwright');
const browser=await chromium.launch({headless:true,...(process.env.EDGE_EXECUTABLE?{executablePath:process.env.EDGE_EXECUTABLE}:{})});
const origin='https://feature-control-theme.meccartplace.pages.dev',base=Date.UTC(2026,11,27,12),H=3600000,D=86400000;
const link=id=>'https://meli.la/Teste'+id;
const card=id=>'<article class="product-card" id="'+id+'" data-product="'+id+'" data-category="Teste"><div class="product-image"><img alt=""></div><div class="product-info"><h3>Produto fictício '+id+'</h3><p>Exemplo de teste</p><p class="offer-detail" aria-live="polite" hidden></p><p class="offer-proof" hidden></p><details class="radar-box"><summary>Radar de compra</summary><div class="radar-data"></div></details><details class="buy-verdict" data-kind="pending"><summary><span>Veredito</span><strong>Em análise</strong></summary><p class="verdict-reason"></p><p class="verdict-meta" hidden></p></details><a class="product-button" href="'+link(id)+'">Ver oferta</a></div></article>';
const markup='<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"></head><body><div class="catalog-actions"><button id="price-alerts" hidden>Alertas</button><button id="catalog-reset">Limpar</button></div><div id="price-news" hidden></div><div id="novidades">'+card('oficial')+card('manual')+'</div><dialog id="price-dialog"><h2 id="price-title"></h2><button id="pa-close">Fechar</button><form id="pa-form" hidden><h3 id="pa-name"></h3><input id="pa-value"><p id="pa-error"></p></form><div id="pa-list"></div><p id="pa-feedback"></p><button id="pa-back">Voltar</button></dialog><script type="module" src="/assets/offers.js"></script></body></html>';
function payload(remainingOfficial,remainingManual){
 const checked=base-D+remainingManual;
 return {offers:{oficial:{link:link('oficial'),price:111.11,checkedAt:base-H+remainingOfficial}},radar:{manual:{link:link('manual'),source:'manual',amount:22222,checked,points:[[checked,22222],[checked-D,25000]],mean:25000,available:true,trust:{label:'Sinais favoráveis',level:'alta',store:'Loja fictícia'}}},verdicts:{manual:{link:link('manual'),kind:'buy',title:'Comprar agora',reason:'Preço fictício R$ 222,22',score:90,checked,expires:checked+D,amount:22222}}};
}
async function fixture({active=false,remainingOfficial=H/2,remainingManual=D/2,failRefresh=false,viewport={width:1280,height:900}}={}){
 const page=await browser.newPage({viewport});
 const errors=[];page.on('pageerror',e=>errors.push(e.message));let reads=0;
 if(active){await page.clock.install({time:new Date(base)});await page.clock.pauseAt(new Date(base+100))}
 await page.addInitScript(({base,active,links})=>{
  if(!active){window.__qaNow=base;Date.now=()=>window.__qaNow;}
  localStorage.setItem('meccartplace:price-alerts:v1',JSON.stringify(links.map(([id,link])=>({id,name:'Teste '+id,link,target:50000}))));
 },{base,active,links:[['oficial',link('oficial')],['manual',link('manual')]]});
 await page.route('**/*',async route=>{
  const u=new URL(route.request().url());if(u.origin!==origin)return route.abort();
  assert.equal(route.request().method(),'GET','sem escrita, API simulada');
  if(u.pathname==='/')return route.fulfill({contentType:'text/html',body:markup});
  if(u.pathname==='/api/offers'){reads++;return failRefresh&&reads>1?route.fulfill({status:503,json:{error:'Falha simulada'}}):route.fulfill({json:payload(remainingOfficial,remainingManual)})}
  if(/^\/assets\/[a-z0-9.-]+\.js$/i.test(u.pathname)&&existsSync('.'+u.pathname))return route.fulfill({contentType:'text/javascript',body:readFileSync('.'+u.pathname)});
  return route.abort();
 });
 await page.goto(origin+'/');
 await page.locator('#oficial .offer-detail').getByText('111,11',{exact:false}).waitFor();
 await page.locator('#manual .offer-detail').getByText('222,22',{exact:false}).waitFor();
 assert.equal(await page.locator('#manual .offer-proof').getAttribute('hidden'),null);
 assert.match(await page.locator('#manual .radar-price').textContent(),/222,22/);
 assert.equal(await page.locator('#manual .buy-verdict').getAttribute('data-kind'),'buy');
 assert.equal(await page.locator('#price-news').getAttribute('data-hits'),'2');
 await page.getByRole('button',{name:'Comparar produtos'}).click();
 return {page,errors,reads:()=>reads};
}
const hidden=(p,sel)=>p.locator(sel).evaluate(e=>e.hidden);
async function verifyAllExpired(page){
 assert.equal(await hidden(page,'#oficial .offer-detail'),true);
 assert.equal(await hidden(page,'#manual .offer-detail'),true);
 assert.equal(await hidden(page,'#manual .offer-proof'),true);
 assert.equal(await page.locator('#manual .offer-detail').textContent(),'');
 assert.equal(await page.locator('#manual .offer-proof').textContent(),'');
 assert.equal(await page.locator('#manual .radar-price').textContent(),'Cotação vencida');
 assert.equal(await page.locator('#manual .radar-series').getByText('222,22',{exact:false}).count(),1,'Histórico datado preservado');
 assert.equal(await page.locator('#manual .buy-verdict').getAttribute('data-kind'),'pending');
 assert.equal(await page.locator('#radar-dialog').getByText('A confirmar',{exact:true}).count(),2);
 assert.equal(await page.locator('#price-news').getAttribute('data-hits'),'0');
}
try{
 const active=await fixture({active:true,remainingOfficial:10000,remainingManual:20000});
 await active.page.clock.runFor(10000);
 assert.equal(await hidden(active.page,'#oficial .offer-detail'),true);
 assert.equal(await hidden(active.page,'#manual .offer-detail'),false);
 assert.equal(await active.page.locator('#price-news').getAttribute('data-hits'),'1');
 await active.page.clock.runFor(10000);await verifyAllExpired(active.page);assert.deepEqual(active.errors,[]);await active.page.close();
 console.log('OK: relógio controlado em página aberta, 1h e 24h, proof/radar/veredito/comparação/alertas');
 for(const [event,width] of [['visibilitychange',390],['focus',1280],['pageshow',390]]){
  const f=await fixture({viewport:{width,height:844}});
  // Advance wall clock without executing browser timers: simulates a frozen/background tab.
  await f.page.evaluate(({base,D})=>{window.__qaNow=base+D+1},{base,D});
  assert.equal(await hidden(f.page,'#manual .offer-detail'),false,'timer deliberadamente não executado');
  await f.page.evaluate(event=>{
   if(event==='visibilitychange')document.dispatchEvent(new Event('visibilitychange'));
   else if(event==='pageshow')window.dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true}));
   else window.dispatchEvent(new Event('focus'));
  },event);
  await verifyAllExpired(f.page);assert.deepEqual(f.errors,[]);await f.page.close();
  console.log('OK: retomada '+event+' '+width+'px sem recarregar, temporizador suspenso');
 }
 const f=await fixture({remainingOfficial:600000,remainingManual:600000,failRefresh:true});
 const failed=f.page.waitForResponse(r=>r.url().endsWith('/api/offers')&&r.status()===503);
 await f.page.evaluate(({base})=>{window.__qaNow=base+300001;document.dispatchEvent(new Event('visibilitychange'))},{base});
 await failed;
 await f.page.locator('#manual .radar-verdict').getByText('Histórico indisponível',{exact:true}).waitFor({state:'attached'});
 assert.equal(await hidden(f.page,'#manual .offer-detail'),false);
 await f.page.evaluate(({base})=>{window.__qaNow=base+600001;window.dispatchEvent(new Event('focus'))},{base});
 assert.equal(await hidden(f.page,'#manual .offer-detail'),true);
 assert.equal(await hidden(f.page,'#oficial .offer-detail'),true);
 assert.equal(await hidden(f.page,'#manual .offer-proof'),true);
 assert.equal(await f.page.locator('#manual .buy-verdict').getAttribute('data-kind'),'pending');
 assert.deepEqual(f.errors,[]);await f.page.close();
 console.log('OK: falha HTTP 503 não renova a validade original; valor antigo ocultado');
}finally{await browser.close()}
