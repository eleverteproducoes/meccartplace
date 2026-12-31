import test from 'node:test';
import assert from 'node:assert/strict';
import {onRequest as middleware,publicPath} from '../functions/_middleware.js';
import {onRequestGet as guide} from '../functions/guia.js';
import {enabledEditorialPhotos} from '../assets/produtos/enabled-editorial-photos.js';
const prod='https://meccartplace.pages.dev',preview='https://feature-control-theme.meccartplace.pages.dev';
const slug='redmi-buds-6-play-vale-a-pena-onibus-trabalho';
test('production/Preview exact guide passes actual middleware with poisoned D1 and ASSETS and static canonical',async()=>{
 const env={get TRAFFIC_DB(){throw Error('D1_FORBIDDEN')},get ASSETS(){throw Error('ASSETS_FORBIDDEN')}};
 for(const host of [prod,preview]){
  const request=new Request(host+'/guia?slug='+slug+'&utm_source=smoke');
  const res=await middleware({env,request,next:()=>guide({env,request})});
  assert.equal(res.status,200);assert.equal(res.headers.get('x-content-type-options'),'nosniff');assert.equal(res.headers.get('x-frame-options'),'DENY');
  assert.equal(res.headers.get('x-robots-tag'),host===preview?'noindex, nofollow':null);
  const csp=res.headers.get('content-security-policy');assert.match(csp,/default-src 'none'/);assert.match(csp,/script-src 'nonce-[a-f0-9]+' 'strict-dynamic'/);assert.match(csp,/form-action 'none'/);
  const text=await res.text();assert.equal((text.match(/href="https:\/\/meli\.la\/1Fj9gQk"/g)||[]).length,2);assert.match(text,/rel="canonical" href="https:\/\/meccartplace\.pages\.dev\/guia\?slug=redmi-buds-6-play-vale-a-pena-onibus-trabalho"/);
  assert.doesNotMatch(text,/R\$\s*\d|"offers"|aggregateRating/);
 }
 assert.deepEqual(enabledEditorialPhotos,[]);
});
test('production middleware allowlist retains affiliate redirect, collection and exact product routes; Jarvis absent',async()=>{
 for(const path of ['/ir','/api/sync-prices','/api/traffic','/produto/redmi-buds-6-play','/produto/apple-usbc-20w','/produto/samsung-windfree','/guia','/sitemap.xml'])assert.equal(publicPath(path),true);
 for(const path of ['/api/jarvis/enqueue','/api/jarvis/next','/api/jarvis/complete','/api/jarvis/status']){
  assert.equal(publicPath(path),false);const response=await middleware({request:new Request(prod+path),env:{get TRAFFIC_DB(){throw Error('D1_FORBIDDEN')}},next:()=>{throw Error('NEXT_FORBIDDEN')}});assert.equal(response.status,404);
 }
});
