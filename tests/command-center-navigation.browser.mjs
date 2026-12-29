import assert from 'node:assert/strict';
import {readFile,stat,mkdir} from 'node:fs/promises';
import {resolve,sep} from 'node:path';
import {pathToFileURL} from 'node:url';
import {PANEL_PREVIEW,adminModules} from '../assets/panel-navigation-model.js';
import {onRequestGet as home} from '../functions/admin/index.js';
import {onRequestGet as approvals} from '../functions/admin/aprovacoes.js';
import {onRequestGet as team} from '../functions/admin/equipe.js';
import {onRequestGet as marketing} from '../functions/admin/marketing.js';
import {onRequestGet as publication} from '../functions/admin/publicacao.js';
import {onRequestGet as finance} from '../functions/admin/financeiro.js';
import {onRequestGet as connections} from '../functions/admin/conexoes.js';

const root=resolve(import.meta.dirname,'..');
const origin=PANEL_PREVIEW,production='https://meccartplace.pages.dev';
const {chromium}=await import(pathToFileURL(process.env.PW_CORE).href);
const browser=await chromium.launch({executablePath:process.env.EDGE_EXE,headless:true,args:['--disable-gpu','--no-sandbox']});
const pages=new Map([
 ['/admin',home],['/admin/aprovacoes',approvals],['/admin/equipe',team],['/admin/marketing',marketing],
 ['/admin/publicacao',publication],['/admin/financeiro',finance],['/admin/conexoes',connections],
]);
const requests=[],errors=[],sourceFailures=new Set();
const fixtureTitle='Produto TESTE — conferir cotação';
const fixtureReview='Revisão TESTE — conferir criativo';
const data={
 '/admin/command-center-queue':{version:1,observedAt:Date.now(),counts:{
  criticalPrices:{state:'available',value:1,note:'TESTE Coleta crítica'},reviewItems:{state:'available',value:1,note:'TESTE Revisão'},publications:{state:'unavailable',value:null,note:'Conferência final indisponível'}},
  tasks:[{rank:1,title:fixtureTitle,meta:'TESTE',url:'/admin/aprovacoes?aba=erp#fila-hoje'},{rank:2,title:fixtureReview,meta:'TESTE',url:'/admin/aprovacoes'}],
  alerts:[],partial:true,notes:[]},
 '/admin/command-center-metrics':{version:1,observedAt:Date.now(),metrics:{},trend:null},
 '/admin/collection-health':{status:'available',items:[{id:'fixture-001',name:fixtureTitle,status:'failed'}]},
 '/admin/team-data':{items:[{id:'fixture-rev',title:fixtureReview,kind:'campaign_draft',actionable:true,status:'awaiting_review'}],alerts:[],proposals:[]},
 '/admin/erp-data':{decisions:[],products:[]},
 '/admin/review-publication':{items:[{id:'fixture-pub',state:'ready',title:'Publicação TESTE — conferir versão aprovada'}]},
 '/admin/affiliate-link-guard':{products:[],shopee:[]},
 '/admin/traffic':{status:'available',total:0,attributed:0,unattributed:0,channels:[]},
 '/admin/marketing-data':{items:[]},
 '/admin/review-data':{alerts:[]},
};
async function setup(page){
 page.on('pageerror',err=>errors.push([new URL(page.url()).pathname,err.message]));
 await page.route('**/*',async route=>{
   const req=route.request(),u=new URL(req.url());requests.push([u.origin,u.pathname,req.method()]);
   if(![origin,production].includes(u.origin))return route.abort();
   assert.equal(req.method(),'GET','Somente leitura nesta validação');
   if(pages.has(u.pathname)){
    const response=await pages.get(u.pathname)({request:new Request(u),env:{}});
    return route.fulfill({status:response.status,contentType:'text/html; charset=utf-8',body:await response.text()});
   }
   // Keep actual JS and CSS; no private data and no external service.
   if(u.pathname.startsWith('/assets/')){
    const p=resolve(root,u.pathname.slice(1));
    if(!p.startsWith(root+sep)||!(await stat(p).catch(()=>null))?.isFile())return route.fulfill({status:404,body:''});
    const contentType=p.endsWith('.js')?'application/javascript':p.endsWith('.css')?'text/css':undefined;
    return route.fulfill({contentType,body:await readFile(p)});
   }
   if(sourceFailures.has(u.pathname))return route.fulfill({status:503,json:{error:'Indisponível'}});
   return route.fulfill({json:data[u.pathname]||{items:[],alerts:[]}});
 });
}
async function screenshot(page,name){
 if(!process.env.COMMAND_CENTER_SCREEN_DIR)return;
 await mkdir(process.env.COMMAND_CENTER_SCREEN_DIR,{recursive:true});
 await page.screenshot({path:resolve(process.env.COMMAND_CENTER_SCREEN_DIR,name+'.png'),fullPage:!name.startsWith('mobile')});
}
function shown(page,selector){return page.locator(selector).first().isVisible();}
try{
 const desktop=await browser.newPage({viewport:{width:1280,height:900},reducedMotion:'reduce'});
 await setup(desktop);
 await desktop.goto(origin+'/admin');
 await desktop.locator('.obs-ready').waitFor();
 await desktop.getByRole('heading',{name:fixtureTitle}).first().waitFor();
 assert.ok(await shown(desktop,'.obs-sidebar'));
 assert.equal(await shown(desktop,'.sidebar'),false);
 assert.equal(await shown(desktop,'.obs-mobile'),false);
 assert.equal(await desktop.locator('.obs-sidebar a[aria-current="page"]').count(),1);
 assert.equal(await desktop.locator('.obs-sidebar a[aria-current="page"]').getAttribute('href'),'/admin');
 assert.deepEqual(await desktop.locator('.obs-count strong').allTextContents(),['1','1','—']);
 assert.match(await desktop.locator('.obs-next h2').innerText(),/TESTE/);
 await screenshot(desktop,'desktop-dados-fixture');
 await desktop.getByRole('button',{name:'Pular por agora'}).click();
 assert.notEqual(await desktop.locator('.obs-next h2').innerText(),fixtureTitle);
 const writesAt=()=>requests.filter(x=>x[2]!=='GET').length;
 assert.equal(writesAt(),0);
 // Ctrl+K opens exactly one visible dialog, static tabs remain searchable.
 await desktop.keyboard.press('Control+k');
 const dialog=desktop.getByRole('dialog',{name:'Buscar no painel'});
 await dialog.waitFor();assert.equal(await desktop.locator('dialog[open]').count(),1);
 const search=dialog.getByRole('searchbox');
 await search.fill('Orquestrador');
 const pilot=dialog.getByRole('link',{name:/Laboratório multiagente/});
 await pilot.waitFor();assert.equal(await pilot.getAttribute('href'),'/admin/equipe#multiagent-pilot');
 await dialog.getByRole('button',{name:'Fechar'}).click();
 assert.equal(await dialog.isVisible(),false);
 // All named legacy destinations present despite lack of live data.
 await desktop.keyboard.press('Control+k');
 await search.fill('Bases dos Agentes');
 assert.equal(await dialog.getByRole('link',{name:/Bases dos Agentes/}).first().getAttribute('href'),'/admin/bases-agentes');
 await search.fill('Registrar Shopee');
 assert.equal(await dialog.getByRole('link',{name:/Registrar Shopee/}).first().getAttribute('href'),'/admin/marketing#links-shopee');
 await desktop.keyboard.press('Escape');
 await desktop.locator('.obs-sidebar .obs-theme-control select').selectOption('light');
 assert.equal(await desktop.locator('html').getAttribute('data-bs-theme'),'light');
 await desktop.reload();await desktop.locator('.obs-ready').waitFor();
 assert.equal(await desktop.locator('html').getAttribute('data-bs-theme'),'light');
 assert.equal(await desktop.locator('.obs-sidebar .obs-theme-control select').inputValue(),'light');
 await screenshot(desktop,'desktop-tema-claro');
 await desktop.locator('.obs-sidebar .obs-theme-control select').selectOption('dark');
 // Direct rare route and query, preserve URL and active area.
 await desktop.goto(origin+'/admin/equipe#multiagent-pilot');
 await desktop.locator('#multiagent-pilot').waitFor();
 assert.equal(await desktop.locator('.obs-sidebar a[aria-current="page"]').getAttribute('href'),'/admin/equipe#multiagent-pilot');
 await desktop.goto(origin+'/admin/aprovacoes?aba=erp#fila-hoje');
 await desktop.locator('.obs-ready').waitFor();
 assert.match(desktop.url(),/aba=erp#fila-hoje$/);
 assert.equal(await desktop.locator('.obs-sidebar a[aria-current="page"]').getAttribute('href'),'/admin/aprovacoes');
 console.log('Desktop: navegação única, busca estática, tema persistido, fila e laboratório acessíveis.');

 const mobile=await browser.newPage({viewport:{width:360,height:780},hasTouch:true,isMobile:true,reducedMotion:'reduce'});
 await setup(mobile);await mobile.goto(origin+'/admin');
 await mobile.locator('.obs-ready').waitFor();await mobile.getByRole('heading',{name:fixtureTitle}).first().waitFor();
 assert.equal(await shown(mobile,'.obs-sidebar'),false);
 assert.equal(await shown(mobile,'.sidebar'),false);
 assert.ok(await shown(mobile,'.obs-mobile'));
 assert.deepEqual(await mobile.locator('.obs-mobile-link').allTextContents(),['Hoje','Aprovar','Publicar','Resultados']);
 assert.equal(await mobile.locator('.obs-mobile-more').innerText(),'Mais');
 for(const width of [320,360,390,760,1280]){
  await mobile.setViewportSize({width,height:780});
  assert.ok(await mobile.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth+2),'overflow '+width);
 }
 await mobile.setViewportSize({width:360,height:780});
 await screenshot(mobile,'mobile-dados-fixture');
 await mobile.getByRole('button',{name:'Mais áreas'}).click();
 const more=mobile.locator('.obs-popover');await more.waitFor({state:'visible'});
 await more.locator('details[data-obs-group="Equipe e IA"] summary').click();
 assert.equal(await more.getByRole('link',{name:'Laboratório multiagente'}).getAttribute('href'),'/admin/equipe#multiagent-pilot');
 await more.locator('.obs-theme-control select').selectOption('light');
 assert.equal(await mobile.locator('html').getAttribute('data-bs-theme'),'light');
 await more.locator('.obs-theme-control select').selectOption('dark');
 await screenshot(mobile,'mobile-mais-aberto');
 await more.getByRole('button',{name:'Fechar'}).click();
 await mobile.getByRole('link',{name:'Aprovar',exact:true}).click();
 assert.equal(new URL(mobile.url()).pathname,'/admin/aprovacoes');
 await mobile.getByRole('link',{name:'Publicar',exact:true}).click();
 assert.equal(new URL(mobile.url()).pathname,'/admin/publicacao');
 await mobile.getByRole('link',{name:'Resultados',exact:true}).click();
 assert.match(mobile.url(),/marketing#desempenho$/);
 console.log('Android: 5 destinos, áreas raras e tema no menu Mais; 320/360/390/760/1280 sem overflow.');

 sourceFailures.add('/admin/command-center-queue');sourceFailures.add('/admin/command-center-metrics');sourceFailures.add('/admin/collection-health');sourceFailures.add('/admin/team-data');sourceFailures.add('/admin/erp-data');sourceFailures.add('/admin/review-publication');sourceFailures.add('/admin/traffic');sourceFailures.add('/admin/affiliate-link-guard');
 await desktop.goto(origin+'/admin');
 await desktop.locator('.obs-next').filter({hasText:'Dados indisponíveis.'}).waitFor();
 assert.deepEqual(await desktop.locator('.obs-count strong').allTextContents(),['—','—','—']);
 assert.match(await desktop.locator('.obs-queue-box').innerText(),/Não foi possível confirmar outras ações/);
 await screenshot(desktop,'desktop-fontes-indisponiveis');
 await desktop.keyboard.press('Control+k');
 await search.fill('Segurança e backups');
 assert.equal(await dialog.getByRole('link',{name:/Segurança e backups/}).first().getAttribute('href'),'/admin/seguranca');
 await desktop.keyboard.press('Escape');
 console.log('Fonte 503: contadores indisponíveis (—), busca continua navegável; sem zeros inventados.');

 await desktop.goto(production+'/admin');
 await desktop.locator('#admin-navigation').waitFor();
 assert.equal(await desktop.locator('html.obs-theme').count(),0);
 assert.equal(await desktop.locator('.obs-topbar,.obs-mobile,.obs-sidebar').count(),0);
 assert.ok(await shown(desktop,'.sidebar'));
 assert.equal(requests.filter(x=>x[2]!=='GET').length,0);
 // Full modules may report missing objects on fixture responses; shell's own code
 // must not throw. The route test above intentionally did not mock every backend.
 const shellErrors=errors.filter(([,e])=>/obsidian|panelLabel|routeMatches|openSearch|themeControls|primaryEntry/i.test(e));
 assert.deepEqual(shellErrors,[]);
 console.log('Produção: shell original preservado; nenhuma escrita; erros atribuídos ao shell:',shellErrors.length);
}finally{await browser.close();}
