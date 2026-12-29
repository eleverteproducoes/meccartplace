import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {preview} from '../scripts/stage-preview.mjs';
import {validatePreviewRelease,runPreviewCheck,rolloutManifest,rolloutSchemaSQL,validateRolloutSchema,quietMs,workerName,rolloutMigrations} from '../scripts/preflight-preview.mjs';
import {DatabaseSync} from 'node:sqlite';
import {ensureTeam} from '../lib/ai-team.js';
import {ensureErp} from '../lib/erp.js';
import {ensureAffiliateReleaseLinks} from '../lib/affiliate-link-guard.js';

const ids={production:'11111111-1111-1111-1111-111111111111',old:'22222222-2222-2222-2222-222222222222',next:'33333333-3333-3333-3333-333333333333',idle:'44444444-4444-4444-4444-444444444444'};
const sha={production:'a'.repeat(40),old:'b'.repeat(40),next:'c'.repeat(40)};
const api=result=>({success:true,result});
function deployment({id,environment,branch,commit,aliases=[],status='success',stage='deploy',dirty=false}){return {id,environment,project_name:preview.project,uses_functions:true,is_skipped:false,latest_stage:{name:stage,status},deployment_trigger:{metadata:{branch,commit_hash:commit,commit_dirty:dirty}},aliases};}
function fixture(phase='pre'){
 const post=phase==='post';
 const production=deployment({id:ids.production,environment:'production',branch:'main',commit:sha.production});
 const current=deployment({id:post?ids.next:ids.old,environment:'preview',branch:preview.deployBranch,commit:post?sha.next:sha.old,aliases:[preview.alias]});
 const idle=deployment({id:ids.idle,environment:'preview',branch:preview.deployBranch,commit:sha.next,status:'idle',stage:'queued'});
 const project={name:preview.project,subdomain:'meccartplace.pages.dev',production_branch:'main',source:{type:'github',config:{owner:'eleverteproducoes',repo_name:'meccartplace',production_branch:'main',production_deployments_enabled:false,preview_deployment_setting:'none'}},build_config:{destination_dir:'public'},deployment_configs:{preview:{d1_databases:{TRAFFIC_DB:{id:preview.databaseId}}},production:{d1_databases:{TRAFFIC_DB:{id:preview.productionDatabaseId}}}},canonical_deployment:production,latest_deployment:idle};
 return {phase,commit:sha.next,sourceBranch:'feature/command-center',productionDeploymentId:ids.production,previewDeploymentId:ids.old,project:api(project),deployments:api([idle,current])};
}

test('preflight distinguishes source ref and exact alias, ignores latest idle and uses canonical production',()=>{
 const input=fixture();const result=validatePreviewRelease(input);
 assert.equal(result.current.id,ids.old);assert.equal(result.production.id,ids.production);assert.equal(result.sourceBranch,'feature/command-center');assert.equal(result.deployBranch,'feature/control-theme');assert.equal(result.databaseId,preview.databaseId);
 const inspect=validatePreviewRelease({...input,phase:'inspect'});assert.equal(inspect.current.commit,sha.old);
 for(const alias of [preview.alias,preview.alias+'/',new URL(preview.alias).hostname]){const candidate=fixture();candidate.deployments.result[1].aliases=[alias];assert.equal(validatePreviewRelease(candidate).current.id,ids.old);}
});

test('preflight fails closed on unexpected main, source repo, root build, enabled builds, UUID, canonical production or alias',()=>{
 const mutations=[
  x=>x.project.result.production_branch='feature/control-theme',
  x=>x.project.result.source.config.production_branch='feature/control-theme',
  x=>x.project.result.source.config.repo_name='other',
  x=>x.project.result.source.config.owner='other',
  x=>x.project.result.source.config.production_deployments_enabled=true,
  x=>delete x.project.result.source.config.preview_deployment_setting,
  x=>x.project.result.source.config.preview_deployment_setting='all',
  x=>x.project.result.build_config.destination_dir='.',
  x=>delete x.project.result.build_config.destination_dir,
  x=>x.project.result.deployment_configs.preview.d1_databases.TRAFFIC_DB.id=preview.productionDatabaseId,
  x=>x.project.result.deployment_configs.preview.d1_databases.EXTRA={id:preview.productionDatabaseId},
  x=>x.project.result.deployment_configs.production.d1_databases.TRAFFIC_DB.id=preview.databaseId,
  x=>x.project.result.canonical_deployment.id=ids.idle,
  x=>x.project.result.canonical_deployment.latest_stage.status='idle',
  x=>x.project.result.canonical_deployment.environment='preview',
  x=>delete x.project.result.canonical_deployment.uses_functions,
  x=>x.project.result.canonical_deployment.deployment_trigger.metadata.commit_dirty=true,
  x=>x.project.result.canonical_deployment.deployment_trigger.metadata.branch='feature/control-theme',
  x=>x.deployments.result[1].aliases=['https://preview.meccartplace.pages.dev'],
  x=>x.deployments.result[1].aliases=[preview.alias+'.evil.example'],
  x=>x.deployments.result[1].aliases=[preview.alias+'/admin'],
  x=>x.deployments.result[1].aliases=[preview.alias+'?query=1'],
  x=>x.deployments.result[1].aliases=['http://'+new URL(preview.alias).hostname],
  x=>x.deployments.result[0].aliases=[preview.alias],
  x=>x.deployments.result[1].environment='production',
  x=>x.deployments.result[1].uses_functions=false,
  x=>delete x.deployments.result[1].uses_functions,
  x=>delete x.deployments.result[1].deployment_trigger.metadata.commit_dirty,
  x=>x.deployments.result[1].id=ids.next,
  x=>x.deployments.result[1].deployment_trigger.metadata.commit_hash=sha.next,
  x=>x.sourceBranch='main',x=>x.commit='deadbeef',x=>x.productionDeploymentId=x.previewDeploymentId,
  x=>x.project.success=false,x=>x.deployments.success=false
 ];
 for(const mutate of mutations){const input=fixture();mutate(input);assert.throws(()=>validatePreviewRelease(input),undefined,String(mutate));}
});

test('postflight confirms new clean SHA via exact alias and unchanged canonical main; stale or uncertain upload not retried',()=>{
 const post=fixture('post');const result=validatePreviewRelease(post);assert.equal(result.current.id,ids.next);assert.equal(result.current.commit,sha.next);assert.equal(result.production.id,ids.production);
 for(const mutation of [x=>x.deployments.result[1].id=ids.old,x=>x.deployments.result[1].deployment_trigger.metadata.commit_hash=sha.old,x=>x.deployments.result[1].deployment_trigger.metadata.commit_dirty=true,x=>x.project.result.canonical_deployment.id=ids.idle,x=>x.deployments.result[1].latest_stage.status='active']){
  const input=fixture('post');mutation(input);assert.throws(()=>validatePreviewRelease(input));
 }
});

test('preflight transport sends exactly read-only official API GETs through injected fake fetch; no response secrets in result',async()=>{
 const input=fixture();const calls=[];const project=input.project;project.result.deployment_configs.preview.env_vars={PRIVATE:{type:'secret_text',value:'fake-response-private'}};
 const result=await runPreviewCheck({...input,phase:'inspect'},{accountId:'a'.repeat(32),token:'fixture-read-token',fetcher:async(url,options)=>{
  calls.push({url,options});return Response.json(calls.length===1?project:input.deployments);
 }});
 assert.equal(result.rolloutReady,false);assert.equal(calls.length,2);assert.ok(calls[0].url.endsWith('/pages/projects/meccartplace'));assert.ok(calls[1].url.endsWith('/deployments?env=preview&page=1&per_page=100'));
 for(const {url,options} of calls){assert.equal(new URL(url).origin,'https://api.cloudflare.com');assert.equal(options.method,'GET');assert.equal(options.redirect,'error');assert.equal(options.headers.Authorization,'Bearer fixture-read-token');}
 const summary=JSON.stringify(result);assert.ok(!summary.includes('fake-response-private'));assert.ok(!summary.includes('fixture-read-token'));
});

test('remote preflight requires valid consent before fetch; redacts network error and stops on project mismatch',async()=>{
 let calls=0;
 const inputs={accountId:'a'.repeat(32),token:'fixture-read-token',fetcher:async()=>{calls++;throw Error('fixture-read-token private details');}};
 await assert.rejects(runPreviewCheck({...fixture(),commit:'short'},inputs),/SHA completo/);assert.equal(calls,0);
 await assert.rejects(runPreviewCheck(fixture(),{...inputs,token:''}),/credencial temporária/);assert.equal(calls,0);
 await assert.rejects(runPreviewCheck(fixture(),inputs),error=>error.message.includes('leitura segura')&&!error.message.includes('fixture-read-token'));
 assert.equal(calls,1);const sample=fixture();sample.project.result.production_branch='bad';
 await assert.rejects(runPreviewCheck(sample,{...inputs,fetcher:async()=>{calls++;return Response.json(sample.project);}}),/Deploy bloqueado/);assert.equal(calls,2);
});

test('CLI refuses incomplete approval before network; PowerShell dry-run returns before remote gate and deploy, no push or alternate target',()=>{
 const cli=fileURLToPath(new URL('../scripts/preflight-preview.mjs',import.meta.url));
 assert.throws(()=>execFileSync(process.execPath,[cli,'pre','bad','main'],{stdio:'pipe'}),error=>String(error.stderr).includes('SHA completo'));
 const wrapper=readFileSync(new URL('../deploy-preview.ps1',import.meta.url),'utf8');
 const noPublish=wrapper.indexOf('if (-not $Publicar)');const remote=wrapper.indexOf('Assert-RemoteSource $revision');const deploy=wrapper.indexOf('pages deploy public');
 assert.ok(noPublish>=0&&remote>noPublish&&deploy>remote);assert.match(wrapper.slice(noPublish,remote),/\breturn\b/);
 assert.doesNotMatch(wrapper,/\bgit\s+push\b|pages deploy\s+\.|--branch\s+main\b|wrangler\s+d1\b/);
 assert.match(wrapper,/\$deployBranch = 'feature\/control-theme'/);assert.match(wrapper,/--branch \$deployBranch --commit-hash \$revision --commit-dirty=false/);
 assert.match(wrapper,/preflight-preview\.mjs post/);assert.match(wrapper,/git ls-remote --exit-code origin/);
});

async function schemaFixture(t){
 const sql=new DatabaseSync(':memory:');t.after(()=>sql.close());
 class St{constructor(q,a=[]){this.q=q;this.a=a}bind(...a){return new St(this.q,a)}async first(){return sql.prepare(this.q).get(...this.a)??null}async all(){return {results:sql.prepare(this.q).all(...this.a)}}async run(){return {meta:{changes:Number(sql.prepare(this.q).run(...this.a).changes)}}}}
 const db={prepare:q=>new St(q),async batch(rows){sql.exec('BEGIN');try{const out=[];for(const r of rows)out.push(/^\s*SELECT\b/i.test(r.q)?await r.all():await r.run());sql.exec('COMMIT');return out}catch(e){sql.exec('ROLLBACK');throw e}}};
 sql.exec(readFileSync('infra/001-foundation.sql','utf8'));await ensureTeam(db);await ensureErp(db);await ensureAffiliateReleaseLinks(db);
 for(const file of rolloutMigrations)sql.exec(readFileSync('infra/'+file,'utf8'));
 return {sql,rows:()=>sql.prepare(rolloutSchemaSQL()).all()};
}

test('A4 compares actual SQLite DDL for all reviewed migrations through 016; missing, same-name wrong definition and unexpected triggers fail closed',async t=>{
 const f=await schemaFixture(t),rows=f.rows(),manifest=rolloutManifest();
 assert.ok(manifest.size>=80);assert.equal(validateRolloutSchema(rows).through,'016');
 for(const name of ['browser_manual_verified_link_v2','official_identity_required_source_v1','transaction_invariants','human_publication_receipt_no_replace_v1']){
  assert.throws(()=>validateRolloutSchema(rows.filter(r=>r.name!==name)),/Migration Preview pendente/);
  assert.throws(()=>validateRolloutSchema(rows.map(r=>r.name===name?{...r,sql:'CREATE TABLE bogus(a)'}:r)),/Migration Preview pendente/);
 }
 f.sql.exec("CREATE TRIGGER ignored_assertion BEFORE INSERT ON transaction_invariants BEGIN SELECT RAISE(IGNORE); END");
 assert.throws(()=>validateRolloutSchema(f.rows()),/Gatilho adicional/);
 f.sql.exec('DROP TRIGGER ignored_assertion; CREATE TRIGGER silent_publication BEFORE INSERT ON publication_action_receipts BEGIN SELECT RAISE(IGNORE); END');
 assert.throws(()=>validateRolloutSchema(f.rows()),/Gatilho adicional/);
});

const workerIds={dep:'55555555-5555-5555-5555-555555555555',version:'66666666-6666-6666-6666-666666666666',other:'77777777-7777-7777-7777-777777777777'};
function transport(input,rows,{alter=()=>{},start=1700000000000}={}){
 let now=start,round=0;const calls=[],waits=[];
 const snapshot=()=>{
  const p=fixture(input.phase),state={
   project:p.project,deployments:p.deployments,schedules:api({schedules:[]}),
   workerDeployments:api({deployments:[{id:workerIds.dep,versions:[{version_id:workerIds.version,percentage:100}]}]}),
   version:api({id:workerIds.version,resources:{bindings:[{name:'TRAFFIC_DB',type:'d1',database_id:preview.databaseId},{name:'PRIVATE',type:'secret_text',value:'fake-secret'}],script:{handlers:['scheduled']}}}),
   database:api({uuid:preview.databaseId,name:preview.database}),
   schema:rows.map(x=>({...x})),health:{checkedAt:now,heartbeat:start-quietMs-10000,activeLocks:0,invariantRows:0,mutationRows:0}
  };alter(state,round);return state;
 };
 const read=(results,meta={changed_db:false,changes:0,rows_written:0,served_by_primary:true})=>api([{success:true,meta,results}]);
 const fetcher=async(url,options)=>{
  calls.push({url,options});
  const u=new URL(url),s=snapshot(),p=u.pathname;
  if(p.endsWith('/pages/projects/meccartplace'))return Response.json(s.project);
  if(p.endsWith('/pages/projects/meccartplace/deployments'))return Response.json(s.deployments);
  if(p.endsWith('/workers/scripts/'+workerName+'/schedules'))return Response.json(s.schedules);
  if(p.endsWith('/workers/scripts/'+workerName+'/deployments'))return Response.json(s.workerDeployments);
  if(p.includes('/workers/scripts/'+workerName+'/versions/'))return Response.json(s.version);
  if(p.endsWith('/d1/database/'+preview.databaseId))return Response.json(s.database);
  if(p.endsWith('/d1/database/'+preview.databaseId+'/query')){
   const sql=JSON.parse(options.body).sql;
   return Response.json(sql===rolloutSchemaSQL()?read(s.schema,s.schemaMeta):read([s.health],s.healthMeta));
  }
  throw Error('Unexpected API route');
 };
 return {calls,waits,options:{accountId:'a'.repeat(32),token:'fixture-read-token',fetcher,clock:()=>now,wait:async ms=>{waits.push(ms);now+=ms;round++}}};
}
test('A4 preflight reads two live snapshots across a virtual propagation window, exact isolated schema/worker, no outbound write SQL',async t=>{
 const f=await schemaFixture(t),input=fixture(),x=transport(input,f.rows());
 const result=await runPreviewCheck(input,x.options);
 assert.equal(result.rolloutReady,true);assert.equal(result.worker.databaseId,preview.databaseId);assert.equal(result.worker.cronCount,0);
 assert.equal(result.quiet.observedMs,quietMs+1000);assert.equal(result.schema.through,'016');
 assert.deepEqual(x.waits,[quietMs+1000]);assert.equal(x.calls.length,20);
 for(const {url,options} of x.calls){
  assert.equal(new URL(url).origin,'https://api.cloudflare.com');assert.equal(options.redirect,'error');assert.equal(options.headers['Cache-Control'],'no-cache');
  assert.ok(!url.includes(preview.productionDatabaseId));assert.ok(!url.includes('/workers/scripts/meccartplace-automation/'));
  if(options.method==='POST'){assert.ok(url.endsWith('/d1/database/'+preview.databaseId+'/query'));assert.match(JSON.parse(options.body).sql,/^SELECT\b/i);assert.doesNotMatch(JSON.parse(options.body).sql,/\b(INSERT|UPDATE|DELETE|CREATE|DROP|ALTER|PRAGMA|REPLACE)\b/i);}
 }
 assert.ok(!JSON.stringify(result).includes('fake-secret'));assert.ok(!JSON.stringify(result).includes('fixture-read-token'));
 const post=fixture('post'),p=transport(post,f.rows());assert.equal((await runPreviewCheck(post,p.options)).rolloutReady,true);assert.deepEqual(p.waits,[]);
});
test('A4 fails closed on cron, missing gates, worker binding/version/handler, D1 write metadata, running locks, stale clock and resumed run',async t=>{
 const f=await schemaFixture(t),input=fixture(),rows=f.rows();
 const mutations=[
  s=>s.schedules.result.schedules=[{cron:'*/5 * * * *'}],
  s=>delete s.schedules.result.schedules,
  s=>s.workerDeployments.result.deployments[0].versions.push({version_id:workerIds.other,percentage:1}),
  s=>s.version.result.resources.script.handlers=['fetch','scheduled'],
  s=>delete s.version.result.resources.script.handlers,
  s=>s.version.result.resources.script.named_handlers=[{name:'Other',handlers:['fetch']}],
  s=>s.version.result.resources.bindings[0].database_id=preview.productionDatabaseId,
  s=>s.version.result.resources.bindings.push({name:'QUEUE',type:'queue'}),
  s=>s.database.result.uuid=preview.productionDatabaseId,
  s=>s.schema=s.schema.filter(r=>r.name!=='official_identity_required_source_v1'),
  s=>s.schemaMeta={changed_db:true,changes:1,rows_written:1,served_by_primary:true},
  s=>s.schemaMeta={changed_db:false,changes:0,rows_written:0,served_by_primary:false},
  s=>s.health.invariantRows=1,
  (s,round)=>{if(round)s.health.activeLocks=1;},
  (s,round)=>{if(round)s.health.heartbeat+=1000;},
  (s,round)=>{if(round)s.health.checkedAt-=quietMs;},
  (s,round)=>{if(round)s.workerDeployments.result.deployments[0].id=workerIds.other;},
  (s,round)=>{if(round)s.project.result.canonical_deployment.id=ids.idle;},
 ];
 for(const alter of mutations){
  const x=transport(input,rows,{alter});await assert.rejects(runPreviewCheck(input,x.options),undefined,String(alter));
 }
});
