import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {DatabaseSync} from 'node:sqlite';
import {onRequestGet as studio} from '../functions/admin/criativos.js';
import {onRequestGet,onRequestPost} from '../functions/admin/maya-direction.js';
const require=createRequire(import.meta.url);
const {chromium}=require('playwright');
const base='https://feature-control-theme.meccartplace.pages.dev';
const browser=await chromium.launch({headless:true,args:['--no-sandbox'],executablePath:process.env.TEST_CHROMIUM_PATH});
const db=new DatabaseSync(':memory:');
function prepare(sql,args=[]){return {bind:(...values)=>prepare(sql,values),run:()=>({meta:db.prepare(sql).run(...args)}),all:()=>({results:db.prepare(sql).all(...args)})};}
const env={TRAFFIC_DB:{prepare}};
try{
 const page=await browser.newPage({viewport:{width:375,height:820},isMobile:true,hasTouch:true,reducedMotion:'reduce',acceptDownloads:true});
 const errors=[];page.on('pageerror',error=>errors.push(error.message));
 await page.route('**/*',async route=>{
  const r=route.request(),url=new URL(r.url());
  if(url.origin!==base)return route.abort();
  const headers=await r.allHeaders();
  const request=new Request(url,{method:r.method(),headers,body:r.postData()||undefined});
  if(url.pathname==='/admin/maya-direction'||url.pathname==='/admin/criativos'){
   const fn=url.pathname.endsWith('/criativos')?studio:r.method()==='GET'?onRequestGet:onRequestPost;
   const reply=await fn({request,env});
   return route.fulfill({status:reply.status,headers:Object.fromEntries(reply.headers),body:await reply.text()});
  }
  if(/^\/assets\/[a-z0-9.-]+$/i.test(url.pathname)&&existsSync('.'+url.pathname)){
   const type=url.pathname.endsWith('.js')?'text/javascript':url.pathname.endsWith('.css')?'text/css':'image/svg+xml';
   return route.fulfill({contentType:type,body:readFileSync('.'+url.pathname)});
  }
  return route.fulfill({json:{products:[],requests:[],creatives:[],bookmarks:[],learnings:[],stats:{},data:[]}});
 });
 await page.goto(base+'/admin/criativos#direcao-maya');
 const panel=page.locator('#direcao-maya');
 await panel.getByText('A · O caminho do ruído').waitFor();
 assert.equal(await panel.locator('canvas').count(),0);
 const [a,b]=[panel.locator('.direction-card').nth(0),panel.locator('.direction-card').nth(1)];
 assert.equal(await a.getByRole('button',{name:'Escolher para render'}).isEnabled(),false);
 assert.equal(await panel.evaluate(el=>el.scrollWidth<=el.clientWidth+1),true);
 await a.locator('select').selectOption('clareza');
 await a.getByRole('button',{name:'Escolher para render'}).click();
 const canvas=panel.locator('canvas');
 await canvas.waitFor();
 const first=await canvas.evaluate(el=>el.toDataURL());
 await panel.getByRole('button',{name:'Avançar cena'}).click();
 assert.notEqual(await canvas.evaluate(el=>el.toDataURL()),first);
 await page.reload();
 await canvas.waitFor();
 assert.equal(await panel.locator('.chosen h3').textContent(),'A · O caminho do ruído');
 await a.locator('select').selectOption('ritmo');
 await a.getByRole('button',{name:'Pedir ajuste'}).click();
 await canvas.waitFor({state:'detached'});
 await b.locator('select').selectOption('gancho');
 await b.getByRole('button',{name:'Escolher para render'}).click();
 await canvas.waitFor();
 assert.notEqual(await canvas.evaluate(el=>el.toDataURL()),first);
 if(process.env.MAYA_VIDEO_CHECK){
  const downloadPromise=page.waitForEvent('download',{timeout:28000});
  await panel.getByRole('button',{name:'Baixar vídeo de teste'}).click();
  const download=await downloadPromise;
  await download.saveAs(process.env.MAYA_VIDEO_CHECK);
 }
 assert.deepEqual(errors,[]);
 console.log('Maya: duas direções, escolha persistente, pedido de ajuste e prévia móvel.');
}finally{await browser.close();}
