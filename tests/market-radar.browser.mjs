import assert from 'node:assert/strict';
import { existsSync,readFileSync } from 'node:fs';
import {createRequire} from 'node:module';
import {DatabaseSync} from 'node:sqlite';
import {onRequestGet as pageHtml} from '../functions/admin/mercado-radar.js';
import {onRequestGet,onRequestPost} from '../functions/admin/mercado-radar-data.js';
import {MARKET_PREVIEW,ensureMarketRadar} from '../lib/market-radar.js';

const require=createRequire(import.meta.url);
const {chromium}=require('playwright');
const browser=await chromium.launch({headless:true,args:['--no-sandbox'],executablePath:process.env.TEST_CHROMIUM_PATH});
const db=new DatabaseSync(':memory:');
function prepare(sql,args=[]){return {bind:(...p)=>prepare(sql,p),run:()=>({meta:db.prepare(sql).run(...args)}),
 first:()=>db.prepare(sql).get(...args),all:()=>({results:db.prepare(sql).all(...args)})};}
const env={TRAFFIC_DB:{prepare,batch:async list=>list.map(x=>x.all())}};
await ensureMarketRadar(env.TRAFFIC_DB);
db.prepare('INSERT INTO market_radar_sources (id,next_at,status,observed,payload) VALUES(?,?,?,?,?)')
 .run('trends:br',Date.now()+600000,'ok',Date.now(),JSON.stringify([{title:'fone bluetooth',date:'2026-12-14'}]));
try{
 const page=await browser.newPage({viewport:{width:375,height:820},isMobile:true,hasTouch:true,reducedMotion:'reduce'});
 const errors=[];page.on('pageerror',error=>errors.push(error.message));
 await page.route('**/*',async route=>{
  const r=route.request(),url=new URL(r.url());
  if(url.origin!==MARKET_PREVIEW)return route.abort();
  if(url.pathname==='/admin/mercado-radar'||url.pathname==='/admin/mercado-radar-data'){
   const fn=url.pathname.endsWith('radar-data')?(r.method()==='GET'?onRequestGet:onRequestPost):pageHtml;
   const got=await fn({request:new Request(url,{method:r.method(),headers:await r.allHeaders(),body:r.postData()||undefined}),env});
   return route.fulfill({status:got.status,headers:Object.fromEntries(got.headers),body:await got.text()});
  }
  if(/^\/assets\/[a-z0-9.-]+$/i.test(url.pathname)&&existsSync('.'+url.pathname)){
   const contentType=url.pathname.endsWith('.js')?'text/javascript':url.pathname.endsWith('.css')?'text/css':'image/svg+xml';
   return route.fulfill({contentType,body:readFileSync('.'+url.pathname)});
  }
  return route.fulfill({json:{items:[],alerts:[]}});
 });
 await page.goto(MARKET_PREVIEW+'/admin/mercado-radar');
 await page.getByRole('heading',{name:'Perfumes árabes vão ganhar interesse relativo no Brasil?'}).waitFor();
 await page.getByRole('button',{name:'Investigar',exact:true}).click();
 assert.equal(await page.getByLabel('Tema pesquisado').inputValue(),'fone bluetooth');
 await page.getByLabel('Termo de comparação').fill('fone com fio');
 await page.getByRole('button',{name:'Registrar hipótese'}).click();
 const block=page.locator('section.market-panel').filter({has:page.getByRole('heading',{name:'O interesse por fone bluetooth vai crescer?'})});
 await block.waitFor();
 await block.getByText('Registrar evidência',{exact:true}).click();
 await block.getByLabel('Tipo de evidência').selectOption('against');
 await block.getByLabel('Data da observação').fill('2026-12-14');
 await block.getByLabel('URL pública da fonte').fill('https://www.ibge.gov.br/teste');
 await block.getByLabel('O que a fonte sustenta?').fill('A amostra ainda não permite uma interpretação.');
 await block.getByRole('button',{name:'Salvar evidência'}).click();
 await page.getByText('Registro salvo. Nada foi enviado à publicação.').waitFor();
 await page.reload();
 await block.waitFor();
 await block.locator('summary').filter({hasText:'Evidência contrária'}).click();
 await block.getByText('A amostra ainda não permite uma interpretação.').waitFor();
 assert.equal(await page.locator('main').evaluate(el=>el.scrollWidth<=el.clientWidth+1),true);
 assert.deepEqual(errors,[]);
 console.log('Radar: modo móvel, descoberta, hipótese nova e contraponto persistente.');
}finally{await browser.close();}
