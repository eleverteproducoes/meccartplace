import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {createHash} from 'node:crypto';
import {execFileSync,spawnSync} from 'node:child_process';
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,existsSync,rmSync} from 'node:fs';
import {join,dirname,relative,resolve,isAbsolute} from 'node:path';
import {tmpdir} from 'node:os';
import {preview,stagePreview} from '../scripts/stage-preview.mjs';
import {jarvisPilotSourceBranch as BRANCH,jarvisSourceBranch,validateApproval,validatePreviewRelease,validateJarvisOff,
 validatePilotCleanupHistory,pilotCleanupHealthSQL,runPreviewCheck,rolloutManifest,rolloutSchemaSQL,rolloutMigrations,quietMs,workerName,jarvisMigrationSHA} from '../scripts/preflight-preview.mjs';
import {ensureTeam} from '../lib/ai-team.js';
import {ensureErp} from '../lib/erp.js';
import {ensureAffiliateReleaseLinks} from '../lib/affiliate-link-guard.js';

const P='11111111-1111-4111-8111-111111111111',V='22222222-2222-4222-8222-222222222222',NEW='33333333-3333-4333-8333-333333333333';
const TASK='99999999-9999-4999-8999-999999999999',CLAIM='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',ACTOR='admin-session:'+'b'.repeat(64);
const SHA='a'.repeat(40),PSHA='b'.repeat(40),VSHA='c'.repeat(40);
const DEP='55555555-5555-4555-8555-555555555555',VER='66666666-6666-4666-8666-666666666666';
const NOW=1800000000000,DEADLINE=String(NOW-1000),CREATED=NOW-20000,CLAIMED=NOW-10000,COMPLETED=NOW-5000;
const PAYLOAD=JSON.stringify({case:'J02',schema:'jarvis.dry_run.v1'}),PROMPT='DRY_RUN FICTICIO J02: evento 05/06 as 08:30, formato e ano desconhecidos.';
const output={schema:'jarvis.dry_run.v1',case:'J02',review_ready:true,human_review_required:true,model_executed:true,cloud_enabled:false,execution_allowed:false,approval_granted:false,publication_allowed:false,result:{data_original:'05/06',data_iso:null,horario:'08:30'}};
const RESPONSE=JSON.stringify(output);
const FINGERPRINT=createHash('sha256').update(JSON.stringify({id:TASK,claim_token:CLAIM,status:'concluido',modelo_usado:'qwen3.5:4b',resposta:RESPONSE,erro:null})).digest('hex');
const txt=value=>({type:'plain_text',value});
const OFF={JARVIS_ENABLED:txt('0'),JARVIS_PILOT_RESTRICTED:txt('0')};
const expired=()=>({...structuredClone(OFF),JARVIS_PILOT_RESTRICTED:txt('1'),JARVIS_PILOT_TASK_ID:txt(TASK),JARVIS_PILOT_EXPIRES_AT:txt(DEADLINE),JARVIS_TOKEN:{type:'secret_text',value:'fixture-secret-must-not-leak'}});
const api=result=>({success:true,result});
function deployment(id,environment,branch,commit,aliases=[],env_vars=structuredClone(OFF)){
 return {id,environment,project_name:preview.project,uses_functions:true,is_skipped:false,latest_stage:{name:'deploy',status:'success'},deployment_trigger:{metadata:{branch,commit_hash:commit,commit_dirty:false}},aliases,env_vars};
}
function fixture(phase='pre',{cleanup=false,oldAlias=structuredClone(OFF)}={}){
 const post=phase==='post',production=deployment(P,'production','main',PSHA);
 const current=deployment(post?NEW:V,'preview',preview.deployBranch,post?SHA:VSHA,[preview.alias],oldAlias);
 const project={name:preview.project,subdomain:'meccartplace.pages.dev',production_branch:'main',source:{type:'github',config:{owner:'eleverteproducoes',repo_name:'meccartplace',production_branch:'main',production_deployments_enabled:false,preview_deployment_setting:'none'}},build_config:{destination_dir:'public'},deployment_configs:{preview:{d1_databases:{TRAFFIC_DB:{id:preview.databaseId}},env_vars:structuredClone(OFF)},production:{d1_databases:{TRAFFIC_DB:{id:preview.productionDatabaseId}}}},canonical_deployment:production};
 return {phase,sourceBranch:BRANCH,commit:SHA,productionDeploymentId:P,previewDeploymentId:V,productionCommit:PSHA,previewCommit:VSHA,
  ...(cleanup?{cleanup:true,cleanupTaskId:TASK,cleanupFingerprint:FINGERPRINT,cleanupExpiresAt:DEADLINE}:{}),
  project:api(project),deployments:api([current]),now:NOW};
}
function scratch(t,prefix){
 const base=resolve(tmpdir()),dir=mkdtempSync(join(base,prefix));
 t.after(()=>{const rel=relative(base,resolve(dir));assert.ok(rel.startsWith(prefix)&&!isAbsolute(rel)&&!rel.includes('..'));rmSync(dir,{recursive:true,force:true});});
 return dir;
}
test('P10A2 stage explicitly local-only and requires exact new source branch/full SHA; no private blobs',t=>{
 assert.equal(preview.sourceBranches.includes(BRANCH),false);
 assert.deepEqual(preview.localOnlySourceBranches,[jarvisSourceBranch,BRANCH]);
 const base=scratch(t,'mc-jarvis-p10a2-stage-'),repo=join(base,'repo'),out=join(base,'stage');
 mkdirSync(repo);const git=(...args)=>execFileSync('git',args,{cwd:repo,stdio:['ignore','pipe','pipe']}).toString().trim();
 const put=(file,content='fixture')=>{const p=join(repo,file);mkdirSync(dirname(p),{recursive:true});writeFileSync(p,content);};
 const jarvisFiles=['functions/admin/jarvis/enqueue.js','functions/admin/jarvis/status.js','functions/api/jarvis/enqueue.js','functions/api/jarvis/status.js','functions/api/jarvis/next.js','functions/api/jarvis/complete.js','lib/jarvis-http.js','lib/jarvis-policy.js','lib/jarvis-tasks.js'];
 const excluded=['migrations/jarvis_tasks.sql','jarvis-v3/preview_transport.py','jarvis-v3/test_preview_transport.py','tests/jarvis-p10a2-gate.test.mjs','scripts/preflight-preview.mjs','assets/raw.mp4','assets/private/token.js'];
 git('init','-q','-b',BRANCH);git('config','user.email','test@example.invalid');git('config','user.name','Test');
 for(const path of ['index.html','privacidade.html','termos.html','robots.txt','sitemap.xml','_headers','functions/index.js','functions/_middleware.js','functions/admin/_middleware.js',...jarvisFiles,...excluded])put(path);
 put('_routes.json',JSON.stringify({version:1,include:['/*'],exclude:['/assets/*','/robots.txt']}));
 put('wrangler.toml',['name = "meccartplace"','pages_build_output_dir = "."','compatibility_date = "2026-12-10"','[[env.production.d1_databases]]','database_id = "'+preview.productionDatabaseId+'"','binding = "TRAFFIC_DB"','database_name = "'+preview.productionDatabase+'"','[[env.preview.d1_databases]]','database_id = "'+preview.databaseId+'"','binding = "TRAFFIC_DB"','database_name = "'+preview.database+'"'].join('\n'));
 git('add','-A');git('commit','-qm','fixture');const revision=git('rev-parse','HEAD');
 for(const args of [{sourceBranch:BRANCH,revision:'HEAD'},{revision},{sourceBranch:BRANCH.toUpperCase(),revision},{sourceBranch:BRANCH,revision:'f'.repeat(40)}])
  assert.throws(()=>stagePreview({repo,out,...args}));
 assert.equal(existsSync(out),false);
 const m=stagePreview({repo,out,revision,sourceBranch:BRANCH});assert.equal(m.localValidationOnly,true);assert.equal(m.commit,revision);assert.equal(m.databaseId,preview.databaseId);
 for(const file of jarvisFiles){assert.ok(existsSync(join(out,file)));assert.ok(!existsSync(join(out,'public',file)));}
 for(const file of excluded){assert.ok(!existsSync(join(out,file)));assert.ok(!existsSync(join(out,'public',file)));}
 assert.ok(!readFileSync(join(out,'wrangler.toml'),'utf8').includes(preview.productionDatabaseId));
});
test('P10A2 approval binds exact source/full SHA and both deployment IDs and previous SHAs; pre-migration stays P8 only',()=>{
 const good=fixture();assert.equal(validatePreviewRelease(good).current.commit,VSHA);
 for(const change of [x=>x.sourceBranch=BRANCH.toUpperCase(),x=>x.sourceBranch=BRANCH+'-extra',x=>x.phase='pre-migration',x=>delete x.productionCommit,x=>delete x.previewCommit,x=>x.previewCommit=SHA,x=>x.productionCommit='f'.repeat(40),x=>x.previewCommit='e'.repeat(40),x=>x.productionDeploymentId=V,x=>x.commit='abc',x=>x.cleanup=true,x=>x.cleanupFingerprint=FINGERPRINT]){
  const bad=fixture();change(bad);assert.throws(()=>validatePreviewRelease(bad),undefined,String(change));
 }
 for(const change of [x=>delete x.cleanupTaskId,x=>x.cleanupFingerprint='f'.repeat(63),x=>x.cleanupExpiresAt=Number(DEADLINE),x=>x.cleanupTaskId=TASK.toUpperCase()+'x',x=>x.cleanup=false,x=>x.sourceBranch=jarvisSourceBranch]){
  const bad=fixture('pre',{cleanup:true});change(bad);assert.throws(()=>validateApproval(bad),undefined,String(change));
 }
 assert.ok(rolloutManifest(BRANCH).has('jarvis_tasks'));assert.equal(jarvisMigrationSHA,'bb84ffde530b9ce1289326c16917ef2f39bf34b003284390e02c9f55372b5c6e');
});
test('P10A2 OFF metadata proof rejects missing, malformed or active project/deployed pilot; no secret echo',()=>{
 const good=fixture(),res=validatePreviewRelease(good);
 assert.deepEqual(res.jarvis.project,{flag:'OFF',enabled:'0',localDev:'absent',pilotRestricted:'0',pilotTaskId:'absent',pilotExpiresAt:'absent',token:'absent'});
 assert.equal(validateJarvisOff({env_vars:{}},true).pilotRestricted,'absent');
 const changes=[
  x=>x.JARVIS_PILOT_RESTRICTED=txt('1'),x=>x.JARVIS_PILOT_RESTRICTED=txt(0),x=>x.JARVIS_PILOT_RESTRICTED={type:'secret_text',value:'fixture-secret'},
  x=>x.JARVIS_PILOT_TASK_ID=txt(''),x=>x.JARVIS_PILOT_EXPIRES_AT=txt('0'),x=>x.JARVIS_TOKEN={type:'secret_text',value:'fixture-secret'},
  x=>x.JARVIS_ENABLED=txt('1'),x=>x.JARVIS_LOCAL_DEV=txt('1')
 ];
 for(const set of [x=>x.project.result.deployment_configs.preview,x=>x.deployments.result[0]]){
  for(const mutate of changes){const bad=fixture();mutate(set(bad).env_vars);assert.throws(()=>validatePreviewRelease(bad),e=>!e.message.includes('fixture-secret'));}
  for(const value of [undefined,null,[],false]){const bad=fixture();set(bad).env_vars=value;assert.throws(()=>validatePreviewRelease(bad));}
 }
});
test('P10A2 explicit cleanup accepts strictly OFF alias or exact expired prior alias; never active, project active, wrong task or non-OFF post',()=>{
 const good=fixture('pre',{cleanup:true,oldAlias:expired()}),result=validatePreviewRelease(good);
 assert.equal(result.jarvis.deployed.flag,'EXPIRED_PILOT');assert.equal(result.jarvis.deployed.token,'sealed');assert.doesNotMatch(JSON.stringify(result),/fixture-secret/);
 assert.equal(validatePreviewRelease(fixture('pre',{cleanup:true})).jarvis.deployed.flag,'OFF');
 assert.equal(validatePreviewRelease(fixture('post',{cleanup:true})).jarvis.deployed.flag,'OFF');
 for(const change of [x=>x.now=Number(DEADLINE)-1,x=>x.deployments.result[0].env_vars.JARVIS_PILOT_TASK_ID=txt(NEW),x=>x.deployments.result[0].env_vars.JARVIS_PILOT_EXPIRES_AT=txt(String(NOW+10000)),x=>x.deployments.result[0].env_vars.JARVIS_TOKEN=txt('fixture-secret'),x=>x.deployments.result[0].env_vars.JARVIS_ENABLED=txt('1'),x=>x.project.result.deployment_configs.preview.env_vars=expired()]){
  const bad=fixture('pre',{cleanup:true,oldAlias:expired()});change(bad);assert.throws(()=>validatePreviewRelease(bad),e=>!e.message.includes('fixture-secret'));
 }
 assert.throws(()=>validatePreviewRelease(fixture('pre',{oldAlias:expired()})));
 assert.throws(()=>validatePreviewRelease(fixture('post',{cleanup:true,oldAlias:expired()})));
 const same=fixture('pre',{cleanup:true,oldAlias:expired()});same.previewCommit=SHA;same.deployments.result[0].deployment_trigger.metadata.commit_hash=SHA;
 assert.equal(validatePreviewRelease(same).jarvis.deployed.flag,'EXPIRED_PILOT');
 same.deployments.result[0].env_vars=structuredClone(OFF);assert.throws(()=>validatePreviewRelease(same),/SHA ja presente/);

});
async function schemaFixture(t){
 const sql=new DatabaseSync(':memory:');t.after(()=>sql.close());
 class St{constructor(q,a=[]){this.q=q;this.a=a}bind(...a){return new St(this.q,a)}async first(){return sql.prepare(this.q).get(...this.a)??null}async all(){return {results:sql.prepare(this.q).all(...this.a)}}async run(){return {meta:{changes:Number(sql.prepare(this.q).run(...this.a).changes)}}}}
 const db={prepare:q=>new St(q),async batch(rows){sql.exec('BEGIN');try{const out=[];for(const r of rows)out.push(/^\s*SELECT\b/i.test(r.q)?await r.all():await r.run());sql.exec('COMMIT');return out}catch(e){sql.exec('ROLLBACK');throw e}}};
 sql.exec(readFileSync('infra/001-foundation.sql','utf8'));await ensureTeam(db);await ensureErp(db);await ensureAffiliateReleaseLinks(db);
 for(const file of rolloutMigrations)sql.exec(readFileSync('infra/'+file,'utf8'));
 sql.exec(readFileSync('migrations/jarvis_tasks.sql','utf8'));
 sql.exec("CREATE TABLE IF NOT EXISTS job_heartbeat (id INTEGER PRIMARY KEY CHECK(id=1), checked INTEGER NOT NULL); CREATE TABLE IF NOT EXISTS job_rules (job TEXT PRIMARY KEY, enabled INTEGER NOT NULL, interval_minutes INTEGER NOT NULL, last_started INTEGER NOT NULL DEFAULT 0, last_finished INTEGER NOT NULL DEFAULT 0, lock_until INTEGER NOT NULL DEFAULT 0, status TEXT NOT NULL DEFAULT 'pending', detail TEXT NOT NULL DEFAULT '')");
 return sql;
}
function insertReceipt(sql){
 sql.prepare("INSERT INTO jarvis_tasks(id,tipo,prompt,payload,rota_solicitada,external_confirmed,actor,status,modelo_usado,resposta,erro,created_at,updated_at,claimed_at,lease_expires_at,completed_at,attempts,claim_token,completion_fingerprint) VALUES(?,?,?,?,'local',0,?,'concluido','qwen3.5:4b',?,NULL,?,?,?,?,?,1,?,?)")
 .run(TASK,'j02',PROMPT,PAYLOAD,ACTOR,RESPONSE,CREATED,COMPLETED,CLAIMED,CLAIMED+900000,COMPLETED,CLAIM,FINGERPRINT);
}
function readHistory(sql){return sql.prepare(pilotCleanupHealthSQL).get().jarvisReceipt;}
test('P10A2 cleanup uses actual SQLite read-only sanitized receipt; exact J02 and fingerprint, lease and deadline invariants',async t=>{
 const sql=await schemaFixture(t);insertReceipt(sql);
 const before=sql.prepare('SELECT * FROM jarvis_tasks').all(),raw=readHistory(sql);
 const valid=(r=raw,count=1,id=TASK,digest=FINGERPRINT,deadline=DEADLINE,clock=NOW)=>validatePilotCleanupHistory(r,count,clock,id,digest,deadline);
 const proof=valid();assert.equal(proof.completionFingerprint,FINGERPRINT);assert.equal(proof.expiresAt,DEADLINE);assert.match(proof.rowFingerprint,/^[a-f0-9]{64}$/);
 assert.doesNotMatch(raw,new RegExp(CLAIM+'|'+ACTOR));assert.doesNotMatch(JSON.stringify(proof),new RegExp(CLAIM+'|'+ACTOR+'|'+PROMPT));
 for(const args of [[raw,0],[raw,2],[raw,1,NEW],[raw,1,TASK,'f'.repeat(64)],[raw,1,TASK,FINGERPRINT,String(NOW+1)],[raw,1,TASK,FINGERPRINT,String(COMPLETED)]]){
  assert.throws(()=>valid(...args),/Recibo Jarvis/);
 }
 const changes=[
  x=>x.tipo='j01',x=>x.prompt+='!',x=>x.payload='{}',x=>x.rota_solicitada='cloud',x=>x.external_confirmed=1,
  x=>x.status='erro',x=>x.modelo_usado='simulated:fixture-qwen3.5:4b-nao-executado',x=>x.attempts=0,x=>x.attempts='1',
  x=>x.erro='ERR',x=>x.actor_valid=0,x=>x.claim_valid=0,x=>x.completed_at=x.lease_expires_at,x=>x.updated_at=x.completed_at+1,
  x=>x.created_at=x.claimed_at+1,x=>x.lease_expires_at++,x=>x.completed_at=x.claimed_at-1,x=>x.completion_fingerprint='f'.repeat(64),
  x=>x.resposta=JSON.stringify({...output,model_executed:false}),x=>x.resposta=JSON.stringify({...output,cloud_enabled:true}),
  x=>x.resposta=JSON.stringify({...output,review_ready:false}),x=>x.resposta=JSON.stringify({...output,approval_granted:true}),
  x=>x.resposta=JSON.stringify({...output,execution_allowed:true}),x=>x.resposta=JSON.stringify({...output,publication_allowed:true}),
  x=>x.resposta=JSON.stringify({...output,human_review_required:false}),x=>x.resposta=JSON.stringify({...output,result:{...output.result,data_iso:'inventada'}}),
  x=>x.resposta=JSON.stringify({...output,extra:1}),x=>x.resposta=RESPONSE.replace('"case":"J02"','"case":"J01","case":"J02"'),x=>x.private='not-allowed'
 ];
 for(const change of changes){const r=JSON.parse(raw);change(r);assert.throws(()=>valid(JSON.stringify(r)),/Recibo Jarvis/,String(change));}
 assert.deepEqual(sql.prepare('SELECT * FROM jarvis_tasks').all(),before);
});
function transport(sql,input,{alter=()=>{}}={}){
 let now=NOW,round=0;const calls=[],waits=[];const manifest=rolloutManifest(BRANCH);
 const state=()=>{
  const s=structuredClone(input),worker={deployments:[{id:DEP,versions:[{version_id:VER,percentage:100}]}]},
   version={id:VER,resources:{bindings:[{name:'TRAFFIC_DB',type:'d1',database_id:preview.databaseId}],script:{handlers:['scheduled']}}},
   schedules={schedules:[]},database={uuid:preview.databaseId,name:preview.database},meta={changed_db:false,changes:0,rows_written:0,served_by_primary:true};
  const r={s,worker,version,schedules,database,meta};alter(r,round);return r;
 };
 const fetcher=async(url,opt)=>{
  const u=new URL(url),p=u.pathname,r=state();calls.push({url,opt});
  if(p.endsWith('/pages/projects/meccartplace'))return Response.json(r.s.project);
  if(p.endsWith('/pages/projects/meccartplace/deployments'))return Response.json({...r.s.deployments,result_info:{page:1,per_page:25,count:1,total_count:1,total_pages:1}});
  if(p.endsWith('/workers/scripts/'+workerName+'/schedules'))return Response.json(api(r.schedules));
  if(p.endsWith('/workers/scripts/'+workerName+'/deployments'))return Response.json(api(r.worker));
  if(p.includes('/workers/scripts/'+workerName+'/versions/'))return Response.json(api(r.version));
  if(p.endsWith('/d1/database/'+preview.databaseId))return Response.json(api(r.database));
  if(p.endsWith('/d1/database/'+preview.databaseId+'/query')){
   const q=JSON.parse(opt.body).sql;assert.match(q,/^SELECT\b/);
   assert.ok(q===rolloutSchemaSQL(manifest)||q.includes('AS checkedAt'));
   let results=sql.prepare(q).all();
   if(q.includes('AS checkedAt'))results=results.map(x=>({...x,checkedAt:now,heartbeat:NOW-quietMs-10000}));
   return Response.json(api([{success:true,meta:r.meta,results}]));
  }
  assert.fail('Unexpected mock endpoint '+p);
 };
 return {calls,waits,options:{accountId:'a'.repeat(32),token:'fixture-read-token',fetcher,clock:()=>now,wait:async ms=>{waits.push(ms);now+=ms;round++}}};
}
function onlyReads(calls){
 for(const {url,opt} of calls){
  assert.ok(url.startsWith('https://api.cloudflare.com/'));assert.ok(!url.includes(preview.productionDatabaseId));assert.ok(!url.includes('/workers/scripts/meccartplace-automation/'));
  assert.equal(opt.redirect,'error');assert.equal(opt.headers.Authorization,'Bearer fixture-read-token');
  if(opt.method==='POST'){assert.ok(url.endsWith('/d1/database/'+preview.databaseId+'/query'));assert.match(JSON.parse(opt.body).sql,/^SELECT\b/i);}
  else assert.equal(opt.method,'GET');
 }
}
test('P10A2 pre/postflight on fake Cloudflare and real SQLite: default empty, explicit expired alias shutdown, one row preserved; no SQL writes',async t=>{
 const sql=await schemaFixture(t),initial=fixture(),a=transport(sql,initial);
 const off=await runPreviewCheck(initial,a.options);assert.equal(off.jarvis.queueRows,0);assert.equal(off.jarvis.history,null);assert.equal(off.schema.jarvis.columns,19);assert.equal(off.schema.jarvis.explicitIndexes,3);assert.deepEqual(a.waits,[quietMs+1000]);onlyReads(a.calls);
 insertReceipt(sql);const before=sql.prepare('SELECT * FROM jarvis_tasks').all();
 await assert.rejects(runPreviewCheck(initial,transport(sql,initial).options),/Sinal do Worker/);
 const pre=fixture('pre',{cleanup:true,oldAlias:expired()}),x=transport(sql,pre),result=await runPreviewCheck(pre,x.options);
 assert.equal(result.jarvis.queueRows,1);assert.equal(result.jarvis.deployed.flag,'EXPIRED_PILOT');assert.equal(result.jarvis.history.taskId,TASK);assert.equal(result.jarvis.history.completionFingerprint,FINGERPRINT);
 assert.deepEqual(x.waits,[quietMs+1000]);onlyReads(x.calls);
 const post=fixture('post',{cleanup:true}),y=transport(sql,post),done=await runPreviewCheck(post,y.options);
 assert.deepEqual(result.jarvis.history,done.jarvis.history);assert.equal(done.jarvis.deployed.flag,'OFF');assert.deepEqual(y.waits,[]);onlyReads(y.calls);
 assert.doesNotMatch(JSON.stringify(result)+JSON.stringify(done),new RegExp(CLAIM+'|'+ACTOR+'|fixture-secret|fixture-read-token'));
 assert.deepEqual(sql.prepare('SELECT * FROM jarvis_tasks').all(),before);
});
test('P10A2 quiet gate refuses receipt drift, additional row, wrong DB, lock/cron, wrong ID and expiry not proven by D1 clock',async t=>{
 const sql=await schemaFixture(t);insertReceipt(sql);
 const pre=fixture('pre',{cleanup:true,oldAlias:expired()}),snapshot=sql.prepare('SELECT * FROM jarvis_tasks').all();
 const alters=[r=>r.meta.rows_written=1,r=>r.meta.served_by_primary=false,r=>r.database.uuid=preview.productionDatabaseId,r=>r.schedules.schedules=[{cron:'*/5 * * * *'}],
  (r,n)=>{if(n)r.s.deployments.result[0].env_vars.JARVIS_PILOT_RESTRICTED=txt('0')},
  (r,n)=>{if(n)r.worker.deployments[0].id=NEW;}];
 for(const alter of alters)await assert.rejects(runPreviewCheck(pre,transport(sql,pre,{alter}).options),undefined,String(alter));
 assert.deepEqual(sql.prepare('SELECT * FROM jarvis_tasks').all(),snapshot);
 const wrong=fixture('pre',{cleanup:true});wrong.cleanupTaskId=NEW;await assert.rejects(runPreviewCheck(wrong,transport(sql,wrong).options),/Recibo Jarvis/);
 const future=fixture('pre',{cleanup:true});future.cleanupExpiresAt=String(NOW+1000);
 await assert.rejects(runPreviewCheck(future,transport(sql,future).options),/Recibo Jarvis/);
 sql.prepare("INSERT INTO job_rules(job,enabled,interval_minutes,lock_until) VALUES('fixture',1,1,?)").run(Date.now()+300000);
 await assert.rejects(runPreviewCheck(pre,transport(sql,pre).options),/Sinal do Worker/);
 sql.prepare("DELETE FROM job_rules WHERE job='fixture'").run();
 sql.prepare("INSERT INTO jarvis_tasks(id,tipo,prompt,actor,rota_solicitada,created_at,updated_at) VALUES(?,'test','fixture',?,'local',1,1)").run(NEW,ACTOR);
 await assert.rejects(runPreviewCheck(pre,transport(sql,pre).options),/Sinal do Worker/);
 sql.prepare('DELETE FROM jarvis_tasks WHERE id=?').run(NEW); // fixture setup only, not gate.
 let changed=false;
 await assert.rejects(runPreviewCheck(pre,transport(sql,pre,{alter:(_r,n)=>{if(n&&!changed){changed=true;sql.prepare('UPDATE jarvis_tasks SET completed_at=completed_at+1,updated_at=updated_at+1 WHERE id=?').run(TASK);}}}).options),/Pausa quieta/);
 assert.equal(changed,true);
});


function wrapperProof(phase,deadline,cleanup=false,closedAlias=false,branch=BRANCH){
 const now=Date.now(),metadata={flag:'OFF',enabled:'0',localDev:'absent',pilotRestricted:'0',pilotTaskId:'absent',pilotExpiresAt:'absent',token:'absent'};
 return {ok:true,phase,project:preview.project,sourceBranch:branch,authorizedCommit:SHA,deployBranch:preview.deployBranch,databaseId:preview.databaseId,previousPreview:V,
  production:{id:P,commit:PSHA},current:{id:phase==='pre'?V:NEW,commit:phase==='pre'?VSHA:SHA,alias:preview.alias},rolloutReady:true,
  schema:{through:'016+jarvis_tasks',fingerprint:'d'.repeat(64),jarvis:{migrationSha256:jarvisMigrationSHA,columns:19,explicitIndexes:3}},
  jarvis:{project:{...metadata},deployed:closedAlias?{...metadata,flag:'EXPIRED_PILOT',pilotRestricted:'1',pilotTaskId:TASK,pilotExpiresAt:deadline,token:'sealed'}:{...metadata},
    queueRows:cleanup?1:0,history:cleanup?{taskId:TASK,completionFingerprint:FINGERPRINT,expiresAt:deadline,rowFingerprint:'e'.repeat(64),status:'concluido'}:null},
  worker:{name:workerName,deploymentId:DEP,versionId:VER,databaseId:preview.databaseId,scheduledOnly:true,cronCount:0},
  quiet:{verified:true,observedMs:1201000,checkedAt:now,lastHeartbeat:now-1300000,activeLocks:0}};
}
function wrapperRun(t,{cleanup=false,closedAlias=false,branch=BRANCH,confirm=true,publicar=true,prior=true,preChange,postChange,omitSwitch=false,deadlineOverride,wrongParameter,sha=SHA,sameSha=false}={}){
 const deadline=deadlineOverride??String(Date.now()-600000),folder=scratch(t,'mc-jarvis-p10a2-wrapper-');
 const wrapper=join(folder,'deploy-preview.ps1'),runner=join(folder,'runner.ps1'),calls=join(folder,'calls.txt');
 writeFileSync(wrapper,readFileSync(new URL('../deploy-preview.ps1',import.meta.url)));
 mkdirSync(join(folder,'tests'));
 const pre=wrapperProof('pre',deadline,cleanup,closedAlias,branch),post=wrapperProof('post',deadline,cleanup,false,branch);
 if(sameSha)pre.current.commit=SHA;
 if(preChange)preChange(pre);if(postChange)postChange(post);
 writeFileSync(join(folder,'pre.json'),JSON.stringify(pre));writeFileSync(join(folder,'post.json'),JSON.stringify(post));
 const esc=s=>"'"+String(s).replaceAll("'","''")+"'";
 const args=['-RamoFonte',esc(branch),...(publicar?['-Publicar','-ConfirmarPreview']:[]),...(confirm?['-ConfirmarJarvisOff']:[]),
  '-CommitEsperado',esc(sha),'-ProducaoDeploymentEsperado',esc(P),'-PreviewDeploymentAnterior',esc(V),
  ...(prior?['-ProducaoCommitEsperado',esc(PSHA),'-PreviewCommitAnterior',esc(sameSha?SHA:VSHA)]:[]),
  ...(cleanup?[...(!omitSwitch?['-ConfirmarJarvisEncerramento']:[]),'-JarvisTarefaEsperada',esc(wrongParameter?NEW:TASK),'-JarvisReciboEsperado',esc(FINGERPRINT),'-JarvisPrazoEsperado',esc(deadline)]:[])].join(' ');
 const fake=[
  "$ErrorActionPreference='Stop'","$env:PATH=$env:SystemRoot+'\\System32'","$env:CLOUDFLARE_ACCOUNT_ID='"+'a'.repeat(32)+"'","$env:MECCARTPLACE_PREFLIGHT_TOKEN='fixture-read-token'","$env:CLOUDFLARE_API_TOKEN='fixture-distinct-deploy-token'",
  "$source="+esc(branch),"$sha="+esc(SHA),"$calls="+esc(calls),"$base="+esc(folder),
  "function global:git { $global:LASTEXITCODE=0; Add-Content -LiteralPath $calls -Value ('git '+($args -join ' ')); switch ($args[0]) { 'branch' { $source } 'rev-parse' { $sha } 'status' {} 'remote' { 'https://github.com/eleverteproducoes/meccartplace.git' } 'ls-remote' { $sha+[char]9+'refs/heads/'+$source } default { throw 'Unexpected mock git' } }}",
  "function global:node { $global:LASTEXITCODE=0; Add-Content -LiteralPath $calls -Value ('node '+($args -join ' ')); if ($args[0] -eq '--test') { return }; if ($args[0] -like '*stage-preview.mjs') { New-Item -ItemType Directory -Path $args[1]|Out-Null; @{localValidationOnly=$true;commit=$sha;sourceBranch=$source;project='meccartplace';deployBranch='feature/control-theme';alias='https://feature-control-theme.meccartplace.pages.dev';databaseId='3a5da994-77d2-4e4c-a090-e8493abbbcc2';publicFiles=191}|ConvertTo-Json -Compress;return }; if ($args[0] -like '*preflight-preview.mjs') { Get-Content -Raw -LiteralPath (Join-Path $base ($args[1]+'.json'));return };throw 'Unexpected mock node' }",
  "function global:npx.cmd { $global:LASTEXITCODE=0; if(Test-Path Env:MECCARTPLACE_PREFLIGHT_TOKEN){throw 'read token leaked to mock deployment'}; Add-Content -LiteralPath $calls -Value ('MOCK_DEPLOY '+($args -join ' ')) }",
  "try { & "+esc(wrapper)+" "+args+"; exit 0 } catch { Write-Output ('BLOCK: '+$_.Exception.Message);exit 17 }"
 ].join('\r\n');
 writeFileSync(runner,fake);
 const exe=join(process.env.SystemRoot,'System32','WindowsPowerShell','v1.0','powershell.exe');
 const env={SystemRoot:process.env.SystemRoot,WINDIR:process.env.WINDIR,ComSpec:process.env.ComSpec,TEMP:folder,TMP:folder,PATH:join(process.env.SystemRoot,'System32'),PSModulePath:process.env.PSModulePath||''};
 const r=spawnSync(exe,['-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-File',runner],{cwd:folder,env,encoding:'utf8',timeout:15000});
 assert.equal(r.error,undefined,JSON.stringify(r.error));const log=existsSync(calls)?readFileSync(calls,'utf8'):'';
 return {status:r.status,text:r.stdout+r.stderr,log,deploys:(log.match(/MOCK_DEPLOY/g)||[]).length,deadline};
}
test('P10A2 PowerShell wrapper strict authorization before commands; blank/prefix/upper branch, missing SHA/switch and future deadline rejected',t=>{
 if(process.platform!=='win32')return t.skip('Windows PowerShell');
 for(const options of [{branch:BRANCH.toUpperCase()},{branch:'feature/control-theme'},{confirm:false},{prior:false},{sha:'abc'},{cleanup:true,omitSwitch:true},{cleanup:true,deadlineOverride:String(Date.now()+600000)},{cleanup:true,branch:jarvisSourceBranch}]){
  const r=wrapperRun(t,options);assert.notEqual(r.status,0,r.text);assert.equal(r.log,'',JSON.stringify(options));
 }
 const local=wrapperRun(t,{publicar:false,confirm:false,prior:false});assert.equal(local.status,0,local.text);assert.equal(local.deploys,0);assert.doesNotMatch(local.log,/preflight-preview/);
});
test('P10A2 wrapper mocked deploy: default zero rows and separately approved expired alias cleanup bind exact args',t=>{
 if(process.platform!=='win32')return t.skip('Windows PowerShell');
 const off=wrapperRun(t);assert.equal(off.status,0,off.text);assert.equal(off.deploys,1);assert.ok(off.log.includes('pre '+SHA+' '+BRANCH+' '+P+' '+V+' '+PSHA+' '+VSHA));
 assert.match(off.log,/MOCK_DEPLOY --yes wrangler@4\.173\.1 pages deploy public --project-name meccartplace --branch feature\/control-theme --commit-hash a{40} --commit-dirty=false/);
 const same=wrapperRun(t,{cleanup:true,closedAlias:true,sameSha:true});assert.equal(same.status,0,same.text);assert.equal(same.deploys,1);
 const duplicate=wrapperRun(t,{cleanup:true,sameSha:true});assert.notEqual(duplicate.status,0);assert.equal(duplicate.deploys,0);
 const c=wrapperRun(t,{cleanup:true,closedAlias:true});assert.equal(c.status,0,c.text);assert.equal(c.deploys,1);assert.ok(c.log.includes('cleanup '+TASK+' '+FINGERPRINT+' '+c.deadline));assert.doesNotMatch(c.log,/fixture-read-token|fixture-distinct-deploy-token|git push/);
});
test('P10A2 wrapper rejects missing or changed receipt/metadata/worker prior and post; uncertain upload never retried',t=>{
 if(process.platform!=='win32')return t.skip('Windows PowerShell');
 for(const options of [
  {preChange:p=>delete p.jarvis.history},{preChange:p=>p.jarvis.queueRows=1},{preChange:p=>delete p.jarvis.project.pilotTaskId},
  {preChange:p=>p.jarvis.project.token='sealed'},{preChange:p=>p.jarvis.deployed.pilotRestricted='1'},
  {cleanup:true,closedAlias:true,wrongParameter:true},{cleanup:true,closedAlias:true,preChange:p=>p.jarvis.history.status='processando'},
  {cleanup:true,closedAlias:true,preChange:p=>p.jarvis.history.completionFingerprint='f'.repeat(64)},
  {cleanup:true,closedAlias:true,preChange:p=>p.jarvis.history.expiresAt=Number(p.jarvis.history.expiresAt)},
  {cleanup:true,closedAlias:true,preChange:p=>p.jarvis.deployed.pilotTaskId=NEW},
  {cleanup:true,closedAlias:true,preChange:p=>p.jarvis.project.flag='EXPIRED_PILOT'},
  {cleanup:true,closedAlias:true,preChange:p=>p.jarvis.queueRows=2},
  {cleanup:true,closedAlias:true,preChange:p=>p.worker.cronCount=1},
  {cleanup:true,closedAlias:true,preChange:p=>p.production.commit='f'.repeat(40)},
 ]){
  const r=wrapperRun(t,options);assert.notEqual(r.status,0,r.text);assert.equal(r.deploys,0,r.log);
 }
 for(const postChange of [
  p=>p.jarvis.history.rowFingerprint='f'.repeat(64),p=>p.jarvis.deployed.flag='EXPIRED_PILOT',
  p=>p.jarvis.deployed.token='sealed',p=>p.worker.versionId=NEW,p=>p.schema.fingerprint='f'.repeat(64)
 ]){
  const r=wrapperRun(t,{cleanup:true,closedAlias:true,postChange});assert.notEqual(r.status,0,r.text);assert.equal(r.deploys,1,r.log);
 }
});
