import test from 'node:test';
import assert from 'node:assert/strict';
import {timingSafeEqual} from 'node:crypto';
import {onRequest as auth,humanDecisionActorFor} from '../functions/admin/_middleware.js';

const preview='https://feature-control-theme.meccartplace.pages.dev', production='https://meccartplace.pages.dev';
const paths=['/admin/review-data','/admin/erp-data','/admin/review-publication','/admin/publication-handoff','/admin/team-data','/admin/instagram-one-click','/admin/brand-selection','/admin/affiliate-link-guard','/admin/marketing-data','/admin/campaign-pace','/admin/site','/admin/site-release'];
function fixture(t) {
  if(!crypto.subtle.timingSafeEqual){
    Object.defineProperty(crypto.subtle,'timingSafeEqual',{configurable:true,value:(a,b)=>timingSafeEqual(Buffer.from(a),Buffer.from(b))});
    t.after(()=>delete crypto.subtle.timingSafeEqual);
  }
  const db={},env={TRAFFIC_DB:db,ADMIN_PASSWORD:'fixture-password-not-a-secret-123'};
  const login=async()=>{
    const r=await auth({request:new Request(preview+'/admin/login',{method:'POST',headers:{Origin:preview},body:new URLSearchParams({password:env.ADMIN_PASSWORD})}),env,data:{},next(){throw Error('unexpected')}});
    assert.equal(r.status,303);return r.headers.get('Set-Cookie').split(';')[0];
  };
  const basic='Basic '+btoa('admin:'+env.ADMIN_PASSWORD);
  return {db,env,basic,login};
}
const request=(path,{cookie,basic,origin=preview,headerOrigin=origin,method='POST',fetchSite='same-origin',body={actor:'admin-session:'+'f'.repeat(64)}}={})=>
 new Request(origin+path,{method,headers:{Origin:headerOrigin,'Content-Type':'application/json',Accept:'application/json','Sec-Fetch-Site':fetchSite,...(cookie?{Cookie:cookie}:{}),...(basic?{Authorization:basic}:{})},...(method==='GET'?{}:{body:JSON.stringify(body)})});

test('C1 real signed session only, request-context and database bound; no client actor or Basic grants',async t=>{
 const f=fixture(t),cookie=await f.login(),second=await f.login();
 let sameActor=null;
 for(const path of paths){
  const req=request(path,{cookie}),data={humanDecisionActor:'admin-session:'+'f'.repeat(64),humanDecisionGrant:{}};
  const r=await auth({request:req,env:f.env,data,next:async()=>{
    const a=humanDecisionActorFor(data,req,f.db);assert.match(a,/^admin-session:[a-f0-9]{64}$/);
    assert.notEqual(a,'admin-session:'+'f'.repeat(64));
    if(sameActor)assert.equal(a,sameActor);sameActor=a;
    assert.equal(humanDecisionActorFor({...data},req,f.db),null);
    assert.equal(humanDecisionActorFor(data,request('/admin/erp-data',{cookie,method:'DELETE'}),f.db),null);
    assert.equal(humanDecisionActorFor(data,request(path,{cookie:second}),f.db),null);
    assert.equal(humanDecisionActorFor(data,req,{}),null);
    assert.equal(humanDecisionActorFor(data,req.clone(),f.db),a);
    return new Response('ok');
  }});
  assert.equal(r.status,200);assert.equal(humanDecisionActorFor(data,req,f.db),null,'one request lifetime');
 }
 const basicReq=request('/admin/review-data',{basic:f.basic}),data={humanDecisionActor:'admin-session:'+'a'.repeat(64),humanDecisionGrant:{}};
 const r=await auth({request:basicReq,env:f.env,data,next:async()=>{
  assert.equal(humanDecisionActorFor(data,basicReq,f.db),null);
  assert.equal(data.humanDecisionActor,undefined);return new Response('forbidden',{status:403});
 }});assert.equal(r.status,403);
 const anon=request('/admin/review-publication');
 assert.equal((await auth({request:anon,env:f.env,data:{},next(){throw Error('must not call')}})).status,401);
 assert.equal(humanDecisionActorFor({humanDecisionActor:'admin-session:'+'a'.repeat(64),humanDecisionGrant:{}},basicReq,f.db),null);
});

test('C1 no grants for GET, foreign origin, forged/expired cookies, collector or production',async t=>{
 const f=fixture(t),cookie=await f.login();
 const cases=[
  request('/admin/review-data',{cookie,method:'GET'}),
  request('/admin/review-data',{cookie,headerOrigin:'https://example.invalid'}),
  request('/admin/review-data',{cookie,fetchSite:'cross-site'}),
  request('/admin/review-data',{cookie:cookie.slice(0,-5)+'xxxxx',basic:f.basic}),
  request('/admin/review-data',{cookie,origin:production}),
  request('/admin/backup',{cookie})
 ];
 for(const req of cases){
  const data={};const r=await auth({request:req,env:f.env,data,next:async()=>{
   assert.equal(humanDecisionActorFor(data,req,f.db),null);return new Response('ok');
  }});
  assert.equal(r.status,200);
 }
 const collector=new Request(preview+'/admin/erp-data',{method:'POST',headers:{Origin:preview,'Content-Type':'application/json','X-Sync-Key':'fixture-key',Accept:'application/json'},body:'{}'});
 assert.equal((await auth({request:collector,env:f.env,data:{},next(){throw Error('collector must not be authenticated')}})).status,401);
 // Same token becomes invalid after the hard 12-hour expiration; Basic still
 // grants ordinary dashboard access but cannot create a human-decision context.
 const realNow=Date.now,timestamp=realNow();
 const mock=t.mock.method(Date,'now',()=>timestamp+13*3600000);
 try{
  const req=request('/admin/review-data',{cookie,basic:f.basic}),data={};
  await auth({request:req,env:f.env,data,next:async()=>{assert.equal(humanDecisionActorFor(data,req,f.db),null);return new Response('ok')}});
 }finally{mock.mock.restore()}
});

test('C1 alternate Pages alias cannot enter legacy mutation path',async t=>{
 const f=fixture(t),cookie=await f.login();
 for(const path of paths){
  const req=request(path,{cookie,origin:'https://deadbeef.meccartplace.pages.dev'});
  const r=await auth({request:req,env:f.env,data:{},next(){throw Error('alternative alias must not dispatch')}});
  assert.equal(r.status,404);
 }
});

test('C2 editor PUT/PATCH grants are Preview-only signed session and exact method',async t=>{
 const f=fixture(t),cookie=await f.login();
 for(const method of ['PUT','PATCH']){
  const req=request('/admin/site',{cookie,method}),data={};
  const ok=await auth({request:req,env:f.env,data,next:async()=>{
    assert.match(humanDecisionActorFor(data,req,f.db),/^admin-session:[a-f0-9]{64}$/);
    assert.equal(humanDecisionActorFor(data,request('/admin/site',{cookie,method:'POST'}),f.db),null);
    return new Response('ok');
  }});
  assert.equal(ok.status,200);
  const basicReq=request('/admin/site',{basic:f.basic,method}),basicData={};
  await auth({request:basicReq,env:f.env,data:basicData,next:async()=>{
    assert.equal(humanDecisionActorFor(basicData,basicReq,f.db),null);return new Response('ok');
  }});
  const prodReq=request('/admin/site',{cookie,method,origin:production}),prodData={};
  await auth({request:prodReq,env:f.env,data:prodData,next:async()=>{
    assert.equal(humanDecisionActorFor(prodData,prodReq,f.db),null);return new Response('ok');
  }});
 }
});

test('C3 legacy mutation aliases and contradictory production bindings fail closed',async t=>{
 const f=fixture(t),cookie=await f.login();
 const added=['/admin/autopilot-data','/admin/offer-history','/admin/creative-data','/admin/editorial-data','/admin/organic-funnel','/admin/automation-state','/admin/jobs','/admin/maya-video','/admin/browser-manual'];
 for(const path of [...paths,...added]){
  for(const origin of ['https://branch.meccartplace.pages.dev','https://unknown.example']){
   const result=await auth({request:request(path,{cookie,origin}),env:f.env,data:{},next(){throw Error('must not dispatch')}});
   assert.equal(result.status,404,path+' '+origin);
  }
  const spoof=await auth({request:request(path,{cookie,origin:production}),env:{...f.env,MELI_OAUTH_ORIGIN:preview},data:{},next(){throw Error('must not dispatch')}});
  assert.equal(spoof.status,404,path);
  const slash=await auth({request:request(path+'/',{cookie}),env:f.env,data:{},next(){throw Error('must not dispatch')}});
  assert.equal(slash.status,404,path+' trailing slash');
 }
});
