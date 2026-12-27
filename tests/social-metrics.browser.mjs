import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {onRequestGet as connections} from '../functions/admin/conexoes.js';
const origin='https://feature-control-theme.meccartplace.pages.dev';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE?pathToFileURL(process.env.PLAYWRIGHT_MODULE).href:'playwright');
const browser=await chromium.launch({headless:true,...(process.env.EDGE_EXECUTABLE?{executablePath:process.env.EDGE_EXECUTABLE}:{})});
try{
 for(const width of [390,1280]){
  const page=await browser.newPage({viewport:{width,height:900}});let rows=[{network:'facebook',start:'2026-12-20',end:'2026-12-26',captured:'2026-12-27',metrics:{views:19,clicks:0},source:'Meta Business Suite'}];let posts=[];
  await page.route('**/*',async r=>{const u=new URL(r.request().url()),p=u.pathname;if(u.origin!==origin)return r.abort();
   if(p==='/admin/conexoes'){const res=await connections({request:new Request(u)});return r.fulfill({contentType:'text/html',body:await res.text()});}
   if(p==='/admin/social-metrics-data'&&r.request().method()==='POST'){const posted=r.request().postDataJSON();posts.push(posted);rows=[{...posted.rows[0],source:'YouTube Studio'},...rows];return r.fulfill({json:{inserted:1,received:1}});}
   if(p==='/admin/social-metrics-data')return r.fulfill({json:{snapshots:rows,connections:[{id:'instagram',hasToken:true,status:'connected'}]}});
   if(/^\/assets\/[a-z0-9/._-]+$/i.test(p)&&existsSync('.'+p)&&!p.endsWith('social-inbox.js')&&!p.endsWith('social-team.js')&&!p.endsWith('social-connections.js')&&!p.endsWith('publishing-permissions.js'))return r.fulfill({contentType:p.endsWith('.css')?'text/css':p.endsWith('.js')?'text/javascript':'application/octet-stream',body:readFileSync('.'+p)});
   return r.fulfill({status:200,contentType:'text/javascript',body:''});
  });
  await page.goto(origin+'/admin/conexoes#metricas-redes');
  const fb=page.locator('[data-network="facebook"]');await fb.getByText('19',{exact:true}).waitFor();assert.ok(await fb.getByText('0',{exact:true}).isVisible());assert.ok(await fb.getByText('—',{exact:true}).first().isVisible());
  const ig=page.locator('[data-network="instagram"]');assert.ok(await ig.getByText('Token cadastrado',{exact:true}).isVisible());assert.equal(posts.length,0);
  await page.locator('#metrics-network-filter').selectOption('youtube');const yt=page.locator('[data-network="youtube"]');await yt.getByRole('button',{name:'Registrar dados'}).click();
  const end=await page.locator('#metrics-end').inputValue();await page.locator('#metric-input-views').fill('101');await page.locator('#metrics-form input[type=checkbox]').check();await page.getByRole('button',{name:'Salvar relatório'}).click();await yt.getByText('101',{exact:true}).waitFor();assert.equal(posts.length,1);assert.deepEqual(posts[0].rows[0].metrics,{views:101});assert.equal(posts[0].rows[0].end,end);assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  await page.close();console.log('Métricas sociais OK',width);
 }
}finally{await browser.close()}
