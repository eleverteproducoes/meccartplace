import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeOffer,isPublicIPv4,imageMime,pngDimensions,syncImages,formats,run } from '../scripts/gerar-criativos.js';
const now=Date.now(), origin='https://wvhcewqywhdtlssaxcdn.supabase.co';
const raw={productId:'demo',offerRef:'a'.repeat(64),title:'Produto de teste',
  affiliateUrl:'https://s.shopee.com.br/fixture',listingUrl:'https://shopee.com.br/product/123/456',
  price:{amount:4500,currency:'BRL',source:'official',checkedAt:now-1000},lowest30Days:true};
const key='a-key-authorized-only-for-preview';
const id='pkg-'+'1'.repeat(32);
function sample(w,h){
 const b=Buffer.alloc(24);Buffer.from([137,80,78,71,13,10,26,10]).copy(b);
 b.writeUInt32BE(13,8);b.write('IHDR',12);b.writeUInt32BE(w,16);b.writeUInt32BE(h,20);return b;
}
const rendered=Object.fromEntries(Object.entries(formats).map(([k,[w,h]])=>[k,{png:sample(w,h)}]));
test('generator fails closed on stale quotes and never grants the badge to local JSON',()=>{
 assert.equal(normalizeOffer(raw,{now}).lowest30Days,false);
 assert.equal(normalizeOffer(raw,{now,verified:true}).lowest30Days,true);
 for(const p of [{...raw.price,source:'win-collector'},{...raw.price,checkedAt:now-3600000},{...raw.price,checkedAt:now+1}])
  assert.equal(normalizeOffer({...raw,price:p},{now,verified:true}),null);
 assert.equal(normalizeOffer({...raw,listingUrl:'http://localhost/'},{now}),null);
 assert.equal(normalizeOffer({...raw,productId:'../produto'},{now}),null);
});
test('renderer admits only supported raster images and public address ranges',()=>{
 assert.equal(imageMime(Buffer.from('<svg/>')),'');
 assert.equal(imageMime(sample(540,675)),'image/png');
 assert.equal(imageMime(sample(16000,16000)),'');
 assert.deepEqual(pngDimensions(sample(1080,1920)),[1080,1920]);
 for(const ip of ['127.0.0.1','192.168.0.1','10.23.40.17','172.31.2.8','169.254.169.254','100.64.0.1','::1','192.0.0.1'])
  assert.equal(isPublicIPv4(ip),false);
 assert.equal(isPublicIPv4('8.8.8.8'),true);
});
test('only the exact two signed PNGs are uploaded, not the sync key, then finalizes for review',async()=>{
 const calls=[];
 const fetchImpl=async(url,req)=>{
  calls.push([url,req]);
  if(url.endsWith('/uploads'))return Response.json({id,uploads:Object.fromEntries(Object.keys(formats).map(k=>[k,{url:origin+'/storage/v1/object/upload/sign/campaign-preview/packages/'+id+'/'+k+'.png?token=opaque'}]))});
  if(url.endsWith('/packages'))return Response.json({id,status:'pending_review'});
  return new Response(null,{status:200});
 };
 const offer=normalizeOffer(raw,{now,verified:true});
 assert.deepEqual(await syncImages(offer,'art-test-fingerprint',rendered,{key,supabaseUrl:origin,fetchImpl}),{id,status:'pending_review'});
 assert.equal(calls.length,4);
 const sent=JSON.parse(calls[0][1].body);
 assert.equal(sent.format,'offer_images');assert.equal(sent.lowest30Days,true);
 assert.deepEqual(Object.keys(sent.files),['feed','story']);
 assert.equal(calls[0][1].headers['x-sync-key'],key);
 for(const [url,req] of calls.slice(1,3)){
  assert.equal(new URL(url).origin,origin);assert.equal(req.headers['x-sync-key'],undefined);
  assert.equal(req.method,'PUT');assert.equal(req.redirect,'error');
 }
});
test('wrong slot or origin blocks both uploads and no approved offers means no Edge launch',async()=>{
 const bad=await assert.rejects(syncImages(normalizeOffer(raw,{now}),'art-test-fingerprint',rendered,{key,supabaseUrl:origin,
  fetchImpl:async (url)=>{
   assert.ok(url.endsWith('/uploads'));
   return Response.json({id,uploads:{feed:{url:origin+'/storage/v1/object/upload/sign/campaign-preview/packages/'+id+'/feed.png?token=okay'},story:{url:'https://foreign.supabase.co/storage/v1/object/upload/sign/campaign-preview/packages/'+id+'/story.png?token=opaque'}}});
  }}),/não corresponde/);
 assert.equal(bad,undefined);
 const r=await run(['--from-preview'],{env:{WAN_CAMPAIGN_SYNC_KEY:key},fetchImpl:async(u,o)=>{
  assert.ok(u.endsWith('/creative-offers'));assert.equal(o.method,'GET');return Response.json({offers:[]});
 },launchBrowser:async()=>{throw new Error('must not launch');}});
 assert.deepEqual([r.rendered,r.synced,r.failures],[0,0,0]);
 await assert.rejects(run(['--input','test.json','--sync']),/exige --from-preview/);
});
