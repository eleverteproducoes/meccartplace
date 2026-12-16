import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {onRequestGet as render} from '../functions/admin/ofertas.js';
const { chromium } = createRequire(import.meta.url)('playwright');
const browser=await chromium.launch({headless:true,args:['--no-sandbox'],executablePath:process.env.TEST_CHROMIUM_PATH});
const base='https://feature-control-theme.meccartplace.pages.dev';
try{
 const page=await browser.newPage();
 let enabled=true,failNext=false,posts=0;
 await page.route('**/*',async route=>{
  const u=new URL(route.request().url());
  if(u.origin!==base)return route.abort();
  if(u.pathname==='/admin/ofertas')return route.fulfill({contentType:'text/html',body:await render({request:new Request(u)}).text()});
  if(u.pathname==='/assets/automatic-prices-control.js')return route.fulfill({contentType:'text/javascript',body:readFileSync('.'+u.pathname)});
  if(/^\/assets\/[\w.-]+\.css$/.test(u.pathname))return route.fulfill({contentType:'text/css',body:readFileSync('.'+u.pathname)});
  if(u.pathname==='/admin/automatic-prices'){
   if(route.request().method()==='POST'){
    const data=route.request().postDataJSON();
    assert.equal(typeof data.enabled,'boolean');
    posts++;
    if(failNext){failNext=false;return route.fulfill({status:503,json:{error:'Unavailable'}});}
    enabled=data.enabled;
   }
   return route.fulfill({json:{enabled}});
  }
  return route.fulfill({body:''});
 });
 for(const width of [320,390,760,1280]){
  await page.setViewportSize({width,height:850});
  await page.goto(base+'/admin/ofertas');
  const widget=page.locator('#automatic-price-control');
  await widget.getByText('Verificação automática ligada',{exact:true}).waitFor();
  await widget.getByRole('button',{name:'Pausar verificação automática'}).click();
  await widget.getByText('Verificação automática pausada',{exact:true}).waitFor();
  assert.equal(await page.locator('#check-offers').isEnabled(),true);
  await page.reload();
  await widget.getByText('Verificação automática pausada',{exact:true}).waitFor();
  await widget.getByRole('button',{name:'Ligar verificação automática'}).click();
  await widget.getByText('Verificação automática ligada',{exact:true}).waitFor();
  const fits=await widget.evaluate(node=>node.getBoundingClientRect().right<=innerWidth+1&&[...node.querySelectorAll('button,p')].every(e=>e.getBoundingClientRect().right<=innerWidth+1));
  assert.ok(fits,'controle cabe em '+width+'px');
 }
 failNext=true;
 await page.getByRole('button',{name:'Pausar verificação automática'}).click();
 await page.getByText('Não foi possível confirmar o estado.',{exact:false}).waitFor();
 assert.equal(enabled,true);
 await page.getByRole('button',{name:'Consultar estado'}).click();
 await page.getByText('Verificação automática ligada',{exact:true}).waitFor();
 assert.equal(posts,9);
 console.log('Controle de preços: 320/390/760/1280, pausa, recarga, reativação, falha e recuperação.');
}finally{await browser.close();}
