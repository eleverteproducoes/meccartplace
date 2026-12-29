import assert from 'node:assert/strict';
import {readFile,stat,mkdir} from 'node:fs/promises';
import {resolve,sep} from 'node:path';
import {pathToFileURL} from 'node:url';
import {onRequestGet as home} from '../functions/admin/index.js';
const root=resolve(import.meta.dirname,'..'),origin='https://feature-control-theme.meccartplace.pages.dev';
const {chromium}=await import(pathToFileURL(process.env.PW_CORE).href);
const browser=await chromium.launch({executablePath:process.env.EDGE_EXE,headless:true,args:['--disable-gpu','--no-sandbox']});
const calls=[],errors=[];let mode='normal';
const now=Date.UTC(2026,11,29,12);
const metric=(value,unit,state='ok',coverage='Cobertura TESTE')=>({state,value,unit,coverage,source:'Fonte fixture TESTE',from:'2026-12-23',to:'2026-12-29',observedAt:now,note:'Registro sintético para validar interface, não dados da operação.'});
const snapshot={version:1,observedAt:now,metrics:{
 views:metric(1234,'count','stale','1/2 redes · parcial'),
 attributedClicks:metric(7,'count'),purchases:metric(null,'count','unavailable'),commissionReceived:metric(15432,'cents')
},trend:{...metric(10,'count'),points:[{day:'2026-12-28',clicks:4,attributed:2},{day:'2026-12-29',clicks:6,attributed:5}]}};
const queue={version:1,observedAt:now,counts:{criticalPrices:{state:'available',value:1,note:'Caso sintético'},reviewItems:{state:'available',value:0,note:'Caso sintético'},publications:{state:'unavailable',value:null,note:'Não confirmado'}},tasks:[{rank:1,title:'Produto TESTE · conferência',meta:'Sem coleta confirmada',url:'/admin/aprovacoes?aba=erp#fila-hoje'}],alerts:[],partial:true,notes:['TESTE: este resumo não representa dados reais.']};
const ssDir=process.env.COMMAND_CENTER_SCREEN_DIR;
async function capture(page,name){if(ssDir){await mkdir(ssDir,{recursive:true});await page.screenshot({path:resolve(ssDir,name+'.png'),fullPage:true});}}
async function setup(page){
 page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/*',async route=>{
  const req=route.request(),u=new URL(req.url());calls.push([u.pathname,u.search,req.method()]);
  assert.equal(req.method(),'GET');
  if(u.origin!==origin)return route.abort();
  if(u.pathname==='/admin'){const r=home({request:new Request(u)});return route.fulfill({body:await r.text(),contentType:'text/html'});}
  if(u.pathname.startsWith('/assets/')){const p=resolve(root,u.pathname.slice(1));if(!p.startsWith(root+sep)||!(await stat(p).catch(()=>null))?.isFile())return route.fulfill({status:404,body:''});return route.fulfill({body:await readFile(p),contentType:p.endsWith('.js')?'application/javascript':p.endsWith('.css')?'text/css':undefined});}
  if(u.pathname==='/admin/command-center-queue')return mode==='fail'?route.fulfill({status:503,json:{}}):route.fulfill({json:queue});
  if(u.pathname==='/admin/command-center-metrics'){
   if(mode==='fail')return route.fulfill({status:503,json:{}});
   if(mode==='zero')return route.fulfill({json:{...snapshot,metrics:{...snapshot.metrics,attributedClicks:metric(0,'count'),commissionReceived:metric(null,'cents','unavailable')},trend:{...snapshot.trend,state:'blocked',value:null,points:[]}}});
   return route.fulfill({json:snapshot});
  }
  if(u.pathname==='/admin/review-data')return route.fulfill({json:{alerts:[]}});
  return route.fulfill({status:503,json:{}});
 });
}
const apiCalls=()=>calls.filter(x=>x[0].startsWith('/admin/'));
try{
 const page=await browser.newPage({viewport:{width:1280,height:900},reducedMotion:'reduce'});await setup(page);
 await page.goto(origin+'/admin');
 await page.locator('.obs-commercial-value').last().filter({hasText:'154,32'}).waitFor();
 await page.getByRole('heading',{name:'Produto TESTE · conferência'}).waitFor();
 await page.waitForTimeout(1300);
 assert.deepEqual(apiCalls().map(x=>x[0]).sort(),['/admin/command-center-metrics','/admin/command-center-queue','/admin/review-data'].sort());
 assert.deepEqual(await page.locator('.obs-commercial-value').allTextContents(),['1.234','7','—','R$ 154,32']);
 assert.deepEqual(await page.locator('.obs-commercial-card .obs-badge').allTextContents(),['Histórico · desatualizado','Registro disponível','Indisponível','Registro disponível']);
 assert.equal(await page.locator('.obs-commercial-col').count(),2);
 assert.match(await page.locator('.obs-commercial-chart').innerText(),/10 cliques registrados/);
 assert.match(await page.locator('.obs-commercial-provenance').first().innerText(),/Fonte fixture TESTE/);
 assert.deepEqual(await page.locator('.obs-count strong').allTextContents(),['1','0','—']);
 await capture(page,'p2-desktop-fixture');
 for(const width of [320,360,390,760,1280]){
  await page.setViewportSize({width,height:780});
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth+2),'overflow '+width);
 }
 await page.setViewportSize({width:360,height:780});await capture(page,'p2-mobile-fixture');
 mode='zero';const before=apiCalls().length;await page.getByRole('button',{name:'Atualizar resultados'}).click();
 await page.locator('.obs-commercial-value').nth(1).filter({hasText:/^0$/}).waitFor();
 assert.deepEqual(await page.locator('.obs-commercial-value').allTextContents(),['1.234','0','—','—']);
 assert.match(await page.locator('.obs-commercial-chart').innerText(),/Série diária indisponível/);
 assert.equal(apiCalls().length,before+1);
 mode='fail';await page.getByRole('button',{name:'Atualizar resultados'}).click();await page.locator('.obs-commercial-stamp').filter({hasText:'Consulta comercial indisponível'}).waitFor();
 assert.deepEqual(await page.locator('.obs-commercial-value').allTextContents(),['—','—','—','—']);
 await page.getByRole('button',{name:'Atualizar fila'}).click();await page.locator('.obs-next').filter({hasText:'Dados indisponíveis'}).waitFor();
 assert.deepEqual(await page.locator('.obs-count strong').allTextContents(),['—','—','—']);
 await capture(page,'p2-mobile-fontes-indisponiveis');
 assert.deepEqual(errors,[]);
 console.log('P2 Home: 3 consultas GET iniciais; 4 KPIs, cobertura, moedas, datas, zero verificado, séries bloqueadas, 503, atualização manual; 320/360/390/760/1280 sem overflow, sem erro JS.');
 // Historical deep link should activate its own legacy assets; home had none.
 const legacy=['/assets/admin.js','/assets/admin-workdesk.js','/assets/admin-funnel.js','/assets/operation-audit.js','/assets/traffic-sources-panel.js','/assets/operator-queue.js','/assets/affiliate-overview.js'];
 assert.equal(calls.filter(c=>legacy.includes(c[0])).length,0);
 await page.goto(origin+'/admin#trafego');
 await page.waitForFunction(()=>[...document.scripts].some(s=>s.src.endsWith('/assets/admin.js')));
 await page.waitForFunction(()=>[...document.scripts].some(s=>s.src.endsWith('/assets/traffic-sources-panel.js')));
 assert.ok(await page.locator('#trafego').isVisible());
 assert.equal(await page.locator('.obs-commercial').count(),0);
 await page.getByRole('link',{name:'Hoje',exact:true}).click();await page.locator('.obs-commercial').waitFor();
 assert.equal(await page.locator('script[src="/assets/admin.js"]').count(),0);
 console.log('Âncora de tráfego: scripts ativados sob demanda, retorno à Home sem polling legado.');
}finally{await browser.close();}
