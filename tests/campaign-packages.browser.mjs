import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {createRequire} from 'node:module';
import {onRequestGet as approvals} from '../functions/admin/aprovacoes.js';
const {chromium}=createRequire(import.meta.url)('playwright');
const origin='https://feature-control-theme.meccartplace.pages.dev';
const now=Date.now(), version='test-v1', id='cp-test';
const fixture={id,version,title:'<Oferta> teste',status:'pending_review',productId:'produto',
 price:{amount:12990,currency:'BRL',source:'Cotação oficial',checkedAt:now},
 trust:{label:'Verificação informada pela fonte',state:'confirmed'},
 igCaption:'Legenda da campanha',whatsappCopy:'Leia as condições da oferta.',
 affiliateUrl:'https://meli.la/Example',listingUrl:'https://www.mercadolivre.com.br/anuncio',
 createdAt:now,expiresAt:now+86400000,mediaReady:true};
const disabled={...fixture,id:'cp-blocked',title:'Sem confirmação',blockedReason:'Cotação venceu.'};
const browser=await chromium.launch({headless:true,args:['--no-sandbox'],
 executablePath:process.env.TEST_CHROMIUM_PATH||(existsSync('/usr/lib/chromium/chromium')?'/usr/bin/chromium':undefined)});
try{
 const production=await approvals({request:new Request('https://meccartplace.pages.dev/admin/aprovacoes?aba=pacotes')});
 assert.equal(production.status,404);
 for(const width of [1320,390]){
  let status='pending_review', calls=[], assets=[];
  const page=await browser.newPage({viewport:{width,height:900}});
  await page.addInitScript(()=>{Object.defineProperty(navigator,'clipboard',{value:{async writeText(value){window.writeLog=value;}}});});
  await page.route('**/*',async route=>{
   const req=route.request(),url=new URL(req.url());
   if(url.origin!==origin)return route.abort();
   if(url.pathname==='/admin/aprovacoes'){
    const response=await approvals({request:new Request(url)});
    return route.fulfill({contentType:'text/html',body:await response.text()});
   }
   if(url.pathname==='/admin/campaign-packages')return route.fulfill({json:{enabled:true,items:[{...fixture,status},disabled]}});
   if(url.pathname.endsWith('/decision')){
    calls.push(req.postDataJSON());
    status=calls.at(-1).action==='approve'?'approved':'rejected';
    return route.fulfill({json:{ok:true}});
   }
   if(url.pathname.endsWith('/media')){
    assets.push(url.searchParams.get('kind'));
    await new Promise(resolve=>setTimeout(resolve,800));
    return route.fulfill({status:200,contentType:'video/mp4',body:Buffer.alloc(64)}).catch(()=>{});
   }
   if(url.pathname.startsWith('/assets/')&&existsSync('.'+url.pathname))return route.fulfill({
    contentType:url.pathname.endsWith('.js')?'text/javascript':url.pathname.endsWith('.css')?'text/css':'application/octet-stream',
    body:readFileSync('.'+url.pathname)});
   return route.abort();
  });
  await page.goto(origin+'/admin/aprovacoes?aba=pacotes#pacotes-campanha');
  const row=page.locator('.cp-package').first();
  await row.getByRole('heading',{name:'<Oferta> teste'}).waitFor();
  assert.equal(await row.locator('.cp-rail > section').count(),4);
  assert.equal(await row.locator('.cp-actions > button').count(),2);
  assert.equal(await page.locator('.cp-package').last().getByRole('button',{name:'Aprovar campanha'}).isEnabled(),false);
  assert.deepEqual(assets,[]);
  const rail=row.locator('.cp-rail');
  assert.equal(await rail.evaluate(el=>el.scrollWidth>el.clientWidth+2),width<=760);
  assert.equal(await page.locator('body').evaluate(el=>el.scrollWidth<=window.innerWidth+2),true);
  const mediaRequest=page.waitForRequest(r=>r.url().includes('/media?kind=reel'));
  await row.getByRole('region').getByRole('button',{name:'Carregar vídeo'}).first().click();
  const video=row.locator('video');
  assert.equal(await video.evaluate(el=>el.muted&&el.loop&&el.playsInline&&el.controls&&el.preload==='metadata'),true);
  await mediaRequest;
  assert.equal(await row.getByRole('button',{name:'Copiar texto e link'}).isEnabled(),false);
  await row.getByRole('button',{name:'Aprovar campanha'}).click();
  await page.getByText('Pacote aprovado. Nada foi publicado.').waitFor();
  await row.getByRole('button',{name:'Copiar texto e link'}).click();
  assert.match(await page.evaluate(()=>window.writeLog),/https:\/\/meli\.la\/Example/);
  assert.doesNotMatch(await page.evaluate(()=>window.writeLog),/mercadolivre\.com\.br/);
  assert.deepEqual(calls,[{action:'approve',version}]);
  assert.equal(await row.getByRole('button',{name:'Aprovar campanha'}).count(),0);
  status='pending_review';
  await page.getByRole('button',{name:'Atualizar fila'}).click();
  await row.getByRole('button',{name:'Rejeitar / Refazer'}).waitFor();
  page.once('dialog',dialog=>dialog.accept());
  await row.getByRole('button',{name:'Rejeitar / Refazer'}).click();
  await page.getByText('Pacote rejeitado.',{exact:false}).waitFor();
  assert.deepEqual(calls,[{action:'approve',version},{action:'reject',version}]);
  assert.equal(await row.getByRole('button',{name:'Carregar capa'}).count(),0);
  await page.close();
 }
 console.log('Campaign Packages: four previews, mobile, lazy media, versioned decisions and affiliate copy.');
}finally{await browser.close();}
