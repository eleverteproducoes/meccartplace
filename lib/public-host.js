// Public hostname is deliberately distinct from the existing operational hosts.
// Neither OAuth, admin cookies, collector keys nor signed /ir proofs move here.
export const PUBLIC_DOMAIN_ORIGIN='https://meccartplace.com.br';
export const OPERATIONAL_PRODUCTION_ORIGIN='https://meccartplace.pages.dev';
export const OPERATIONAL_PREVIEW_ORIGIN='https://feature-control-theme.meccartplace.pages.dev';
const hostName=new URL(PUBLIC_DOMAIN_ORIGIN).hostname;
export function publicDomainFamily(url){
 const host=url.hostname.toLowerCase().replace(/\.+$/,'');
 return host===hostName||host.endsWith('.'+hostName);
}
const publicPages=new Set(['/','/index','/index.html','/links','/guia','/privacidade','/privacidade.html','/termos','/termos.html','/sitemap.xml','/produto/redmi-buds-6-play','/produto/redmi-buds-6-play.html','/produto/apple-usbc-20w','/produto/apple-usbc-20w.html','/produto/samsung-windfree','/produto/samsung-windfree.html']);
const readMethod=method=>method==='GET'||method==='HEAD';
export function customDomainDecision(request){
 const url=new URL(request.url),{pathname:path}=url;
 if(!publicDomainFamily(url))return {mode:'legacy'};
 // Until separately reviewed, www, arbitrary subdomains, HTTP and nondefault
 // ports are not alternate operational or public origins.
 if(url.origin!==PUBLIC_DOMAIN_ORIGIN)return {mode:'deny'};
 if((publicPages.has(path)||/^\/media\/[a-f0-9]{64}\.webp$/.test(path)||path==='/api/offers')&&readMethod(request.method))return {mode:'public'};
 if((path==='/api/traffic'||path==='/api/price-alert')&&request.method==='POST'&&request.headers.get('Origin')===url.origin)return {mode:'public'};
 if(path==='/ir'&&readMethod(request.method)){
  // Signatures and source receipts are bound to the old operational host.
  // No claim, payout or D1 operation here; old route performs its usual checks.
  const target=new URL('/ir',OPERATIONAL_PRODUCTION_ORIGIN);target.search=url.search;
  return {mode:'redirect-ir',location:target.href};
 }
 return {mode:'deny'};
}
export function privateHostDenied(request){return publicDomainFamily(new URL(request.url))}
export function collectorHostDenied(request){
 const url=new URL(request.url),host=url.hostname.toLowerCase().replace(/\.+$/,'');
 return publicDomainFamily(url)||((host==='meccartplace.pages.dev'||host.endsWith('.meccartplace.pages.dev'))&&![OPERATIONAL_PRODUCTION_ORIGIN,OPERATIONAL_PREVIEW_ORIGIN].includes(url.origin));
}
