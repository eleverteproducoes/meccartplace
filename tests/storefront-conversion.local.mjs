/* Local-only storefront fixture; no real D1, external browsing, or analytics. */
import {createRequire} from 'node:module';
import {readFileSync,existsSync,readdirSync} from 'node:fs';
import {resolve,extname} from 'node:path';
const require=createRequire(import.meta.url);
const root=resolve(import.meta.dirname,'..');
const {Miniflare}=require(process.env.MINIFLARE_MODULE||'miniflare');
const script=String.raw`
import {onRequestGet as home} from './functions/index.js';
import {onRequestGet as guide} from './functions/guia.js';
import {publishedProducts} from './assets/published-catalog.js';
const baseSite={fields:{banner:'https://images.unsplash.com/photo-1541643600914-78b084683601?auto=format&fit=crop&w=1100&q=85',featuredImage:'/assets/product-pages/redmi-buds-6-play.jpg'},products:publishedProducts};

export default {async fetch(request,env){const u=new URL(request.url);
 if(u.pathname==='/api/traffic')return new Response(null,{status:204});
 if(u.pathname==='/api/offers')return Response.json({offers:{},verdicts:{},radar:{}});
 if(request.method!=='GET')return new Response('fixture read only',{status:405});
 if(u.pathname==='/'||u.pathname==='/guia'){
  const site={...baseSite,fields:{...baseSite.fields,...(u.searchParams.get('custom')==='1'?{banner:'/assets/product-pages/redmi-buds-6-play.jpg'}:{})}};
  const stub={prepare(sql){return {bind(){return this},async first(){if(sql.includes('site_versions'))return {revision:1,content:JSON.stringify(site)};return null},async all(){return {results:[]}},async run(){throw new Error('fixture is read-only')}}}};
  const r=await (u.pathname==='/'?home:guide)({env:{ASSETS:env.ASSETS,TRAFFIC_DB:stub},request});
  const headers=new Headers(r.headers);
  // No external image/font/analytics requests; allow only loopback assets.
  const policy=headers.get('content-security-policy')||"default-src 'self'";
  headers.set('content-security-policy',policy.replace(/https:\/\/[^ ;]+/g,''));
  return new Response(r.body,{status:r.status,headers});
 }
 if(/^\/produto\/(?:redmi-buds-6-play|apple-usbc-20w|samsung-windfree)(?:\.html)?$/.test(u.pathname)){
  const r=await env.ASSETS.fetch(request);const headers=new Headers(r.headers);
  headers.set('content-security-policy',"default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self'; font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-src 'none'; form-action 'none'");
  return new Response(r.body,{status:r.status,headers});
 }
 return env.ASSETS.fetch(request);
}};
`;
const mimes={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.svg':'image/svg+xml','.jpg':'image/jpeg','.png':'image/png','.webp':'image/webp'};
const assets=async request=>{
 const path=new URL(request.url).pathname,file=path==='/'?'/index.html':/^\/produto\/(?:redmi-buds-6-play|apple-usbc-20w|samsung-windfree)$/.test(path)?path+'.html':path;
 if(process.env.OMIT_OFFICIAL_PHOTOS==='1'&&/^\/assets\/produtos\/.*\.webp$/i.test(file))return new Response('fixture: intentionally absent',{status:404});
 if(!/^\/(?:index\.html|produto\/(?:redmi-buds-6-play|apple-usbc-20w|samsung-windfree)\.html|assets\/[a-z0-9_./-]+\.(?:js|css|svg|jpg|png|webp))$/i.test(file)||file.includes('..'))return new Response('not found',{status:404});
 const p=resolve(root,'.'+file);if(!existsSync(p))return new Response('not found',{status:404});
 return new Response(readFileSync(p),{headers:{'Content-Type':mimes[extname(file)]}});
};
const modules={'__storefront_fixture.mjs':{type:'esm',contents:script}};
function gather(dir){for(const entry of readdirSync(resolve(root,dir),{withFileTypes:true})){
 const name=dir+'/'+entry.name;
 if(entry.isDirectory())gather(name);
 else if(/\.(?:js|mjs)$/.test(name))modules[name]={type:'esm',contents:readFileSync(resolve(root,name),'utf8')};
}}
for(const dir of ['functions','lib','assets'])gather(dir);
const mf=new Miniflare({host:'127.0.0.1',port:0,telemetry:{enabled:false},workers:[{config:{name:'fixture',compatibilityDate:'2025-01-01',manifest:{mainModule:'__storefront_fixture.mjs',modulesRoot:root,modules},env:{ASSETS:{type:'fetcher',handler:assets}}}}]});
const url=await mf.ready;console.log('FIXTURE '+url.href);
const result=await mf.dispatchFetch(url.href),body=await result.text();
if(result.status!==200||!body.includes('Dados insuficientes')||!body.includes('Como avaliamos as ofertas'))throw new Error('render failed '+result.status+' '+body.slice(0,250));
console.log('Rendered actual Pages handler, local fixture only.');
process.on('SIGINT',async()=>{await mf.dispose();process.exit(0)});
