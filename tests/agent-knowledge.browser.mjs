import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {DatabaseSync} from 'node:sqlite';
import {onRequestGet as pageHtml} from '../functions/admin/bases-agentes.js';
import {onRequestGet,onRequestPost} from '../functions/admin/bases-agentes-data.js';
import {MARKET_PREVIEW} from '../lib/agent-knowledge.js';
const require=createRequire(import.meta.url),{chromium}=require('playwright');
const browser=await chromium.launch({headless:true,args:['--no-sandbox'],executablePath:process.env.TEST_CHROMIUM_PATH});
const sql=new DatabaseSync(':memory:');
sql.exec('CREATE TABLE site_versions(revision INTEGER,content TEXT)');
function prepare(st,args=[]){return {st,bind:(...p)=>prepare(st,p),run:()=>({meta:sql.prepare(st).run(...args)}),
 first:()=>sql.prepare(st).get(...args),all:()=>({results:sql.prepare(st).all(...args)})};}
const env={TRAFFIC_DB:{prepare,batch:async items=>items.map(x=>/^\s*SELECT/i.test(x.st)?x.all():x.run())}};
try{
 const page=await browser.newPage({viewport:{width:375,height:800},isMobile:true,hasTouch:true});
 const errors=[];page.on('pageerror',error=>errors.push(error.message));
 await page.route('**/*',async route=>{
  const r=route.request(),url=new URL(r.url());
  if(url.origin!==MARKET_PREVIEW)return route.abort();
  if(url.pathname==='/admin/bases-agentes'||url.pathname==='/admin/bases-agentes-data'){
   const fn=url.pathname.endsWith('-data')?(r.method()==='GET'?onRequestGet:onRequestPost):pageHtml;
   const reply=await fn({request:new Request(url,{method:r.method(),headers:await r.allHeaders(),body:r.postData()||undefined}),env});
   return route.fulfill({status:reply.status,headers:Object.fromEntries(reply.headers),body:await reply.text()});
  }
  if(/^\/assets\/[a-z0-9.-]+$/i.test(url.pathname)&&existsSync('.'+url.pathname)){
   const contentType=url.pathname.endsWith('.js')?'text/javascript':url.pathname.endsWith('.css')?'text/css':'image/svg+xml';
   return route.fulfill({contentType,body:readFileSync('.'+url.pathname)});
  }
  return route.fulfill({json:{items:[],alerts:[]}});
 });
 await page.goto(MARKET_PREVIEW+'/admin/bases-agentes?agente=copywriter');
 await page.getByRole('heading',{name:'Base de Maya',exact:true}).waitFor();
 assert.equal(await page.locator('#kb-roles a').count(),9);
 await page.getByRole('button',{name:'Atualizar fontes'}).click();
 await page.getByText('Fonte lida, sem registros',{exact:true}).or(page.getByText('Dados disponíveis',{exact:true})).first().waitFor({timeout:5000}).catch(async()=>{
  await page.getByText('Situação das fontes atualizada.',{exact:false}).waitFor();
 });
 await page.getByText('Adicionar ao acervo',{exact:true}).click();
 await page.getByLabel('Título',{exact:true}).fill('Ilustração preserva a diferença');
 await page.getByLabel('URL da fonte ou caminho de um módulo').fill('/admin/criativos#direcao-maya');
 await page.getByLabel('O que a fonte sustenta?').fill('A onda de som muda quando cruza o microfone.');
 await page.getByRole('button',{name:'Salvar para revisão'}).click();
 const entry=page.locator('.kb-record').filter({has:page.getByRole('heading',{name:'Ilustração preserva a diferença'})});
 await entry.getByText('Em revisão',{exact:true}).waitFor();
 await entry.getByText('Revisar para uso pelo agente',{exact:true}).click();
 await entry.getByRole('checkbox').check();
 await entry.getByRole('button',{name:'Aprovar para contexto'}).click();
 await entry.getByText('Aprovada',{exact:true}).waitFor();
 await page.locator('#kb-roles').getByText('Lucas',{exact:true}).click();
 await page.getByRole('heading',{name:'Base de Lucas',exact:true}).waitFor();
 assert.equal(await page.locator('.kb-record').count(),0);
 assert.equal(await page.locator('main').evaluate(el=>el.scrollWidth<=el.clientWidth+1),true);
 assert.deepEqual(errors,[]);
 console.log('Bases: nove especialistas, fonte, revisão explícita e isolamento em tela móvel.');
}finally{await browser.close();}
