import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {createHash,timingSafeEqual} from 'node:crypto';
import {onRequest as root} from '../functions/_middleware.js';
import {onRequest as admin} from '../functions/admin/_middleware.js';
import {onRequest as enqueue} from '../functions/api/jarvis/enqueue.js';
import {onRequest as status} from '../functions/api/jarvis/status.js';
import {onRequest as next} from '../functions/api/jarvis/next.js';
import {onRequest as complete} from '../functions/api/jarvis/complete.js';
import {onRequest as adminEnqueue} from '../functions/admin/jarvis/enqueue.js';
import {onRequest as adminStatus} from '../functions/admin/jarvis/status.js';
import {jarvisPilotClockSQL,jarvisLimits,validateJarvisComplete} from '../lib/jarvis-tasks.js';

const PREVIEW='https://feature-control-theme.meccartplace.pages.dev',PROD='https://meccartplace.pages.dev';
const TOKEN='FAKE_ONLY_P10A2_0123456789abcdefghijklmnopqrstuvwxyz',PW='fixture-admin-password-only-p10a2-tests';
const A='aaaaaaaa-1111-4111-8111-111111111111',B='bbbbbbbb-2222-4222-8222-222222222222';
const C='cccccccc-3333-4333-8333-333333333333';
const schema='jarvis.dry_run.v1';
const prompt='DRY_RUN FICTICIO J02: evento 05/06 as 08:30, formato e ano desconhecidos.';
const j01Prompt='DRY_RUN FICTICIO J01: Garrafa Sol, estoque 7, preco nao informado.';
const migration=readFileSync('migrations/jarvis_tasks.sql','utf8');
const api='/api/jarvis/',adm='/admin/jarvis/';
const scoped=id=>api+'next?expected_task_id='+id;
const entry=(id=A)=>({request_id:id,tipo:'j02',prompt,payload:{schema,case:'J02'},rota_solicitada:'local',external_confirmed:false});
const responseResult=()=>({schema,case:'J02',review_ready:true,human_review_required:true,model_executed:true,cloud_enabled:false,
 execution_allowed:false,approval_granted:false,publication_allowed:false,result:{data_original:'05/06',data_iso:null,horario:'08:30'}});
const completion=(claim,changes={})=>({id:claim.id,claim_token:claim.claim_token,status:'concluido',modelo_usado:'qwen3.5:4b',resposta:JSON.stringify(responseResult()),erro:null,...changes});
const readTask=async(r,want=200)=>{assert.equal(r.status,want);return (await r.json()).task;};
const noPrivate=row=>{for(const k of ['actor','claim_token','completion_fingerprint'])assert.equal(Object.hasOwn(row,k),false,k);};
const routes=new Map([[api+'enqueue',enqueue],[api+'status',status],[api+'next',next],[api+'complete',complete],[adm+'enqueue',adminEnqueue],[adm+'status',adminStatus]]);
function fixture(t){
 if(!crypto.subtle.timingSafeEqual){
  Object.defineProperty(crypto.subtle,'timingSafeEqual',{configurable:true,value:(a,b)=>timingSafeEqual(Buffer.from(a),Buffer.from(b))});
  t.after(()=>delete crypto.subtle.timingSafeEqual);
 }
 const sql=new DatabaseSync(':memory:');t.after(()=>sql.close());sql.exec(migration);
 let hooks=new Map(),touches=0,batches=0;
 const writes={enqueue:0,claim:0,complete:0,other:0};
 function kind(q){
  if(/^\s*INSERT OR IGNORE INTO jarvis_tasks/i.test(q))return 'enqueue';
  if(/^\s*UPDATE jarvis_tasks SET status='processando'/i.test(q))return 'claim';
  if(/^\s*UPDATE jarvis_tasks SET status='concluido'/i.test(q))return 'complete';
  if(/^\s*(INSERT|UPDATE|DELETE|REPLACE)/i.test(q))return 'other';
  return null;
 }
 class St{
  constructor(q,a=[]){this.q=q;this.a=a;}
  bind(...a){return new St(this.q,a);}
  async first(){
   const k=kind(this.q);
   if(k){writes[k]++;if(hooks.has(k)){const h=hooks.get(k);hooks.delete(k);await h();}}
   return sql.prepare(this.q).get(...this.a)??null;
  }
  async all(){return {results:sql.prepare(this.q).all(...this.a)};}
 }
 const db={prepare(q){touches++;return new St(q)},async batch(stmts){
  batches++;sql.exec('BEGIN');
  try{const results=stmts.map(s=>{const st=sql.prepare(s.q);
   return /RETURNING\b|^\s*SELECT\b/i.test(s.q)?{results:st.all(...s.a)}:{meta:{changes:Number(st.run(...s.a).changes)}};});
   sql.exec('COMMIT');return results;
  }catch(e){sql.exec('ROLLBACK');throw e;}
 }};
 const env={TRAFFIC_DB:db,ADMIN_PASSWORD:PW,JARVIS_TOKEN:TOKEN,JARVIS_ENABLED:'0',MELI_OAUTH_ORIGIN:PREVIEW,
  JARVIS_PILOT_RESTRICTED:'1',JARVIS_PILOT_TASK_ID:A,JARVIS_PILOT_EXPIRES_AT:String(Date.now()+600000)};
 async function call(path,{method='GET',body,raw,worker=false,cookie,override={},fromOrigin,base=PREVIEW,headers={}}={}){
  const h=new Headers(headers);
  if(cookie)h.set('Cookie',cookie);
  if(worker)h.set('Authorization','Bearer '+TOKEN);
  if(fromOrigin!==undefined&&fromOrigin!==null)h.set('Origin',fromOrigin);
  if(body!==undefined||raw!==undefined)h.set('Content-Type','application/json');
  const request=new Request(base+path,{method,headers:h,...(body===undefined&&raw===undefined?{}:{body:raw??JSON.stringify(body)})});
  const context={request,env:{...env,...override},data:{}};
  const fn=routes.get(new URL(request.url).pathname);
  const inner=()=>fn(context);
  return root({...context,next:()=>path.startsWith('/admin/')?admin({...context,next:inner}):inner()});
 }
 async function login(){
  const request=new Request(PREVIEW+'/admin/login',{method:'POST',headers:{Origin:PREVIEW},body:new URLSearchParams({password:PW})});
  const context={request,env,data:{}};
  const r=await root({...context,next:()=>admin({...context,next(){throw Error('unexpected');}})});
  assert.equal(r.status,303);return r.headers.get('Set-Cookie').split(';')[0];
 }
 const add=(cookie,body=entry(),kw={})=>call(adm+'enqueue',{cookie,body,method:'POST',fromOrigin:PREVIEW,...kw});
 const view=(cookie,id=A,kw={})=>call(adm+'status?id='+id,{cookie,fromOrigin:PREVIEW,...kw});
 const lease=(id=A,kw={})=>call(scoped(id),{worker:true,...kw});
 const finish=(body,kw={})=>call(api+'complete',{worker:true,method:'POST',body,...kw});
 function seed(id,{caseId='J02',stamp=Date.now()-5000}={}){
  sql.prepare('INSERT INTO jarvis_tasks(id,tipo,prompt,payload,rota_solicitada,external_confirmed,actor,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?)')
  .run(id,caseId==='J02'?'j02':'j01',caseId==='J02'?prompt:j01Prompt,JSON.stringify({case:caseId,schema}),'local',0,'admin-session:'+'a'.repeat(64),stamp,stamp);
 }
 function expireSeed(id){
  const now=Date.now();
  sql.prepare("UPDATE jarvis_tasks SET status='processando',attempts=1,claim_token=?,claimed_at=?,lease_expires_at=?,updated_at=? WHERE id=?")
  .run(C,now-2000,now-1000,now-2000,id);
 }
 const snapshot=()=>({rows:sql.prepare('SELECT * FROM jarvis_tasks ORDER BY id').all(),changes:sql.prepare('SELECT total_changes() n').get().n});
 return {sql,env,call,login,add,view,lease,finish,seed,expireSeed,snapshot,writes,touches:()=>touches,batches:()=>batches,hook:(k,fn)=>hooks.set(k,fn)};
}
const unchanged=(f,before)=>assert.deepEqual(f.snapshot(),before);
async function claimed(f){
 const cookie=await f.login();
 await readTask(await f.add(cookie),201);
 return {cookie,claim:await readTask(await f.lease())};
}
const delayUntil=async deadline=>{
 while(Date.now()<=deadline)await new Promise(resolve=>setTimeout(resolve,Math.max(1,deadline-Date.now()+1)));
};

test('P10A.2 SQLite integer server clock uses actual seconds and fractional milliseconds',t=>{
 const f=fixture(t),low=Date.now(),r=f.sql.prepare('SELECT '+jarvisPilotClockSQL+' AS a,'+jarvisPilotClockSQL+' AS b').get(),high=Date.now();
 assert.equal(r.a,r.b);assert.ok(Number.isSafeInteger(r.a));assert.ok(r.a>=low-1&&r.a<=high+1);
});
test('P10A.2 master OFF only opens exact canonical narrow pilot; invalid metadata, aliases, local and production denied before DB',async t=>{
 const f=fixture(t),before=f.snapshot(),touches=f.touches(),now=Date.now();
 for(const override of [
  {JARVIS_PILOT_RESTRICTED:undefined},{JARVIS_PILOT_RESTRICTED:'0'},{JARVIS_PILOT_RESTRICTED:1},
  {JARVIS_PILOT_TASK_ID:undefined},{JARVIS_PILOT_TASK_ID:A.toUpperCase()},{JARVIS_PILOT_TASK_ID:A+'\n'},
  {JARVIS_PILOT_EXPIRES_AT:undefined},{JARVIS_PILOT_EXPIRES_AT:String(now-1000)},{JARVIS_PILOT_EXPIRES_AT:String(now)},
  {JARVIS_PILOT_EXPIRES_AT:String(now+901000)},{JARVIS_PILOT_EXPIRES_AT:now+600000},
  {JARVIS_PILOT_EXPIRES_AT:'0'+String(now+600000)},{JARVIS_PILOT_EXPIRES_AT:String(now+600000)+'\n'},
  {JARVIS_PILOT_EXPIRES_AT:String(now+600000)+'.0'},{JARVIS_LOCAL_DEV:'1'},{JARVIS_LOCAL_DEV:'false'},
  {JARVIS_ENABLED:'false'},{JARVIS_ENABLED:1},{JARVIS_ENABLED:'1'},{JARVIS_TOKEN:undefined},
  {JARVIS_TOKEN:'short'},{JARVIS_TOKEN:PW},{JARVIS_TOKEN:A},{SYNC_PRICE_KEY:TOKEN},{CLOUDFLARE_API_TOKEN:TOKEN},
  {MELI_OAUTH_ORIGIN:PROD}
 ]){
  for(const path of [scoped(A),api+'status?id='+A,api+'enqueue',api+'complete']){
   assert.equal((await f.call(path,{worker:true,override})).status,404,'invalid override opened '+Object.keys(override));
  }
 }
 for(const base of [PROD,'https://alias.meccartplace.pages.dev','http://127.0.0.1:8788','http://feature-control-theme.meccartplace.pages.dev'])
  assert.equal((await f.lease(A,{base})).status,404);
 unchanged(f,before);assert.equal(f.touches(),touches);
 // Valid metadata opens only gated route; still requires worker auth.
 assert.equal((await f.call(scoped(A))).status,401);
});
test('P10A.2 admin and worker role separation and literal signed origin',async t=>{
 const f=fixture(t),cookie=await f.login(),before=f.snapshot(),touches=f.touches();
 for(const path of [api+'enqueue',adm+'enqueue']){
  for(const opts of [
   {body:entry(),method:'POST',fromOrigin:PREVIEW,worker:true},
   {body:entry(),method:'POST',cookie,fromOrigin:null},
   {body:entry(),method:'POST',cookie,fromOrigin:'https://evil.test'}
  ])assert.ok([401,403].includes((await f.call(path,opts)).status));
 }
 for(const path of [api+'status?id='+A,adm+'status?id='+A]){
  assert.equal((await f.call(path,{cookie,fromOrigin:null})).status,403);
  assert.equal((await f.call(path,{cookie,fromOrigin:'https://evil.test'})).status,403);
  assert.equal((await f.call(path,{worker:true,fromOrigin:PREVIEW})).status,401);
  const unsigned=await f.call(path,{cookie:'mc_admin_session=forged',fromOrigin:PREVIEW});
  assert.equal(unsigned.status,401);assert.match(unsigned.headers.get('Content-Type'),/application\/json/);
 }
 for(const path of [scoped(A),api+'complete']){
  const opts=path.endsWith('complete')?{method:'POST',body:{}}:{};
  assert.equal((await f.call(path,{...opts,cookie})).status,401);
  assert.equal((await f.call(path,{...opts,worker:true,fromOrigin:PREVIEW})).status,403);
 }
 unchanged(f,before);assert.equal(f.touches(),touches);
});
test('P10A.2 all four routes reject mismatched ID, non-J02 and malformed query/body before DB',async t=>{
 const f=fixture(t),cookie=await f.login(),before=f.snapshot(),touches=f.touches();
 assert.equal((await f.add(cookie,entry(B))).status,403);
 const absent=entry();delete absent.request_id;
 assert.equal((await f.add(cookie,absent)).status,400);
 assert.equal((await f.add(cookie,{...entry(),tipo:'j01',prompt:j01Prompt,payload:{schema,case:'J01'}})).status,403);
 assert.equal((await f.view(cookie,B)).status,404);
 for(const suffix of ['?id='+A+'&id='+A,'?id=%61'+A.slice(1), '?id='+A+'&', '?id='+A+'%0A'])
  assert.equal((await f.call(api+'status'+suffix,{cookie,fromOrigin:PREVIEW})).status,400);
 assert.equal((await f.lease(B)).status,403);
 assert.equal((await f.call(api+'next',{worker:true})).status,400);
 for(const query of ['?expected_task_id='+A+'&expected_task_id='+B,'?expected_task_id='+A+'%0A','?unexpected=1'])
  assert.equal((await f.call(api+'next'+query,{worker:true})).status,400);
 const wrong=completion({id:B,claim_token:C});
 assert.equal((await f.finish(wrong)).status,403);
 for(const path of [api+'complete?',api+'complete?x=1'])assert.equal((await f.call(path,{worker:true,method:'POST',body:completion({id:A,claim_token:C})})).status,400);
 unchanged(f,before);assert.equal(f.touches(),touches);
});
test('P10A.2 legacy with no deadline retains old paths; master ON restricted cannot enqueue/status/complete',async t=>{
 const f=fixture(t),cookie=await f.login(),before=f.snapshot(),legacy={JARVIS_ENABLED:'1',JARVIS_PILOT_EXPIRES_AT:undefined};
 assert.equal((await f.add(cookie,entry(),{override:legacy})).status,404);
 assert.equal((await f.view(cookie,A,{override:legacy})).status,404);
 assert.equal((await f.finish(completion({id:A,claim_token:C}),{override:legacy})).status,404);
 assert.equal(await readTask(await f.lease(A,{override:legacy})),null);
 unchanged(f,before);
 const unscoped={...legacy,JARVIS_PILOT_RESTRICTED:undefined,JARVIS_PILOT_TASK_ID:undefined};
 assert.equal((await f.add(cookie,entry(),{override:unscoped})).status,201);
});
test('P10A.2 unique enqueue idempotent for original signed actor, different actor does not rewrite',async t=>{
 const f=fixture(t),cookie=await f.login(),other=await f.login(),before=f.snapshot();
 const pending=await readTask(await f.add(cookie),201);
 noPrivate(pending);assert.equal(pending.id,A);assert.equal(pending.status,'pendente');
 const after=f.snapshot();assert.equal(after.changes,before.changes+1);assert.equal(after.rows.length,1);
 assert.deepEqual(await readTask(await f.add(cookie)),pending);
 assert.equal((await f.add(other)).status,409);
 unchanged(f,after);assert.equal(f.writes.enqueue,1);assert.equal(f.batches(),0);
});
test('P10A.2 pre-existing unrelated expired row or any other history forbids enqueue, status and claim without sweep',async t=>{
 const f=fixture(t),cookie=await f.login();f.seed(B);f.expireSeed(B);const before=f.snapshot();
 assert.equal((await f.add(cookie)).status,409);
 assert.equal((await f.view(cookie,A)).status,404);
 assert.equal(await readTask(await f.lease()),null);
 assert.equal((await f.finish(completion({id:A,claim_token:C}))).status,409);
 unchanged(f,before);assert.equal(f.batches(),0);assert.equal(f.sql.prepare('SELECT status FROM jarvis_tasks WHERE id=?').get(B).status,'processando');
});
test('P10A.2 extra history inserted after approved enqueue still blocks all scoped operations',async t=>{
 const f=fixture(t),cookie=await f.login();await readTask(await f.add(cookie),201);f.seed(B,'J01');f.expireSeed(B);
 const before=f.snapshot();
 for(const result of [await f.add(cookie),await f.view(cookie),await f.finish(completion({id:A,claim_token:C}))])
  assert.ok([404,409].includes(result.status));
 assert.equal(await readTask(await f.lease()),null);unchanged(f,before);assert.equal(f.batches(),0);
});
test('P10A.2 happy path exact J02 claim/receipt and identical replay read only, no global expiry',async t=>{
 const f=fixture(t),{cookie,claim}=await claimed(f);
 assert.equal(claim.id,A);assert.equal(claim.payload.case,'J02');assert.equal(claim.status,'processando');
 assert.equal(claim.attempts,1);assert.equal(claim.lease_expires_at-claim.claimed_at,jarvisLimits.leaseMs);
 const visible=await readTask(await f.view(cookie));noPrivate(visible);assert.equal(visible.status,'processando');
 const body=completion(claim),before=f.snapshot();
 const r=await f.finish(body);assert.equal(r.status,200);const receipt=await r.json();
 assert.equal(receipt.ok,true);noPrivate(receipt.task);assert.equal(receipt.task.status,'concluido');
 const after=f.snapshot(),row=after.rows[0];
 assert.equal(after.changes,before.changes+1);assert.equal(row.status,'concluido');
 assert.ok(row.completed_at>=claim.claimed_at&&row.completed_at<Number(f.env.JARVIS_PILOT_EXPIRES_AT));
 assert.equal(row.completed_at,row.updated_at);
 assert.equal(row.completion_fingerprint,createHash('sha256').update(JSON.stringify(validateJarvisComplete(body))).digest('hex'));
 assert.deepEqual(await (await f.finish(body)).json(),receipt);unchanged(f,after);
 const changed=completion(claim,{resposta:JSON.stringify({case:'J02',...responseResult()})});
 assert.equal((await f.finish(changed)).status,409);
 assert.equal(await readTask(await f.lease()),null);
 unchanged(f,after);assert.equal(f.writes.complete,1);assert.equal(f.batches(),0);
});
test('P10A.2 mocked model, error completion, wrong token, cloud, approval and status shortcuts never write',async t=>{
 const f=fixture(t),{claim}=await claimed(f),before=f.snapshot();
 const body=completion(claim);
 const cases=[
  {...body,modelo_usado:'simulated:fixture-qwen3.5:4b-nao-executado',resposta:JSON.stringify({...responseResult(),model_executed:false})},
  {...body,resposta:JSON.stringify({...responseResult(),model_executed:false})},
  {...body,resposta:JSON.stringify({...responseResult(),review_ready:false})},
  {...body,resposta:JSON.stringify({...responseResult(),human_review_required:false})},
  {...body,resposta:JSON.stringify({...responseResult(),cloud_enabled:true})},
  {...body,resposta:JSON.stringify({...responseResult(),approval_granted:true})},
  {...body,resposta:JSON.stringify({...responseResult(),publication_allowed:true})},
  {...body,resposta:JSON.stringify({...responseResult(),execution_allowed:true})},
  {...body,resposta:JSON.stringify({...responseResult(),case:'J01',result:{produto:'Garrafa Sol',preco_centavos:null,estoque:7}})},
  {...body,status:'erro',resposta:null,erro:'MODEL_OUTPUT_INVALID'},
  {...body,modelo_usado:'chatgpt'}, {...body,claim_token:C}, {...body,claim_token:C+'\n'}
 ];
 for(const v of cases){
  const r=await f.finish(v);assert.ok([400,409].includes(r.status));assert.doesNotMatch(await r.text(),/FAKE_ONLY|fixture-admin-password/);unchanged(f,before);
 }
 assert.equal(f.writes.complete,0);assert.equal(f.batches(),0);
});
test('P10A.2 concurrent same-ID enqueue and claim one write each; concurrent identical completions one CAS and read-only reconciliation',async t=>{
 const f=fixture(t),cookie=await f.login(),initial=f.snapshot();
 const adds=await Promise.all(Array.from({length:8},()=>f.add(cookie)));
 assert.equal(adds.filter(r=>r.status===201).length,1);assert.equal(adds.filter(r=>r.status===200).length,7);
 assert.equal(f.snapshot().changes,initial.changes+1);const afterAdd=f.snapshot();
 const claims=await Promise.all((await Promise.all(Array.from({length:8},()=>f.lease()))).map(r=>readTask(r)));
 assert.equal(claims.filter(Boolean).length,1);assert.equal(f.snapshot().changes,afterAdd.changes+1);
 const claim=claims.find(Boolean),before=f.snapshot(),body=completion(claim);
 const results=await Promise.all(Array.from({length:8},()=>f.finish(body)));
 assert.equal(results.filter(r=>r.status===200).length,8);
 assert.equal(f.snapshot().changes,before.changes+1);assert.equal(f.batches(),0);
 for(const r of results){const v=await r.json();assert.equal(v.ok,true);noPrivate(v.task);}
});
test('P10A.2 concurrent divergent completions cannot overwrite or create another receipt',async t=>{
 const f=fixture(t),{claim}=await claimed(f),before=f.snapshot();
 const a=completion(claim),b=completion(claim,{resposta:JSON.stringify({case:'J02',...responseResult()})});
 const results=await Promise.all([f.finish(a),f.finish(b)]);
 assert.deepEqual(results.map(r=>r.status).sort(),[200,409]);
 const after=f.snapshot();assert.equal(after.changes,before.changes+1);assert.equal(f.batches(),0);
});
test('P10A.2 late insertion of unrelated history between candidate SELECT and UPDATE blocks claim and complete',async t=>{
 const f=fixture(t),cookie=await f.login();await readTask(await f.add(cookie),201);
 const before=f.snapshot();f.hook('claim',()=>f.seed(B,'J01'));
 assert.equal(await readTask(await f.lease()),null);
 const after=f.snapshot();assert.equal(after.changes,before.changes+1);assert.deepEqual(after.rows[0],before.rows[0]);
 assert.equal(after.rows[1].status,'pendente');assert.equal(f.batches(),0);
});
test('P10A.2 unrelated expired processing row inserted during completion blocks CAS without expiry',async t=>{
 const f=fixture(t),{claim}=await claimed(f),before=f.snapshot();
 // The singleton index prevents two processing rows. Inject another
 // terminal row from an earlier expired claim instead: no global sweep/write.
 f.hook('complete',()=>{
  f.seed(B,'J01');f.sql.prepare("UPDATE jarvis_tasks SET status='erro',attempts=1,claim_token=?,claimed_at=?,lease_expires_at=?,completed_at=?,updated_at=?,erro=? WHERE id=?")
   .run(C,Date.now()-900,Date.now()-800,Date.now(),Date.now(),'fixture-expired',B);
 });
 assert.equal((await f.finish(completion(claim))).status,409);
 const after=f.snapshot();assert.equal(after.changes,before.changes+2);assert.deepEqual(after.rows[0],before.rows[0]);
 assert.equal(after.rows[1].status,'erro');assert.equal(f.batches(),0);
});
test('P10A.2 stale lease at CAS and changed fixture cannot produce completion',async t=>{
 const f=fixture(t),{claim}=await claimed(f),before=f.snapshot();
 f.hook('complete',()=>{
  f.sql.prepare('UPDATE jarvis_tasks SET lease_expires_at=? WHERE id=?').run(claim.claimed_at+1,A);
 });
 assert.equal((await f.finish(completion(claim))).status,409);
 const after=f.snapshot();assert.equal(after.changes,before.changes+1);
 for(const key of ['status','attempts','modelo_usado','resposta','erro','completion_fingerprint','completed_at','updated_at'])assert.equal(after.rows[0][key],before.rows[0][key]);
 assert.equal(f.batches(),0);
});
test('P10A.2 exact DB deadline race: enqueue expires after prior SELECT, no row created',async t=>{
 const f=fixture(t),cookie=await f.login(),deadline=Date.now()+1200;
 f.env.JARVIS_PILOT_EXPIRES_AT=String(deadline);const before=f.snapshot();
 let reached=false;f.hook('enqueue',async()=>{reached=true;await delayUntil(deadline);});
 assert.equal((await f.add(cookie)).status,409);assert.ok(reached,'write statement not reached');
 unchanged(f,before);assert.equal(f.batches(),0);
});
test('P10A.2 exact DB deadline race: claim expires at write, no status or lease set',async t=>{
 const f=fixture(t),cookie=await f.login(),deadline=Date.now()+1200;
 f.env.JARVIS_PILOT_EXPIRES_AT=String(deadline);
 await readTask(await f.add(cookie),201);const before=f.snapshot();
 let reached=false;f.hook('claim',async()=>{reached=true;await delayUntil(deadline);});
 assert.equal(await readTask(await f.lease()),null);assert.ok(reached,'write statement not reached');
 unchanged(f,before);assert.equal(f.batches(),0);
});
test('P10A.2 exact DB deadline race: completion expires at write, no receipt and no reattempt',async t=>{
 const f=fixture(t),deadline=Date.now()+1500;
 f.env.JARVIS_PILOT_EXPIRES_AT=String(deadline);
 const {claim}=await claimed(f),before=f.snapshot();
 let reached=false;f.hook('complete',async()=>{reached=true;await delayUntil(deadline);});
 const body=completion(claim);
 assert.equal((await f.finish(body)).status,409);assert.ok(reached,'write statement not reached');
 unchanged(f,before);assert.equal(f.batches(),0);
 const touches=f.touches();assert.equal((await f.finish(body)).status,404);
 unchanged(f,before);assert.equal(f.touches(),touches);
});

test('P10A.2 terminal identical retry plus unrelated expired processing row must not expire it',async t=>{
 const f=fixture(t),{claim}=await claimed(f),body=completion(claim);
 assert.equal((await f.finish(body)).status,200);
 f.seed(B,'J01');f.expireSeed(B);const before=f.snapshot();
 assert.equal((await f.finish(body)).status,409);
 assert.equal((await f.finish({...body,claim_token:C})).status,409);
 unchanged(f,before);assert.equal(f.sql.prepare('SELECT status FROM jarvis_tasks WHERE id=?').get(B).status,'processando');assert.equal(f.batches(),0);
});
test('P10A.2 fixture CAS race after prior read cannot complete another case under approved UUID',async t=>{
 const f=fixture(t),{claim}=await claimed(f),before=f.snapshot();
 f.hook('complete',()=>f.sql.prepare('UPDATE jarvis_tasks SET tipo=?,prompt=?,payload=? WHERE id=?')
 .run('j01',j01Prompt,JSON.stringify({case:'J01',schema}),A));
 assert.equal((await f.finish(completion(claim))).status,409);
 const after=f.snapshot();assert.equal(after.changes,before.changes+1);
 for(const key of ['status','attempts','modelo_usado','resposta','erro','completion_fingerprint','completed_at','updated_at'])assert.equal(after.rows[0][key],before.rows[0][key]);
 assert.equal(f.batches(),0);
});

test('P10A.2 corrupted stored fingerprint is not visible as verified receipt or replay',async t=>{
 const f=fixture(t),{claim,cookie}=await claimed(f),body=completion(claim);
 assert.equal((await f.finish(body)).status,200);
 f.sql.prepare('UPDATE jarvis_tasks SET completion_fingerprint=? WHERE id=?').run('d'.repeat(64),A);
 const before=f.snapshot();assert.equal((await f.view(cookie)).status,404);
 assert.equal((await f.finish(body)).status,409);
 unchanged(f,before);assert.equal(f.batches(),0);
});