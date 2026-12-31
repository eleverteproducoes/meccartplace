import { institutional } from '../lib/brand-render.js';
import { customDomainDecision } from '../lib/public-host.js';
const productPaths = new Set(["/produto/samsung-windfree","/produto/samsung-windfree.html","/produto/redmi-buds-6-play","/produto/redmi-buds-6-play.html","/produto/apple-usbc-20w","/produto/apple-usbc-20w.html"]);
export function publicPath(path){
 return productPaths.has(path)||path==='/'||path==='/links'||path==='/guia'||path==='/ir'||path==='/sitemap.xml'||path==='/admin'||path.startsWith('/admin/')||path==='/api/sync-prices'||path==='/api/offers'||path==='/api/traffic'||path==='/api/price-alert'||/^\/media\/[a-f0-9]{64}\.webp$/.test(path)||['/privacidade','/termos','/privacidade.html','/termos.html','/index.html','/index'].includes(path);
}
export async function onRequest(context){
 const {request,next}=context,url=new URL(request.url),path=url.pathname;
 const domain=customDomainDecision(request);
 let response;
 if(domain.mode==='deny')response=new Response('Página não encontrada.',{status:404,headers:{'Content-Type':'text/plain; charset=utf-8','Cache-Control':'no-store','X-Robots-Tag':'noindex, nofollow'}});
 else if(domain.mode==='redirect-ir')response=new Response(null,{status:307,headers:{Location:domain.location,'Cache-Control':'no-store','X-Robots-Tag':'noindex, nofollow'}});
 else if(!publicPath(path))response=new Response('Página não encontrada.',{status:404,headers:{'Content-Type':'text/plain; charset=utf-8'}});
 else if(productPaths.has(path)&&path.endsWith('.html')){
  url.pathname=path.slice(0,-5);response=new Response(null,{status:308,headers:{Location:url.href}});
 }else if(['/index.html','/index','/privacidade.html','/termos.html'].includes(path)){
  url.pathname=path.startsWith('/index')?'/':path.replace(/\.html$/,'');response=new Response(null,{status:308,headers:{Location:url.href}});
 }else try{
  response=['/privacidade','/termos'].includes(path)?await institutional(context):await next();
 }catch{
  response=new Response('Serviço temporariamente indisponível.',{status:503,headers:{'Content-Type':'text/plain; charset=utf-8','Cache-Control':'no-store'}});
 }
 const headers=new Headers(response.headers);
 if(domain.mode!=='legacy'){headers.delete('Access-Control-Allow-Origin');headers.delete('Access-Control-Allow-Credentials');}
 headers.set('X-Content-Type-Options','nosniff');headers.set('X-Frame-Options',path==='/admin/social-profile-embed'&&url.origin==='https://feature-control-theme.meccartplace.pages.dev'&&response.ok?'SAMEORIGIN':'DENY');headers.set('Permissions-Policy','camera=(), microphone=(), geolocation=()');headers.set('Strict-Transport-Security','max-age=31536000');
 if(domain.mode==='public')headers.set('Referrer-Policy','same-origin');
 else if(!headers.has('Referrer-Policy'))headers.set('Referrer-Policy','no-referrer');
 if(!headers.has('Content-Security-Policy'))headers.set('Content-Security-Policy',"default-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'");
 if(url.hostname.endsWith('.meccartplace.pages.dev'))headers.set('X-Robots-Tag','noindex, nofollow');
 if(path==='/admin'||path.startsWith('/admin/')){headers.set('Cache-Control','no-store');headers.set('X-Robots-Tag','noindex, nofollow')}
 return new Response(response.body,{status:response.status,statusText:response.statusText,headers});
}
