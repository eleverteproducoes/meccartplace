import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { motionPilot,motionModel,motionOrigin,motionRecipe } from '../lib/maya-motion.js';
import { onRequestGet,onRequestPost } from '../functions/admin/maya-motion.js';
import { ORGANIC_PREVIEW } from '../lib/organic-editorial.js';

function fixture(){
 const sql=new DatabaseSync(':memory:');
 function prepare(query,args=[]){
  return {bind:(...values)=>prepare(query,values),run:()=>({meta:sql.prepare(query).run(...args)}),first:()=>sql.prepare(query).get(...args)};
 }
 return {sql,env:{TRAFFIC_DB:{prepare},MAYA_HIGGSFIELD_PREVIEW:'1',MAYA_HIGGSFIELD_APPROVED_ONE_RENDER:'1',
  MAYA_HIGGSFIELD_API_KEY:'fake-key-for-testing',MAYA_HIGGSFIELD_MEDIA_HOSTS:'cdn.example.com'}};
}
const token='job-test-123456789';
test('provedor está desativado sem autorização orçamentária; rota só no Preview',async()=>{
 const env={MAYA_HIGGSFIELD_PREVIEW:'1',MAYA_HIGGSFIELD_API_KEY:'fake-key-for-testing'};
 const read=await onRequestGet({env,request:new Request(ORGANIC_PREVIEW+'/admin/maya-motion')});
 assert.deepEqual(await read.json(),{state:'disabled'});
 assert.equal((await onRequestGet({env,request:new Request('https://meccartplace.pages.dev/admin/maya-motion')})).status,404);
 const req=(origin,body)=>new Request(ORGANIC_PREVIEW+'/admin/maya-motion',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify(body)});
 assert.equal((await onRequestPost({env,request:req('https://other.example',{action:'generate',confirmed:true})})).status,403);
 assert.equal((await onRequestPost({env,request:req(ORGANIC_PREVIEW,{action:'generate'})})).status,400);
 assert.equal((await onRequestPost({env,request:req(ORGANIC_PREVIEW,{action:'generate',confirmed:true})})).status,409);
});
test('solicita um único fundo genérico e importa só mídia autorizada, sem mandar a chave ao CDN',async()=>{
 const {env,sql}=fixture();
 let posts=0,downloads=0,input,returned='https://cdn.example.com/media/pilot.mp4';
 const stub=async(url,opts)=>{
  if(url===motionOrigin+'/'+motionModel){
   posts++;input=JSON.parse(opts.body);
   assert.equal(opts.headers.Authorization,'Key fake-key-for-testing');
   return Response.json({request_id:token,status_url:'https://not-allowed.example/path'});
  }
  if(url===motionOrigin+'/requests/'+token+'/status')return Response.json({status:'completed',video:{url:returned}});
  assert.equal(url,returned);assert.equal(opts.headers,undefined);assert.equal(opts.redirect,'error');
  downloads++;return new Response('fake video',{headers:{'Content-Type':'video/mp4'}});
 };
 try{
  const opt={start:true,fetchImpl:stub};
  const first=await motionPilot(env,opt);
  await motionPilot(env,opt);
  assert.equal(posts,1);
  assert.equal(sql.prepare('SELECT job FROM maya_motion_pilot WHERE recipe=?').get(motionRecipe).job,token);
  assert.deepEqual(Object.keys(input).sort(),['aspect_ratio','duration','generate_audio','output_format','prompt','resolution']);
  assert.equal(input.aspect_ratio,'9:16');assert.equal(input.duration,5);
  assert.equal(input.generate_audio,false);assert.equal(input.resolution,'480p');
  assert.doesNotMatch(input.prompt,/redmi|xiaomi|meccartplace|https?:\/\//i);
  assert.deepEqual(await first.json(),{state:'completed',download:returned,autoImport:true});
  assert.equal((await motionPilot(env,{fetchImpl:stub,media:true})).headers.get('Content-Type'),'video/mp4');
  returned='https://not-allowed.example/background.mp4';
  assert.equal((await motionPilot(env,{fetchImpl:stub,media:true})).status,409);
  assert.equal(downloads,1);
  returned='https://127.0.0.1/background.mp4';
  assert.deepEqual(await (await motionPilot(env,{fetchImpl:stub})).json(),{state:'unknown'});
 }finally{sql.close();}
});
test('falha ambígua não dispara uma cobrança duplicada',async()=>{
 const {env,sql}=fixture();let writes=0;
 try{
  const opts={start:true,fetchImpl:async()=>{writes++;throw Error('timeout');}};
  assert.deepEqual(await (await motionPilot(env,opts)).json(),{state:'unknown'});
  assert.deepEqual(await (await motionPilot(env,opts)).json(),{state:'unknown'});
  assert.equal(writes,1);
 }finally{sql.close();}
});
