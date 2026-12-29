import assert from 'node:assert/strict';
import {readFile,stat} from 'node:fs/promises';
import {resolve,sep} from 'node:path';
import {pathToFileURL} from 'node:url';
import {onRequestGet} from '../functions/admin/equipe.js';
import {PILOT_ORIGIN} from '../assets/multiagent-pilot-model.js';
const root=resolve(import.meta.dirname,'..'), origin=PILOT_ORIGIN;
const {chromium}=await import(pathToFileURL(process.env.PW_CORE).href);
const html=await onRequestGet({request:new Request(origin+'/admin/equipe')}).text();
const browser=await chromium.launch({executablePath:process.env.EDGE_EXE,headless:true,args:['--disable-gpu','--no-sandbox']});
try{
 const page=await browser.newPage({viewport:{width:1280,height:900}});
 const reqs=[],errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/*',async route=>{
  const u=new URL(route.request().url());reqs.push([u.origin,u.pathname,route.request().method()]);
  if(u.origin!==origin)return route.abort();
  if(u.pathname==='/admin/equipe')return route.fulfill({contentType:'text/html; charset=utf-8',body:html});
  if(!u.pathname.startsWith('/assets/'))return route.fulfill({status:404,contentType:'application/json',body:'{}'});
  const file=resolve(root,u.pathname.slice(1));
  if(!file.startsWith(root+sep)||!(await stat(file).catch(()=>null))?.isFile())return route.fulfill({status:404,body:''});
  return route.fulfill({contentType:file.endsWith('.js')?'application/javascript':file.endsWith('.css')?'text/css':undefined,body:await readFile(file)});
 });
 await page.goto(origin+'/admin/equipe#multiagent-pilot');const panel=page.locator('#multiagent-pilot');await panel.locator('.multiagent-card').last().waitFor();
 const cards=panel.locator('.multiagent-card');assert.equal(await cards.count(),4);assert.equal(await cards.nth(3).getByRole('button').isDisabled(),true);
 await page.waitForTimeout(500);const baseline=reqs.length;
 for(let i=0;i<4;i++){
  await cards.nth(i).getByRole('button').click();
  if(i===3)assert.match(await panel.locator('[data-pilot-prompt]').inputValue(),/ENTREGAS ANTERIORES/);
  await panel.locator('[data-pilot-result]').fill('Resultado fictício '+i+'; sem preço e sem publicação.');
  await panel.locator('[data-pilot-rating]').selectOption('4');
  await panel.locator('[data-pilot-save]').click();
 }
 assert.match(await panel.locator('[data-pilot-progress]').innerText(),/4 de 4/);
 await panel.locator('[data-pilot-useful]').click();assert.match(await panel.locator('[data-pilot-progress]').innerText(),/Revisão registrada/);
 assert.equal(await panel.locator('[data-pilot-useful]').isDisabled(),true);
 for(const width of [1280,360]){
  await page.setViewportSize({width,height:900});await panel.scrollIntoViewIfNeeded();
  assert.ok(await panel.evaluate(e=>e.scrollWidth<=e.clientWidth+2),'overflow '+width);
  if(process.env.PILOT_SCREEN_DIR){await panel.screenshot({path:resolve(process.env.PILOT_SCREEN_DIR,'multiagent-'+width+'.png')});}
  console.log('OK largura '+width+'px, quatro tarefas e revisão humana');
 }
 assert.ok(reqs.slice(baseline).every(([o,p,m])=>m==='GET'&&o===origin&&p.startsWith('/assets/')),'Sem requisições novas ao backend após rodar o piloto');
 assert.deepEqual(errors,[]);console.log('OK nenhuma escrita, nenhuma chamada a provedor, sem erro JS');
}finally{await browser.close();}
