import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {createRequire} from 'node:module';
import {onRequestGet as approvals} from '../functions/admin/aprovacoes.js';
import {onRequestGet as publication} from '../functions/admin/publicacao.js';
const {chromium}=createRequire(import.meta.url)('playwright');
const origin='https://feature-control-theme.meccartplace.pages.dev';
const now=Date.now(), version=1, id='cp-test';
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
 const photo='pkg-'+'a'.repeat(32), other='pkg-'+'b'.repeat(32);
 const staticOffer={...fixture,id:photo,format:'offer_images',title:'Oferta com fotos',releaseReady:true,sellerKey:'987654'};
 const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jWioAAAAASUVORK5CYII=','base64');
 for(const width of [1320,390]){
  const page=await browser.newPage({viewport:{width,height:900},acceptDownloads:true});
  const posts=[], assetRequests=[];
  let state='pending_review', ready=true;
  await page.route('**/*',async route=>{
   const req=route.request(),url=new URL(req.url());
   if(url.origin!==origin)return route.abort();
   if(['/admin/aprovacoes','/admin/publicacao'].includes(url.pathname)){
    const render=url.pathname.endsWith('publicacao')?publication:approvals;
    const response=await render({request:new Request(url)});
    return route.fulfill({status:response.status,contentType:'text/html',body:await response.text()});
   }
   if(url.pathname==='/admin/campaign-packages')return route.fulfill({json:{enabled:true,items:[{...staticOffer,status:state,releaseReady:ready},{...fixture,id:other}]}});
   if(req.method()==='POST'){
    posts.push([url.pathname,req.postDataJSON()]);
    if(url.pathname.endsWith('/decision')){state='approved';return route.fulfill({json:{ok:true}});}
    return route.fulfill({status:400,json:{error:'Unexpected POST'}});
   }
   if(url.pathname.endsWith('/media')){
    assetRequests.push([url.pathname,url.searchParams.get('kind'),url.searchParams.get('download')]);
    const headers=url.searchParams.has('download')?{'Content-Disposition':'attachment; filename="story.png"'}:{};
    return route.fulfill({contentType:'image/png',headers,body:png});
   }
   if(url.pathname.startsWith('/assets/')&&existsSync('.'+url.pathname))return route.fulfill({
    contentType:url.pathname.endsWith('.js')?'text/javascript':url.pathname.endsWith('.css')?'text/css':'application/octet-stream',
    body:readFileSync('.'+url.pathname)});
   return route.abort();
  });
  const path='/admin/campaign-packages/'+photo;
  await page.goto(origin+'/admin/aprovacoes?aba=pacotes&pacote='+photo+'#pacotes-campanha');
  const card=page.locator('[data-package-id="'+photo+'"]');
  await card.getByText('Cotação oficial',{exact:true}).waitFor();
  assert.equal(await card.locator('.cp-meta').evaluate(el=>Boolean(el.compareDocumentPosition(el.parentElement.querySelector('.cp-actions'))&Node.DOCUMENT_POSITION_FOLLOWING)),true);
  await card.getByText('987654',{exact:true}).waitFor();
  assert.equal(await page.locator('[data-package-id]').count(),1);
  assert.equal(await card.locator('.cp-rail > section').count(),2);
  assert.equal(await card.getByRole('heading',{name:'Reel',exact:true}).count(),0);
  await card.getByRole('button',{name:'Carregar capa'}).click();
  await card.getByRole('button',{name:'Carregar imagem'}).click();
  await page.waitForFunction(()=>Array.from(document.querySelectorAll('.cp-media img')).filter(img=>img.complete&&img.naturalWidth>0).length===2);
  assert.equal(await card.locator('video').count(),0);
  await card.getByText('Legenda da campanha',{exact:true}).waitFor();
  await card.getByRole('button',{name:'Aprovar campanha'}).click();
  await page.getByText('Pacote aprovado. Nada foi publicado.').waitFor();
  await card.getByRole('link',{name:'Abrir na Sala de Publicação'}).click();
  await page.waitForURL('**/admin/publicacao?pacote='+photo+'#pacotes-publicacao');
  const release=page.locator('#pacotes-publicacao [data-package-id="'+photo+'"]');
  await release.getByText('987654',{exact:true}).waitFor();
  assert.equal(await release.locator('.cp-media img').count(),2);
  assert.equal(await release.getByRole('link',{name:/Baixar Reel/}).count(),0);
  assert.equal(await release.getByLabel('Legenda de Instagram aprovada').inputValue(),'Legenda da campanha');
  assert.equal(await release.getByLabel('Texto aprovado para WhatsApp').inputValue(),'Leia as condições da oferta.');
  const manual=release.getByRole('link',{name:'Baixar Story / WhatsApp'});
  assert.equal(await manual.getAttribute('href'),path+'/media?kind=story&download=1');
  const download=page.waitForEvent('download');
  await manual.click();
  assert.equal((await download).suggestedFilename(),'story.png');
  assert.deepEqual(posts,[[path+'/decision',{action:'approve',version}]]);
  assert.equal(assetRequests.some(([name,kind])=>name.includes(other)||kind==='reel'),false);
  ready=false;
  await page.getByRole('button',{name:'Atualizar pacotes'}).click();
  await release.getByText('Conferência de preço ou link pendente.').waitFor();
  assert.equal(await release.getByRole('link',{name:/Baixar/}).count(),0);
  assert.equal(await release.getByRole('link',{name:'Ver decisão deste pacote'}).getAttribute('href'),'/admin/aprovacoes?aba=pacotes&pacote='+photo+'#pacotes-campanha');
  await page.close();
 }
 console.log('Campaign Packages: legacy previews and static Feed + Story / WhatsApp, guarded downloads and exact versioned decision.');
}finally{await browser.close();}
