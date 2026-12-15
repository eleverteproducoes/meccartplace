import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {DatabaseSync} from 'node:sqlite';
import {onRequestGet as html} from '../functions/admin/radares-agentes.js';
import {onRequestGet,onRequestPost} from '../functions/admin/radares-agentes-data.js';
import {MARKET_PREVIEW} from '../lib/agent-radars.js';
const require=createRequire(import.meta.url),{chromium}=require('playwright');
const browser=await chromium.launch({headless:true,args:['--no-sandbox'],executablePath:process.env.TEST_CHROMIUM_PATH});
const db=new DatabaseSync(':memory:');
function prepare(sql,args=[]){return {bind:(...p)=>prepare(sql,p),run:()=>({meta:db.prepare(sql).run(...args)}),
 first:()=>db.prepare(sql).get(...args),all:()=>({results:db.prepare(sql).all(...args)})};}
const env={TRAFFIC_DB:{prepare,batch:async items=>items.map(x=>x.all())}};
try{
 const page=await browser.newPage({viewport:{width:375,height:800},isMobile:true,hasTouch:true});
 const errors=[];page.on('pageerror',err=>errors.push(err.message));
 await page.route('**/*',async route=>{
  const r=route.request(),url=new URL(r.url());
  if(url.origin!==MARKET_PREVIEW)return route.abort();
  if(url.pathname==='/admin/radares-agentes'||url.pathname==='/admin/radares-agentes-data'){
   const fn=url.pathname.endsWith('-data')?(r.method()==='GET'?onRequestGet:onRequestPost):html;
   const response=await fn({request:new Request(url,{method:r.method(),headers:await r.allHeaders(),body:r.postData()||undefined}),env});
   return route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:await response.text()});
  }
  if(/^\/assets\/[a-z0-9.-]+$/i.test(url.pathname)&&existsSync('.'+url.pathname)){
   const contentType=url.pathname.endsWith('.js')?'text/javascript':url.pathname.endsWith('.css')?'text/css':'image/svg+xml';
   return route.fulfill({contentType,body:readFileSync('.'+url.pathname)});
  }
  return route.fulfill({json:{items:[],alerts:[]}});
 });
 await page.goto(MARKET_PREVIEW+'/admin/radares-agentes?agente=copywriter');
 await page.getByRole('heading',{name:'Maya',exact:true}).waitFor();
 assert.equal(await page.locator('#role-menu a').count(),9);
 await page.getByRole('button',{name:'Usar exemplo da função'}).click();
 assert.equal(await page.getByLabel('O que vamos medir?').inputValue(),'retention');
 await page.getByRole('button',{name:'Registrar hipótese'}).click();
 await page.getByRole('heading',{name:'O próximo Reel terá retenção de pelo menos 35% aos 3 segundos?'}).waitFor();
 await page.locator('#role-menu').getByText('Lucas',{exact:true}).click();
 await page.getByRole('heading',{name:'Lucas',exact:true}).waitFor();
 await page.getByRole('button',{name:'Usar exemplo da função'}).click();
 assert.equal(await page.getByLabel('O que vamos medir?').inputValue(),'priced_products');
 assert.equal(await page.locator('.role-forecast').count(),0);
 await page.locator('#role-menu').getByText('Maya',{exact:true}).click();
 await page.getByRole('heading',{name:'O próximo Reel terá retenção de pelo menos 35% aos 3 segundos?'}).waitFor();
 assert.equal(await page.locator('main').evaluate(el=>el.scrollWidth<=el.clientWidth+1),true);
 assert.deepEqual(errors,[]);
 console.log('Nove radares: Maya e Lucas com métricas separadas, hipótese persistente em tela móvel.');
}finally{await browser.close();}
