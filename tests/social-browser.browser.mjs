import { onRequestGet as connections } from '../functions/admin/conexoes.js';
import { createRequire } from 'node:module';
import {readFileSync,existsSync} from 'node:fs';
import assert from 'node:assert/strict';
import {onRequestGet} from '../functions/admin/previews-redes.js';
import {onRequest as middleware} from '../functions/admin/_middleware.js';
import {timingSafeEqual} from "node:crypto";
crypto.subtle.timingSafeEqual ??= (a,b)=>timingSafeEqual(new Uint8Array(a),new Uint8Array(b));
const require=createRequire(import.meta.url);
const {chromium}=require('playwright');
const b=await chromium.launch({headless:true,args:['--no-sandbox'],executablePath:process.env.TEST_CHROMIUM_PATH});
const origin='https://feature-control-theme.meccartplace.pages.dev',password='not-a-real-admin-password-for-simulation-only';
const auth='Basic '+Buffer.from('admin:'+password).toString('base64');
try{
 for(const width of [320,390,1280]){
  const page=await b.newPage({viewport:{width,height:870}});
  const errors=[],writes=[];page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',async r=>{
   const url=new URL(r.request().url()), p=url.pathname;
   if(url.origin!==origin)return r.abort();
   if(r.request().method()!=='GET')writes.push(r.request().method());
   if(p==='/admin/previews-redes'||p==='/admin/conexoes'){
    const request=new Request(url,{headers:{Authorization:auth}});
    const resp=await middleware({request,env:{ADMIN_PASSWORD:password},next:()=>(p==='/admin/conexoes'?connections:onRequestGet)({request})});
    return r.fulfill({status:resp.status,headers:Object.fromEntries(resp.headers),body:await resp.text()});
   }
   if(p==='/admin/social-review-preview'){
    assert.equal(url.searchParams.get('revisao'),'og-piloto');
    assert.equal(url.searchParams.get('versao'),'f'.repeat(64));
    return r.fulfill({json:{state:'current',title:'Versão real da fixture',version:'f'.repeat(64),affiliate:'https://meli.la/link-teste',formats:{
     instagram:{feed:{kind:'editorial',name:'Peça da Maya',caption:'Legenda vinculada à peça'},story:{kind:'story',caption:'Legenda do Story',name:'Teste',disclosure:'Publicidade',photo:''}}
    }}});
   }
   if(p==='/admin/redes-ao-vivo'){
    const key=url.searchParams.get('rede');
    if(key==='instagram')return r.fulfill({json:{status:'ok',name:'@meccartplace',profile:'https://www.instagram.com/meccartplace/',posts:[{type:'REELS',url:'https://instagram.com/reel/test/',caption:'Post real de teste',date:'2026-12-14T12:00:00Z'}]}});
    if(key==='facebook')return r.fulfill({json:{status:'ok',name:'MECCARTPLACE',profile:'https://facebook.com/profile.php?id=8899',posts:[{url:'https://facebook.com/meccartplace/posts/ABC',caption:'Post Facebook de teste'}]}});
    return r.fulfill({json:{status:'ok',profile:'https://youtube.com/@meccartplace',player:'https://www.youtube-nocookie.com/embed/videoseries?list=UU'+'x'.repeat(22)}});
   }
   if(p==='/admin/social-data'){
    const action=url.searchParams.get('action');
    if(action==='accounts')return r.fulfill({json:{accounts:[{id:'12345',name:'@outra'},{id:'67890',name:'@meccartplace'}]}});
    if(action==='media'){
     assert.equal(url.searchParams.get('account'),'67890');
     return r.fulfill({json:{items:[{type:'REELS',url:'https://instagram.com/reel/test/',caption:'Post real de teste',date:'2026-12-14T12:00:00Z'}]}});
    }
    return r.fulfill({json:{connections:[{id:'instagram',has_token:true},{id:'youtube',url:'https://www.youtube.com/@meccartplace',handle:'@meccartplace'}]}});
   }
   if(/^\/assets\/[a-z0-9._-]+$/i.test(p)&&existsSync('.'+p))return r.fulfill({contentType:p.endsWith('.js')?'application/javascript':p.endsWith('.css')?'text/css':p.endsWith('.jpg')?'image/jpeg':'image/svg+xml',body:readFileSync('.'+p)});
   return r.abort();
  });
  const response=await page.goto(origin+'/admin/previews-redes');
  assert.equal(response.status(),200);
  assert.match(response.headers()['content-security-policy'],/media-src 'self' blob:/);
  await page.getByRole('button',{name:'No ar',exact:true}).click();
  await page.getByText('Post real de teste').waitFor();
  await page.getByRole('link',{name:'Facebook',exact:true}).click();
  await page.getByText('Post Facebook de teste').waitFor();
  await page.getByRole('link',{name:'YouTube',exact:true}).click();
  await page.getByTitle('Perfil público · YouTube').waitFor();
  await page.getByRole('link',{name:'Instagram',exact:true}).click();
  await page.getByRole('button',{name:'Prévia da peça'}).click();
  await page.getByRole('button',{name:'Ver exemplo da marca'}).click();
  await page.locator('#sb-media img').waitFor();
  await page.locator('#sb-caption').fill('Teste local da Maya');
  await page.getByRole('link',{name:'YouTube',exact:true}).click();
  await page.locator('#sb-format').selectOption('video');
  assert.equal(await page.locator('#sb-card').getAttribute('data-shape'),'horizontal');
  assert.equal(await page.locator('#sb-external').getAttribute('href'),'https://youtube.com/@meccartplace');
  assert.equal(await page.locator('#sb-preview-caption').textContent(),'Teste local da Maya');
  await page.getByRole('link',{name:'WhatsApp',exact:true}).click();
  assert.equal(await page.locator('#sb-external').isVisible(),false);
  await page.getByRole('button',{name:'Voltar de rede'}).click();
  await page.waitForURL(/rede=youtube/);
  await page.getByRole('button',{name:'Avançar de rede'}).click();
  await page.waitForURL(/rede=whatsapp/);
  await page.locator('#sb-file').setInputFiles({name:'criativo.jpg',mimeType:'image/jpeg',buffer:readFileSync('assets/instagram-card-v1.jpg')});
  await page.waitForFunction(()=>document.querySelector('#sb-media img')?.naturalWidth>0);
  assert.match(await page.locator('#sb-media img').getAttribute('src'),/^blob:/);
  await page.getByRole('button',{name:'Limpar simulação'}).click();
  assert.equal(await page.locator('#sb-media img').count(),0);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  await page.goto(origin+'/admin/previews-redes?revisao=og-piloto&versao='+'f'.repeat(64));
  await page.getByText('Legenda vinculada à peça').waitFor();
  assert.equal(await page.locator('#sb-file').isVisible(),false);
  assert.equal(await page.locator('#sb-affiliate-text').textContent(),'https://meli.la/link-teste');
  await page.locator('#sb-format').selectOption('story');
  await page.locator('#sb-media img').waitFor();
  await page.getByRole('link',{name:'TikTok',exact:true}).click();
  await page.locator('#sb-review-status').getByText('Versão ainda não preparada para este formato.').waitFor();
  assert.equal(await page.locator('#sb-affiliate').isVisible(),false);
  assert.match(await page.getByRole('link',{name:'Voltar ao material'}).getAttribute('href'),/og-piloto/);
  assert.deepEqual(errors,[]);assert.deepEqual(writes,[]);
  await page.close();
 }
 console.log('Prévia social verificada em 320, 390 e 1280px');
}finally{await b.close();}
