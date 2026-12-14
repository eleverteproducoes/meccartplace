import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {onRequestGet} from '../functions/admin/aplicativo.js';
import {onRequest as home} from '../functions/admin/_middleware.js';
const origin='https://feature-control-theme.meccartplace.pages.dev';
const manifest=JSON.parse(readFileSync('assets/admin-app.webmanifest','utf8'));
test('Manifesto inicia na rota privada, inclui ícones de instalação e mantém atalhos no admin',async()=>{
 assert.equal(manifest.scope,'/admin');
 assert.equal(manifest.display,'standalone');
 assert.equal(manifest.id,'/admin/aplicativo');
 for(const path of [manifest.start_url,...manifest.shortcuts.map(s=>s.url)])
  assert.match(path,/^\/admin(?:$|\/)/);
 for(const icon of manifest.icons){
  const [w,h]=icon.sizes.split('x').map(Number),data=readFileSync('.'+icon.src);
  assert.equal(data.readUInt32BE(16),w);assert.equal(data.readUInt32BE(20),h);
 }
 const req=new Request(origin+manifest.start_url);
 const page=await onRequestGet({request:req}).text();
 assert.match(page,/rel="manifest" href="\/assets\/admin-app.webmanifest"/);
 assert.match(page,/href="\/admin\/previews-redes\?visao=no-ar"/);
 const auth=await home({request:req,env:{ADMIN_PASSWORD:'test-admin-password-minimum-32-characters'},next:()=>{throw Error('Auth may not pass');}});
 assert.equal(auth.status,401);
 assert.match(await auth.text(),/name="next" value="\/admin\/aplicativo\?origem=app"/);
 assert.equal(onRequestGet({request:new Request('https://meccartplace.pages.dev'+manifest.start_url)}).status,404);
 assert.match(readFileSync('_headers','utf8'),/\/assets\/admin-app-sw\.js\s+Service-Worker-Allowed: \/admin/);
});
test('Worker não armazena páginas, não intercepta mudanças nem altera a autenticação',async()=>{
 const methods=new Map();let networkResponse=new Response('Login',{status:401});let failure=false,calls=0;
 const source=readFileSync('assets/admin-app-sw.js','utf8');
 const start=(hostname=origin)=>runInNewContext(source,{
  self:{location:{origin:hostname},addEventListener:(type,fn)=>methods.set(type,fn)},
  fetch:async(_,opt)=>{assert.equal(opt.cache,'no-store');calls++;if(failure)throw Error('offline');return networkResponse;},
  URL,Response,
 });
 start('https://meccartplace.pages.dev');assert.equal(methods.size,0);
 start();
 const dispatch=(path,method='GET',mode='navigate')=>{
  let value;
  methods.get('fetch')({request:{method,mode,url:new URL(path,origin).href},
   respondWith:r=>{value=r;}});
  return value;
 };
 for(const path of ['/admin/login','/admin/logout','/admin/oauth/callback','/admin-private','/','https://example.com/admin'])
  assert.equal(dispatch(path),undefined);
 assert.equal(dispatch('/admin/review-data','POST'),undefined);
 assert.equal(dispatch('/admin/review-data','GET','cors'),undefined);
 assert.equal(calls,0);
 assert.equal((await dispatch('/admin/aplicativo')).status,401);
 networkResponse=new Response('Seção privada',{status:200});
 assert.equal(await (await dispatch('/admin/aplicativo')).text(),'Seção privada');
 failure=true;
 const offline=await dispatch('/admin/aplicativo');
 assert.equal(offline.status,503);
 assert.equal(offline.headers.get('Cache-Control'),'no-store');
 assert.match(await offline.text(),/Sem conexão com o painel/);
});
