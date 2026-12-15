import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { campaignStorage, CAMPAIGN_UPLOAD_WINDOW_MS } from '../lib/campaign-package-storage.js';

const env = {
  SUPABASE_URL: 'https://abcdefghijklmnopqrst.supabase.co',
  SUPABASE_STORAGE_BUCKET: 'campaign-preview',
  SUPABASE_SECRET_KEY: 'sb_secret_testing_credential_not_valid',
};
const pkg = 'packages/pkg-123456789abc';
const reel = pkg + '/reel.mp4';
const feed = pkg + '/feed.jpg';
const origin = env.SUPABASE_URL;
const key = path => env.SUPABASE_STORAGE_BUCKET + '/' + path;
const rest = route => origin + '/storage/v1/object/' + route;

function storage(callback, options = {}) {
  const calls = [];
  const api = campaignStorage({ ...env, ...options }, async (url, init) => {
    calls.push([url, init]);
    return callback(url, init);
  });
  return { api, calls };
}
const requireAuth = init => {
  assert.equal(init.headers.apikey, env.SUPABASE_SECRET_KEY);
  assert.equal('authorization' in init.headers, false);
  assert.equal('Authorization' in init.headers, false);
  assert.equal(init.redirect, 'manual');
  assert.ok(init.signal instanceof AbortSignal);
};
const digest = text => createHash('sha256').update(text).digest('hex');

test('signs immutable upload and short read URLs for only the requested object', async () => {
  const { api } = storage(async (url, init) => {
    requireAuth(init);
    assert.equal(init.method, 'POST');
    if (url === rest('upload/sign/' + key(reel))) {
      assert.equal(init.headers['x-upsert'], 'false');
      assert.deepEqual(JSON.parse(init.body), {});
      return Response.json({ url: '/object/upload/sign/' + key(reel) + '?token=up.signature' });
    }
    assert.equal(url, rest('sign/' + key(reel)));
    assert.deepEqual(JSON.parse(init.body), { expiresIn: 300 });
    return Response.json({ signedURL: '/object/sign/' + key(reel) + '?token=down.signature' });
  });
  assert.equal(CAMPAIGN_UPLOAD_WINDOW_MS, 7200000);
  assert.deepEqual(await api.signUpload(reel), { url: rest('upload/sign/' + key(reel) + '?token=up.signature') });
  assert.equal(await api.signRead(reel), rest('sign/' + key(reel) + '?token=down.signature'));
  await assert.rejects(api.signRead(reel, 999999), { code: 'invalid_read_ttl' });
});

test('configuration, paths and provider signed response fail closed', async () => {
  for (const value of ['https://attacker.test', 'http://abcdefghijklmnopqrst.supabase.co',
    'https://user@abcdefghijklmnopqrst.supabase.co', origin + '/data', origin + ':444', origin + '?x=1']) {
    assert.throws(() => storage(() => { throw Error('must not be called'); }, { SUPABASE_URL: value }),
      { code: 'storage_config' });
  }
  const bad = await Promise.all([
    'https://otherprojectotherpro1.supabase.co/storage/v1/object/sign/' + key(reel) + '?token=ok',
    '/object/sign/' + key(feed) + '?token=ok',
    '/object/sign/' + key(reel) + '?token=ok&token=extra',
    '/object/sign/' + key(reel),
    '//evil.test/object/sign/' + key(reel) + '?token=ok',
    '/object/sign/' + key(reel) + '?token=ok#unexpected',
  ].map(async returned => {
    const { api } = storage(() => Response.json({ signedURL: returned }));
    await assert.rejects(api.signRead(reel), { code: 'storage_signature' });
  }));
  assert.equal(bad.length, 6);
  const { api, calls } = storage(() => { throw Error('must not be called'); });
  for (const path of ['packages/../feed.jpg', 'packages/a/%2e%2e', 'packages/abc/feed.jpg?override',
    'packages/abc/tracker.svg', 'packages/abc/reel.mp4\n', '/packages/id/story.mp4']) {
    await assert.rejects(api.signUpload(path), { code: 'invalid_path' });
  }
  assert.equal(calls.length, 0);
});

test('verify binds exact content length, MIME and SHA, limiting streamed bytes', async () => {
  const expected = { size: 5, type: 'video/mp4', sha256: digest('movie') };
  const variants = [
    [() => new Response('movie', { headers: { 'content-type': 'video/mp4', 'content-length': '5' } }), true],
    [() => new Response('wrong', { headers: { 'content-type': 'video/mp4' } }), false],
    [() => new Response('movies', { headers: { 'content-type': 'video/mp4' } }), false],
    [() => new Response('movi', { headers: { 'content-type': 'video/mp4' } }), false],
    [() => new Response('movie', { headers: { 'content-type': 'text/html' } }), false],
    [() => new Response('movie', { headers: { 'content-type': 'video/mp4', 'content-length': '99999999' } }), false],
    [() => new Response(null, { status: 404 }), false],
    [() => Response.json({ statusCode:'404', error:'not_found', message:'Object not found' }, { status: 400 }), false],
  ];
  for (const [response, want] of variants) {
    const { api } = storage((url, init) => {
      requireAuth(init);
      assert.equal(url, rest('authenticated/' + key(reel)));
      return response();
    });
    assert.equal(await api.verify(reel, expected), want);
  }
  const { api, calls } = storage(() => Response.json({}));
  assert.equal(await api.verify(reel, { ...expected, size: 6*1024*1024 + 1 }), false);
  assert.equal(await api.verify(reel, { ...expected, type: 'image/jpeg' }), false);
  assert.equal(calls.length, 0);
});

test('admin proxy preserves a single Range without passing through sensitive headers', async () => {
  const { api } = storage((url, init) => {
    requireAuth(init);
    assert.equal(init.headers.Range, 'bytes=0-2');
    return new Response('abc', {
      status: 206,
      headers: {
        'Content-Type': 'video/mp4', 'Content-Range': 'bytes 0-2/5', 'Accept-Ranges': 'bytes',
        'Content-Length': '3', 'Set-Cookie': 'should-not-escape', Location: 'https://attacker.test',
      },
    });
  });
  const response = await api.openRead(reel, 'bytes=0-2');
  assert.equal(response.status, 206);
  assert.equal(response.headers.get('Content-Range'), 'bytes 0-2/5');
  assert.equal(response.headers.get('cache-control'), 'private, no-store');
  assert.equal(response.headers.get('set-cookie'), null);
  assert.equal(response.headers.get('location'), null);
  assert.equal(await response.text(), 'abc');
  await assert.rejects(api.openRead(reel, 'bytes=0-4,6-10'), { status: 416 });
});

test('bulk cleanup verifies absent objects and rejects unconfirmed partial deletes', async () => {
  let absent = true;
  const { api } = storage((url, init) => {
    requireAuth(init);
    if (init.method === 'DELETE') {
      assert.equal(url, rest(env.SUPABASE_STORAGE_BUCKET));
      assert.deepEqual(JSON.parse(init.body), { prefixes: [feed, reel] });
      return Response.json([{ name: feed }]);
    }
    assert.equal(url, rest('authenticated/' + key(reel)));
    assert.equal(init.headers.Range, 'bytes=0-0');
    return absent ? new Response(null, { status: 404 }) : new Response('m', { status: 206 });
  });
  assert.equal(await api.remove([feed, reel, reel]), true);
  absent = false;
  await assert.rejects(api.remove([feed, reel]), { code: 'storage_delete_incomplete' });
  async function failed(status) {
    const { api } = storage(() => new Response(env.SUPABASE_SECRET_KEY, { status }));
    await assert.rejects(api.remove([reel]), e => e.code === 'storage_delete' && !e.message.includes(env.SUPABASE_SECRET_KEY));
  }
  await failed(401);
  await failed(503);
});

test('real-preview probe checks bucket privacy and file rules without returning credentials',async()=>{
 const response={id:'campaign-preview',public:false,file_size_limit:6000000,allowed_mime_types:['image/png','video/mp4','image/jpeg']};
 const {api,calls}=storage(async(url,init)=>{
  requireAuth(init);assert.equal(url,origin+'/storage/v1/bucket/campaign-preview');
  assert.equal(init.method,'GET');
  return Response.json(response);
 });
 assert.deepEqual(await api.checkBucket(),{private:true,limitBytes:6000000});
 response.public=true;
 await assert.rejects(api.checkBucket(),{code:'storage_bucket_policy'});
 assert.equal(calls.length,2);
});

test('preview deployment diagnostic reports only missing or invalid variable names', async()=>{
 await import('../lib/ai-team.js');
 const {onRequestGet}=await import('../functions/admin/campaign-packages/health.js');
 const preview='https://feature-control-theme.meccartplace.pages.dev';
 const query=base=>new Request(base+'/admin/campaign-packages/health');
 const visible=await onRequestGet({env:{...env,CAMPAIGN_PACKAGES_ENABLED:'1',TRAFFIC_DB:{},SUPABASE_SECRET_KEY:'wrong-secret'},request:query(preview)});
 assert.equal(visible.status,503);
 assert.deepEqual(await visible.json(),{enabled:false,issues:[{name:'SUPABASE_SECRET_KEY',status:'invalid'}]});
 const denied=await onRequestGet({env:{},request:query('https://meccartplace.pages.dev')});
 assert.equal(denied.status,404);
});

test('Windows can diagnose Storage without an admin cookie or exposing secret values', async()=>{
 const {onRequestGet}=await import('../functions/api/campaign-sync/offers.js');
 const preview='https://feature-control-theme.meccartplace.pages.dev';
 const key='valid-test-windows-sync-secret';
 const config={...env,CAMPAIGN_PACKAGES_ENABLED:'1',TRAFFIC_DB:{},WAN_CAMPAIGN_SYNC_KEY:key};
 const req=(base,syncKey)=>new Request(base+'/api/campaign-sync/offers?storage=check',{headers:{'x-sync-key':syncKey}});
 assert.equal((await onRequestGet({env:config,request:req(preview,'bad')})).status,401);
 assert.equal((await onRequestGet({env:config,request:req('https://meccartplace.pages.dev',key)})).status,404);
 const invalid=await onRequestGet({env:{...config,SUPABASE_SECRET_KEY:'wrong-secret'},request:req(preview,key)});
 assert.equal(invalid.status,503);
 assert.deepEqual(await invalid.json(),{enabled:false,issues:[{name:'SUPABASE_SECRET_KEY',status:'invalid'}]});
 const original=globalThis.fetch;
 try{
  globalThis.fetch=async function(url,init){
   assert.equal(this,globalThis,'the platform fetch requires its global receiver');
   requireAuth(init);
   assert.equal(url,origin+'/storage/v1/bucket/campaign-preview');
   return Response.json({id:'campaign-preview',public:false,file_size_limit:6000000,allowed_mime_types:['image/png','video/mp4','image/jpeg']});
  };
  const connected=await onRequestGet({env:config,request:req(preview,key)});
  assert.equal(connected.status,200);
  assert.deepEqual(await connected.json(),{enabled:true,storage:'connected',bucket:{private:true,limitBytes:6000000}});
  globalThis.fetch=async()=>new Response('private response body',{status:403});
  const forbidden=await onRequestGet({env:config,request:req(preview,key)});
  assert.equal(forbidden.status,503);
  assert.deepEqual(await forbidden.json(),{enabled:false,storage:'provider_response',upstreamStatus:403});
  globalThis.fetch=async()=>{throw new TypeError('DNS failure with private context');};
  const failed=await onRequestGet({env:config,request:req(preview,key)});
  assert.deepEqual(await failed.json(),{enabled:false,storage:'network_or_timeout',networkReason:'dns'});
  const mismatch=await onRequestGet({env:config,request:new Request(preview+'/api/campaign-sync/offers?storage=check&project=zyxwvutsrqponmlkjihg',{headers:{'x-sync-key':key}})});
  assert.deepEqual(await mismatch.json(),{enabled:false,storage:'project_mismatch'});
 }finally{globalThis.fetch=original;}
});

test('static PNG headers must match the expected feed or story dimensions, size and hash', async () => {
  const path = 'packages/pkg-123456789abc/story.png';
  const bytes=Buffer.alloc(33);
  Buffer.from([137,80,78,71,13,10,26,10]).copy(bytes);
  bytes.writeUInt32BE(13,8); bytes.write('IHDR',12);
  bytes.writeUInt32BE(1080,16); bytes.writeUInt32BE(1920,20);
  const {api}=storage(url=>{
    assert.equal(url,rest('authenticated/'+key(path)));
    return new Response(bytes,{headers:{'content-type':'image/png','content-length':'33'}});
  });
  const properties={size:33,type:'image/png',sha256:digest(bytes)};
  assert.equal(await api.verify(path,{...properties,width:1080,height:1920}),true);
  assert.equal(await api.verify(path,{...properties,width:1080,height:1350}),false);
  assert.equal(await api.verify(path,{...properties,width:1080,height:1920,sha256:'0'.repeat(64)}),false);
});
