import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createServer} from 'node:http';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {extname,resolve} from 'node:path';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE?pathToFileURL(process.env.PLAYWRIGHT_MODULE).href:'playwright');
const root=fileURLToPath(new URL('../',import.meta.url));
const products={
 'redmi-buds-6-play':{id:'redmi-buds-6-play',links:['https://meli.la/2sUpm2o','https://meli.la/2idUdme']},
 'apple-usbc-20w':{id:'apple-usb-c-20w',links:['https://meli.la/2YYDww2']},
 'samsung-windfree':{id:'p-80593129784501047200',links:['https://meli.la/1U7jKsB']}
};
// No remote mode. All traffic, including beacons, stays on this local fixture.
const server=createServer(async(req,res)=>{
 const pathname=new URL(req.url,'http://127.0.0.1').pathname;
 const file=Object.hasOwn(products,pathname.split('/').at(-1))?pathname+'.html':pathname;
 if(!/^\/(?:produto\/[a-z0-9-]+\.html|assets\/(?:product-pages\/[a-z0-9-]+\.(?:jpg|css)|logo\.svg|favicon\.svg|traffic(?:-source)?\.js))$/.test(file)){res.writeHead(404).end();return;}
 try{const body=await readFile(resolve(root,'.'+file));res.writeHead(200,{'Content-Type':({'.html':'text/html; charset=utf-8','.css':'text/css','.jpg':'image/jpeg','.svg':'image/svg+xml','.js':'text/javascript; charset=utf-8'})[extname(file)]}).end(body);}
 catch{res.writeHead(404).end();}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const origin='http://127.0.0.1:'+server.address().port;
const browser=await chromium.launch({headless:true,...(process.env.EDGE_EXECUTABLE?{executablePath:process.env.EDGE_EXECUTABLE}:{})});
const campaign='c-0123456789abcdef01234567';
const query='?src=ig_reels&mc_campaign='+campaign+'&utm_source=instagram&utm_medium=reels';
const contrast=(a,b)=>{
 const lum=s=>{const v=s.match(/[\d.]+/g).slice(0,3).map(Number).map(x=>x/255).map(x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4);return .2126*v[0]+.7152*v[1]+.0722*v[2];};
 const l=[lum(a),lum(b)].sort((x,y)=>y-x);return (l[0]+.05)/(l[1]+.05);
};
try{
 for(const [slug,product] of Object.entries(products)){
  const page=await browser.newPage({viewport:{width:360,height:640},reducedMotion:'reduce'});
  const recorded=[],outside=[],errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',route=>{
   const r=route.request(),u=new URL(r.url());
   if(u.origin!==origin){outside.push(u.origin);return route.abort();}
   if(u.pathname==='/api/traffic'){recorded.push(r.postData());return route.fulfill({status:204});}
   return route.continue();
  });
  const url=origin+'/produto/'+slug+query;
  assert.equal((await page.goto(url,{waitUntil:'load'})).status(),200);
  await page.waitForFunction(()=>document.querySelector('.related a').getAttribute('href').includes('src=ig_reels'));
  await page.waitForTimeout(100);
  for(const viewport of [{width:320,height:640},{width:360,height:640},{width:390,height:844},{width:760,height:900},{width:1280,height:900}]){
   await page.setViewportSize(viewport);await page.evaluate(()=>scrollTo(0,0));
   const hero=page.getByRole('link',{name:'Ver opções e preço',exact:true});
   const box=await hero.boundingBox();assert.ok(box&&box.y>=0&&box.y+box.height<=viewport.height,slug+' CTA outside fold '+viewport.width+' '+JSON.stringify(box));
   assert.equal(await hero.getAttribute('href'),'#oferta');
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),slug+' overflow '+viewport.width);
   const small=await page.locator('a[href],summary').evaluateAll(nodes=>nodes.filter(n=>{const b=n.getBoundingClientRect();return b.width<44||b.height<44;}).map(n=>[n.textContent.trim(),n.getBoundingClientRect().width,n.getBoundingClientRect().height]));
   assert.deepEqual(small,[],slug+' undersized tap target '+viewport.width);
   const colors=await hero.evaluate(el=>({fg:getComputedStyle(el).color,bg:getComputedStyle(el).backgroundColor}));assert.ok(contrast(colors.fg,colors.bg)>=4.5);
   console.log('PASS',slug,viewport.width,'hero above fold, all targets >=44px, no overflow, CTA contrast');
  }
  await page.getByRole('link',{name:'Ver opções e preço',exact:true}).click();
  await page.waitForFunction(()=>location.hash==='#oferta');
  assert.equal(page.url(),url+'#oferta');
  const offerBox=await page.locator('#oferta').boundingBox();assert.ok(offerBox.y>=0&&offerBox.y<900);
  assert.deepEqual(await page.locator('a.cta').evaluateAll(links=>links.map(a=>a.getAttribute('href'))),product.links);
  assert.match(await page.locator('#oferta .offer-note').innerText(),/Publicidade:.*pode receber comissão/);
  assert.match(await page.locator('#oferta').innerText(),/preço/i);
  assert.ok(recorded.every(v=>v==='view|'+campaign+'|src_ig_reels'),'anchor generated a non-view event');
  for(const link of await page.locator('.related a,header .brand').all()){
   const target=new URL(await link.getAttribute('href'),origin);assert.equal(target.searchParams.get('src'),'ig_reels');assert.equal(target.searchParams.get('mc_campaign'),campaign);assert.equal(target.searchParams.get('utm_source'),'instagram');assert.equal(target.searchParams.get('utm_medium'),'reels');
  }
  // The real tracker runs; stop native navigation at Window after its Document listener.
  await page.evaluate(()=>window.addEventListener('click',e=>e.preventDefault()));
  for(const link of await page.locator('a.cta').all())await link.evaluate(el=>el.dispatchEvent(new MouseEvent('click',{bubbles:true,cancelable:true,button:0})));
  await page.waitForFunction(()=>true); await page.waitForTimeout(200);
  assert.equal(recorded.filter(v=>v===product.id+'|'+campaign+'|src_ig_reels').length,product.links.length);
  assert.deepEqual(outside,[]);assert.deepEqual(errors,[]);
  console.log('PASS',slug,'hash preserves query; affiliate URLs unchanged; source/campaign retained; local-only click beacons');
  await page.close();
 }
}finally{await browser.close();await new Promise(r=>server.close(r));}
