import { readSite } from './site.js';
import { brandCSS, brandValues } from '../assets/brand-model.js';
export function brandNonce(){return Array.from(crypto.getRandomValues(new Uint8Array(18)),b=>b.toString(16).padStart(2,'0')).join('')}
export function brandHeaders(headers,nonce){
 headers.set('Cache-Control','no-store');
 for(const name of ['ETag','Content-Length','Content-Encoding','Last-Modified'])headers.delete(name);
 headers.set('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self' 'nonce-"+nonce+"' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' https://images.unsplash.com https://http2.mlstatic.com https://http2.mlstatic.com.br data:; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'; upgrade-insecure-requests");
 return headers;
}
export function applyBrand(rewriter,fields,nonce){
 const f=brandValues(fields);
 return rewriter.on('body',{element(e){e.setAttribute('data-store-theme',f.theme||'signature');e.setAttribute('data-store-layout',f.layout||'comfortable');e.setAttribute('data-store-banner',f.brandBanner)}})
 .on('head',{element(e){e.append('<style nonce="'+nonce+'">'+brandCSS(f)+'</style>',{html:true})}})
 .on('.logo img',{element(e){e.setAttribute('src',f.brandLogo)}})
 .on('link[rel="icon"]',{element(e){e.setAttribute('href',f.brandFavicon);e.setAttribute('type',f.brandFavicon.endsWith('.webp')?'image/webp':'image/svg+xml')}})
 .on('meta[name="theme-color"]',{element(e){e.setAttribute('content',f.ink)}});
}
export async function institutional({env,request}){
 const site=await readSite(env.TRAFFIC_DB);
 const page=await env.ASSETS.fetch(request.url);
 if(!page.ok)return page;
 const nonce=brandNonce();
 return applyBrand(new HTMLRewriter(),site.fields,nonce).transform(new Response(page.body,{headers:brandHeaders(new Headers(page.headers),nonce)}));
}
