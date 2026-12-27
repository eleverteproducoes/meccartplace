import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {publicPath,onRequest} from '../functions/_middleware.js';
import {onRequestGet as sitemap} from '../functions/sitemap.xml.js';
const preview='https://feature-control-theme.meccartplace.pages.dev',prod='https://meccartplace.pages.dev';
const products={'samsung-windfree':'https://meli.la/1U7jKsB','redmi-buds-6-play':'https://meli.la/2sUpm2o','apple-usbc-20w':'https://meli.la/2YYDww2'};
for(const [slug,link] of Object.entries(products)){
 test(slug+' page has canonical, one sponsored CTA, factual sources and local assets',async()=>{
  const h=await readFile(new URL('../produto/'+slug+'.html',import.meta.url),'utf8');
  assert.equal((h.match(/<h1>/g)||[]).length,1);
  assert.ok(h.includes('<link rel="canonical" href="'+prod+'/produto/'+slug+'">'));
  assert.ok(h.includes('href="'+link+'" rel="sponsored nofollow noopener"'));
  assert.equal((h.match(/href="https:\/\/meli\.la\//g)||[]).length,1);
  assert.match(h,/meta name="description" content="[^"]+"/);
  assert.match(h,/Publicidade:.*pode receber comissão/);
  assert.match(h,/Ver oferta no Mercado Livre/);
  assert.match(h,/Infográfico original da MECCARTPLACE/);
  assert.doesNotMatch(h,/data:image|R\$ [0-9]|name="robots" content="noindex|[\uFFFD]/);
  for(const other of Object.keys(products).filter(x=>x!==slug))assert.ok(h.includes('href="/produto/'+other+'"'));
  const img=await readFile(new URL('../assets/product-pages/'+slug+'.jpg',import.meta.url));
  assert.equal(img.readUInt16BE(0),0xffd8);
  assert.ok(img.length<160000);
  assert.ok(h.length<15000);
  const css=await readFile(new URL('../assets/product-pages/'+slug+'.css',import.meta.url),'utf8');
  assert.match(css,/@media\(max-width:760px\)/);
  assert.ok(publicPath('/produto/'+slug));
 });
 test(slug+' preview noindex, production indexable only after deploy, old extension redirects',async()=>{
  const response=() => new Response('page',{headers:{'Content-Security-Policy':"default-src 'self'"}});
  const pr=await onRequest({request:new Request(preview+'/produto/'+slug),next:response});
  assert.equal(pr.status,200);assert.match(pr.headers.get('x-robots-tag'),/noindex/);
  const pub=await onRequest({request:new Request(prod+'/produto/'+slug),next:response});
  assert.equal(pub.status,200);assert.equal(pub.headers.get('x-robots-tag'),null);
  const redirect=await onRequest({request:new Request(preview+'/produto/'+slug+'.html'),next:response});
  assert.equal(redirect.status,308);assert.equal(redirect.headers.get('location'),preview+'/produto/'+slug);
 });
}
test('sitemap lists only three approved product routes and home discovers them',async()=>{
 const r=await sitemap({env:{},request:new Request(prod+'/sitemap.xml')});
 const xml=await r.text(),h=await readFile(new URL('../index.html',import.meta.url),'utf8');
 for(const slug of Object.keys(products)){assert.ok(xml.includes(prod+'/produto/'+slug));assert.ok(h.includes('href="/produto/'+slug+'"'))}
 assert.equal(publicPath('/produto/unknown'),false);
 assert.equal(publicPath('/lib/defaults.js'),false);
});
