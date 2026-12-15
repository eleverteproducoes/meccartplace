import { pilotCaption,pilotProductId,pilotReel,pilotSource } from '../assets/maya-pilot-kit.js';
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
  if(url.pathname==='/admin/maya-motion')return route.fulfill({json:{state:'disabled'}});
  if(url.pathname==='/admin/maya-organic'){
   const product={id:pilotProductId,name:'Redmi Buds 6 Play'};
   if(r.method()==='POST'){
    assert.deepEqual(JSON.parse(r.postData()),{action:'queue-kit',productId:pilotProductId,version:pilotReel.version});
    return route.fulfill({json:{id:'og-'+'a'.repeat(32),created:true,kit:pilotReel.version}});
   }
   return route.fulfill({json:{products:[product],product,pack:{version:pilotReel.version,caption:pilotCaption},
    brief:{variant:product.name,facts:'A Xiaomi descreve redução de ruído nas chamadas.',
     fits:'Uso cotidiano',caution:'Confira a variante.',sources:[pilotSource],verifiedOn:'2026-12-15'},
    drafts:[],learning:{angles:{},notes:[]}}});
  }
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
 await page.goto(base+'/admin/criativos?produto='+pilotProductId+'#ficha-criativa');
 const pack=page.locator('#maya-organic-body section').filter({has:page.getByRole('heading',{name:'Reel piloto · chamadas ou música?'} )});
 const sample=pack.locator('canvas').first();await sample.waitFor();
 const before=await sample.evaluate(e=>e.toDataURL());
 await pack.getByRole('button',{name:'Avançar cena'}).click();
 assert.notEqual(await sample.evaluate(e=>e.toDataURL()),before);
 assert.equal(await pack.evaluate(el=>el.scrollWidth<=el.clientWidth+1),true);
 const waitCover=page.waitForEvent('download');
 await pack.getByRole('button',{name:'Baixar capa PNG'}).click();
 assert.equal((await waitCover).suggestedFilename(),'maya-redmi-reel-v1-capa.png');
 if(process.env.MAYA_KIT_VIDEO_CHECK){
  const waitVideo=page.waitForEvent('download',{timeout:28000});
  await pack.getByRole('button',{name:'Baixar vídeo',exact:true}).click();
  await (await waitVideo).saveAs(process.env.MAYA_KIT_VIDEO_CHECK);
 }
 await pack.getByRole('button',{name:'Preparar pacote para revisão'}).click();
 const proposal=page.getByRole('link',{name:'Abrir pacote',exact:true});
 await proposal.waitFor();
 assert.match(await proposal.getAttribute('href'),/og-a{32}/);
 const composer=pack.locator('.maya-motion');
 await composer.locator('summary').click();
 await composer.getByText('API não ativada. A importação local funciona sem créditos.').waitFor();
 assert.equal(await composer.getByRole('button',{name:'Gerar um fundo com a IA'}).isEnabled(),false);
 if(process.env.MAYA_BACKGROUND_FILE){
  await composer.locator('input[type=file]').setInputFiles(process.env.MAYA_BACKGROUND_FILE);
  await composer.getByText('Composição pronta para conferir.').waitFor();
  assert.notEqual(await composer.locator('canvas').evaluate(e=>e.toDataURL()),before);
  const exported=page.waitForEvent('download');
  await composer.getByRole('button',{name:'Baixar capa PNG'}).click();
  assert.match((await exported).suggestedFilename(),/\.png$/);
 }
 assert.deepEqual(errors,[]);
 console.log('Maya: duas direções, escolha persistente, pedido de ajuste e prévia móvel.');
}finally{await browser.close();}
