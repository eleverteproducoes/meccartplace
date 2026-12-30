import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {onRequest as root} from '../functions/_middleware.js';
import {onRequest as apiNext} from '../functions/api/jarvis/next.js';
import {jarvisLimits} from '../lib/jarvis-tasks.js';

const PREVIEW='https://feature-control-theme.meccartplace.pages.dev';
const PROD='https://meccartplace.pages.dev';
const TOKEN='FAKE_ONLY_P10A1_0123456789abcdefghijklmnopqrstuvwxyz';
const A='aaaaaaaa-1111-4111-8111-111111111111',B='bbbbbbbb-2222-4222-8222-222222222222',C='cccccccc-3333-4333-8333-333333333333';
const nextPath='/api/jarvis/next';
const scoped=id=>nextPath+'?expected_task_id='+id;
const pilot=id=>({JARVIS_PILOT_RESTRICTED:'1',JARVIS_PILOT_TASK_ID:id});
const schema='jarvis.dry_run.v1';
const migration=readFileSync('migrations/jarvis_tasks.sql','utf8');
const cases={
 J01:{tipo:'j01',prompt:'DRY_RUN FICTICIO J01: Garrafa Sol, estoque 7, preco nao informado.'},
 J02:{tipo:'j02',prompt:'DRY_RUN FICTICIO J02: evento 05/06 as 08:30, formato e ano desconhecidos.'}
};
function fixture(t){
 const sql=new DatabaseSync(':memory:');t.after(()=>sql.close());sql.exec(migration);
 let touches=0,scopedUpdates=0,batches=0,hook=null;
 const now=Date.now();
 class St{
  constructor(q,a=[]){this.q=q;this.a=a}
  bind(...a){return new St(this.q,a)}
  async first(){
   if(/^\s*UPDATE jarvis_tasks SET status='processando'/.test(this.q)){
    scopedUpdates++;
    if(hook){const f=hook;hook=null;f();}
   }
   return sql.prepare(this.q).get(...this.a)??null;
  }
  async all(){return {results:sql.prepare(this.q).all(...this.a)};}
 }
 const db={prepare(q){touches++;return new St(q)},async batch(stmts){
  batches++;sql.exec('BEGIN');
  try{
   const results=stmts.map(s=>{
    const st=sql.prepare(s.q);
    return /RETURNING\b|^\s*SELECT\b/i.test(s.q)?{results:st.all(...s.a)}:{meta:{changes:Number(st.run(...s.a).changes)}};
   });
   sql.exec('COMMIT');return results;
  }catch(e){sql.exec('ROLLBACK');throw e;}
 }};
 const env={TRAFFIC_DB:db,JARVIS_TOKEN:TOKEN,JARVIS_ENABLED:'1',MELI_OAUTH_ORIGIN:PREVIEW};
 function seed(id,caseId='J02',stamp=now-10000){
  const c=cases[caseId];
  sql.prepare('INSERT INTO jarvis_tasks(id,tipo,prompt,payload,rota_solicitada,external_confirmed,actor,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?)')
    .run(id,c.tipo,c.prompt,JSON.stringify({case:caseId,schema}),'local',0,'admin-session:'+'a'.repeat(64),stamp,stamp);
 }
 function processing(id,{expired=false}={}){
  const claim=now-8000,end=expired?now-1000:now+900000;
  sql.prepare("UPDATE jarvis_tasks SET status='processando',attempts=1,claim_token=?,claimed_at=?,lease_expires_at=?,updated_at=? WHERE id=?")
    .run(crypto.randomUUID(),claim,end,claim,id);
 }
 function snapshot(){return {rows:sql.prepare('SELECT * FROM jarvis_tasks ORDER BY id').all(),changes:sql.prepare('SELECT total_changes() n').get().n};}
 async function call(path=nextPath,{override={},base=PREVIEW,auth=true,headers={}}={}){
  const h=new Headers(headers);if(auth)h.set('Authorization','Bearer '+TOKEN);
  const request=new Request(base+path,{method:'GET',headers:h});
  const context={request,env:{...env,...override},data:{}};
  return root({...context,next:()=>apiNext(context)});
 }
 return {sql,now,seed,processing,snapshot,call,touches:()=>touches,scopedUpdates:()=>scopedUpdates,batches:()=>batches,beforeUpdate:f=>hook=f};
}
const task=async r=>{assert.equal(r.status,200);return (await r.json()).task;};
const assertNoWrites=(f,before)=>assert.deepEqual(f.snapshot(),before);
async function idle(f,path,opts={}){
 const before=f.snapshot();
 assert.equal(await task(await f.call(path,opts)),null);
 assertNoWrites(f,before);
}
test('P10A.1 expected head claims exactly once using one atomic update, no legacy expiry batch',async t=>{
 const f=fixture(t);f.seed(A);f.seed(B,'J01',f.now-9000);
 const before=f.snapshot();
 const claim=await task(await f.call(scoped(A)));
 assert.equal(claim.id,A);assert.equal(claim.payload.case,'J02');assert.equal(claim.status,'processando');
 assert.equal(claim.attempts,1);assert.ok(claim.claim_token);
 assert.equal(claim.lease_expires_at-claim.claimed_at,jarvisLimits.leaseMs);
 assert.equal(f.snapshot().changes,before.changes+1);
 assert.deepEqual(f.snapshot().rows[1],before.rows[1]);
 assert.equal(f.scopedUpdates(),1);assert.equal(f.batches(),0);
 await idle(f,scoped(A));await idle(f,scoped(B));assert.equal(f.batches(),0);
});
test('P10A.1 mismatched FIFO head, missing UUID, and empty queue leave every row byte unchanged',async t=>{
 const f=fixture(t);
 await idle(f,scoped(A));
 f.seed(A,'J01');f.seed(B,'J02',f.now-9000);
 await idle(f,scoped(B));await idle(f,scoped(C));
 assert.equal(f.batches(),0);assert.equal(f.scopedUpdates(),1);
});
test('P10A.1 head ordering with tied creation timestamps cannot skip smaller UUID',async t=>{
 const f=fixture(t);f.seed(B);f.seed(A);
 await idle(f,scoped(B));
 assert.equal((await task(await f.call(scoped(A)))).id,A);
});
test('P10A.1 already processing expected ID and any active processing row block scoped claim with zero writes',async t=>{
 const f=fixture(t);f.seed(A);f.processing(A);f.seed(B,'J02',f.now-9000);
 await idle(f,scoped(A));await idle(f,scoped(B));await idle(f,scoped(C));
 assert.equal(f.batches(),0);
});
test('P10A.1 expired expected claim and unrelated expired processing row are never swept by scoped poll',async t=>{
 const f=fixture(t);f.seed(A);f.processing(A,{expired:true});f.seed(B,'J02',f.now-9000);
 assert.ok(f.sql.prepare('SELECT lease_expires_at FROM jarvis_tasks WHERE id=?').get(A).lease_expires_at<Date.now());
 for(const id of [A,B,C]){
  await idle(f,scoped(id));
 }
 // Restricted mode has exactly the same no-maintenance semantics.
 await idle(f,scoped(B),{override:pilot(B)});
 assert.equal(f.batches(),0);
 assert.equal(f.sql.prepare('SELECT status FROM jarvis_tasks WHERE id=?').get(A).status,'processando');
});
test('P10A.1 terminal, invalid fixture, and future pending records are not claimable',async t=>{
 const f=fixture(t);f.seed(A);f.processing(A,{expired:true});
 f.sql.prepare("UPDATE jarvis_tasks SET status='erro',erro=?,completed_at=?,updated_at=? WHERE id=?")
  .run('fixture-terminal',f.now,f.now,A);
 await idle(f,scoped(A));
 f.seed(B,'J02',f.now+60000);await idle(f,scoped(B));
 f.sql.prepare('UPDATE jarvis_tasks SET prompt=? WHERE id=?').run('legacy incompatible',B);
 await idle(f,scoped(B));
 assert.equal(f.batches(),0);
});
test('P10A.1 only canonical raw expected_task_id accepted; malformed query fails before DB',async t=>{
 const f=fixture(t);f.seed(A);const before=f.snapshot(),touches=f.touches();
 const malformed=[
  '?','?expected_task_id','?expected_task_id=','?expected_task_id=wrong',
  '?expected_task_id='+A+'&expected_task_id='+A,
  '?expected_task_id='+A+'&unexpected=1','?unexpected=1',
  '?expected_task_id='+A+'&','?expected_task_id='+A+'=',
  '?expected_task_id='+A.toUpperCase(),'?expected_task_id='+A+'%0A',
  '?%65xpected_task_id='+A,'?expected_task_id=%61'+A.slice(1),
  '?expected_task_id='+A+'+','?expected_task_id='+A+'%00',
  '?expected_task_id='+A+';expected_task_id='+B,
  '?expected_task_id='+B+'#not-allowed'
 ];
 for(const query of malformed){
  const resp=await f.call(nextPath+query);
  assert.equal(resp.status,400,query);assertNoWrites(f,before);
 }
 assert.equal(f.touches(),touches);
});
test('P10A.1 restricted mode demands exact server-configured UUID and rejects missing or different query before DB',async t=>{
 const f=fixture(t);f.seed(A);f.seed(B,'J02',f.now-9000);const before=f.snapshot(),touches=f.touches();
 assert.equal((await f.call(nextPath,{override:pilot(A)})).status,400);
 assert.equal((await f.call(scoped(B),{override:pilot(A)})).status,403);
 assertNoWrites(f,before);assert.equal(f.touches(),touches);
 const claim=await task(await f.call(scoped(A),{override:pilot(A)}));assert.equal(claim.id,A);
 await idle(f,scoped(A),{override:pilot(A)});assert.equal(f.batches(),0);
});
test('P10A.1 invalid restricted flag or missing/invalid/stale configured UUID fail closed before DB',async t=>{
 const f=fixture(t);f.seed(A);const before=f.snapshot(),touches=f.touches();
 for(const override of [
  {JARVIS_PILOT_RESTRICTED:'true'},{JARVIS_PILOT_RESTRICTED:'false'},
  {JARVIS_PILOT_RESTRICTED:true},{JARVIS_PILOT_RESTRICTED:1},{JARVIS_PILOT_RESTRICTED:null},
  {JARVIS_PILOT_RESTRICTED:'1'},{JARVIS_PILOT_RESTRICTED:'1',JARVIS_PILOT_TASK_ID:'wrong'},
  {JARVIS_PILOT_RESTRICTED:'1',JARVIS_PILOT_TASK_ID:A+'\n'},
  {JARVIS_PILOT_TASK_ID:A},{JARVIS_PILOT_RESTRICTED:'0',JARVIS_PILOT_TASK_ID:A}
 ]){
  for(const path of [nextPath,scoped(A)])assert.equal((await f.call(path,{override})).status,503);
  assertNoWrites(f,before);
 }
 assert.equal(f.touches(),touches);
});
test('P10A.1 restricted exact ID still requires J02 plus FIFO head; no legacy fallback',async t=>{
 const f=fixture(t);f.seed(A,'J01');f.seed(B,'J02',f.now-9000);
 await idle(f,scoped(A),{override:pilot(A)});
 await idle(f,scoped(B),{override:pilot(B)});
 assert.equal(f.batches(),0);
 // Outside restricted mode, the optional scoped contract retains existing fixtures.
 assert.equal((await task(await f.call(scoped(A)))).payload.case,'J01');
});
test('P10A.1 legacy poll preserved only outside restricted mode, including old expiry sweep',async t=>{
 const f=fixture(t);f.seed(A);f.processing(A,{expired:true});f.seed(B,'J01',f.now-9000);
 await idle(f,scoped(B));
 const before=f.snapshot();assert.equal(await task(await f.call(nextPath)),null);
 assert.equal(f.snapshot().changes,before.changes+1);
 assert.equal(f.sql.prepare('SELECT status FROM jarvis_tasks WHERE id=?').get(A).status,'erro');
 const claim=await task(await f.call(nextPath,{override:{JARVIS_PILOT_RESTRICTED:'0'}}));
 assert.equal(claim.id,B);assert.equal(f.batches(),2);
});
test('P10A.1 auth, origin, OFF and production denial still precede DB despite the scoped query',async t=>{
 const f=fixture(t);f.seed(A);const before=f.snapshot(),touches=f.touches();
 assert.equal((await f.call(scoped(A),{auth:false,override:pilot(A)})).status,401);
 assert.equal((await f.call(scoped(A),{headers:{Origin:PREVIEW},override:pilot(A)})).status,403);
 assert.equal((await f.call(scoped(A),{override:{...pilot(A),JARVIS_ENABLED:'0'}})).status,404);
 assert.equal((await f.call(scoped(A),{base:PROD,override:pilot(A)})).status,404);
 assertNoWrites(f,before);assert.equal(f.touches(),touches);
});
test('P10A.1 concurrent duplicate expected claims: only one exact lease; other rows untouched',async t=>{
 const f=fixture(t);f.seed(A);f.seed(B,'J01',f.now-9000);
 const before=f.snapshot();
 const calls=await Promise.all(Array.from({length:12},()=>f.call(scoped(A),{override:pilot(A)})));
 const results=await Promise.all(calls.map(task)),claims=results.filter(Boolean);
 assert.equal(claims.length,1);assert.equal(claims[0].id,A);
 assert.equal(f.snapshot().changes,before.changes+1);
 assert.deepEqual(f.snapshot().rows[1],before.rows[1]);assert.equal(f.batches(),0);
});
test('P10A.1 concurrent requests for distinct IDs cannot skip or lease two tasks',async t=>{
 const f=fixture(t);f.seed(A);f.seed(B,'J02',f.now-9000);const before=f.snapshot();
 const results=await Promise.all((await Promise.all([f.call(scoped(B)),f.call(scoped(A)),f.call(scoped(B))])).map(task));
 assert.deepEqual(results.filter(Boolean).map(x=>x.id),[A]);assert.equal(f.snapshot().changes,before.changes+1);
 assert.equal(f.batches(),0);assert.deepEqual(f.snapshot().rows[1],before.rows[1]);
});
test('P10A.1 race: insertion of earlier head after candidate SELECT prevents scoped UPDATE',async t=>{
 const f=fixture(t);f.seed(B);const before=f.snapshot();
 f.beforeUpdate(()=>f.seed(A,'J01',f.now-20000));
 assert.equal(await task(await f.call(scoped(B),{override:pilot(B)})),null);
 const after=f.snapshot();assert.equal(after.changes,before.changes+1,'only injected insert, no claim');
 assert.deepEqual(after.rows[1],before.rows[0]);assert.equal(after.rows[0].status,'pendente');
 assert.equal(f.batches(),0);
});
test('P10A.1 race: exact fixture changed after SELECT must not be claimed, even same ID/head',async t=>{
 const f=fixture(t);f.seed(A);const before=f.snapshot();
 f.beforeUpdate(()=>{
  const c=cases.J01;
  f.sql.prepare('UPDATE jarvis_tasks SET tipo=?,prompt=?,payload=? WHERE id=?').run(c.tipo,c.prompt,JSON.stringify({case:'J01',schema}),A);
 });
 assert.equal(await task(await f.call(scoped(A),{override:pilot(A)})),null);
 assert.equal(f.snapshot().changes,before.changes+1,'only injected change, no claim');
 const row=f.snapshot().rows[0];
 for(const k of ['status','attempts','claimed_at','lease_expires_at','claim_token','updated_at'])assert.equal(row[k],before.rows[0][k]);
 assert.equal(f.batches(),0);
});
test('P10A.1 race: another worker leases an earlier row after candidate SELECT, no scoped expiry or lease',async t=>{
 const f=fixture(t);f.seed(B);const before=f.snapshot();
 f.beforeUpdate(()=>{f.seed(A,'J01',f.now-20000);f.processing(A,{expired:true});});
 assert.equal(await task(await f.call(scoped(B),{override:pilot(B)})),null);
 const after=f.snapshot();assert.equal(after.changes,before.changes+2,'only injected insert and external lease');
 assert.deepEqual(after.rows[1],before.rows[0]);assert.equal(after.rows[0].status,'processando');
 assert.equal(f.batches(),0);
});

test('P10A.1 actual Python transport target selects exact J02 through local handler and SQLite',async t=>{
 const {spawnSync}=await import('node:child_process');
 const f=fixture(t);f.seed(A);f.seed(B,'J01',f.now-9000);
 const python='C:\\IA\\ComfyUI_windows_portable\\python_embeded\\python.exe';
 const program=String.raw`
import sys
from pathlib import Path
sys.dont_write_bytecode=True
sys.path.insert(0,str(Path.cwd()/"jarvis-v3"))
from preview_transport import request,PREVIEW,_FAKE_TOKEN,NEXT
print(request(PREVIEW,_FAKE_TOKEN,'GET',NEXT,expected_id=sys.argv[1]).target)
`;
 const env=Object.fromEntries(['SYSTEMROOT','WINDIR','SYSTEMDRIVE'].filter(k=>process.env[k]).map(k=>[k,process.env[k]]));
 const result=spawnSync(python,['-B','-c',program,A],{encoding:'utf8',env,timeout:15000,windowsHide:true,maxBuffer:65536});
 assert.equal(result.status,0,'offline transport target process failed');
 assert.equal(result.stdout.trim(),scoped(A));assert.equal(result.stderr,'');
 const claim=await task(await f.call(result.stdout.trim(),{override:pilot(A)}));
 assert.equal(claim.id,A);assert.equal(claim.payload.case,'J02');assert.equal(f.batches(),0);
});
