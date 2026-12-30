import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {preview} from '../scripts/stage-preview.mjs';
import {validatePreviewRelease,runPreviewCheck,rolloutManifest,rolloutSchemaSQL,validateRolloutSchema,quietMs,workerName,rolloutMigrations,deploymentPageSize,deploymentMaxPages,jarvisSourceBranch,jarvisMigrationSHA,validateJarvisOff,countPreviewTables,previewTableNamesSQL,jarvisAbsenceSQL} from '../scripts/preflight-preview.mjs';
import {DatabaseSync} from 'node:sqlite';
import {ensureTeam} from '../lib/ai-team.js';
import {ensureErp} from '../lib/erp.js';
import {ensureAffiliateReleaseLinks} from '../lib/affiliate-link-guard.js';

const ids={production:'11111111-1111-1111-1111-111111111111',old:'22222222-2222-2222-2222-222222222222',next:'33333333-3333-3333-3333-333333333333',idle:'44444444-4444-4444-4444-444444444444'};
const sha={production:'a'.repeat(40),old:'b'.repeat(40),next:'c'.repeat(40)};
const api=result=>({success:true,result});
function paged(rows,page=1){
 const result=rows.slice((page-1)*deploymentPageSize,page*deploymentPageSize);
 return {...api(result),result_info:{page,per_page:deploymentPageSize,count:result.length,total_count:rows.length,total_pages:Math.ceil(rows.length/deploymentPageSize)}};
}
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
  calls.push({url,options});return Response.json(new URL(url).pathname.endsWith('/deployments')?paged(input.deployments.result):project);
 }});
 assert.equal(result.rolloutReady,false);assert.equal(calls.length,4);assert.ok(calls[0].url.endsWith('/pages/projects/meccartplace'));assert.ok(calls[3].url.endsWith('/pages/projects/meccartplace'));for(const i of [1,2])assert.ok(calls[i].url.endsWith('/deployments?env=preview&page=1&per_page=25'));
 for(const {url,options} of calls){assert.equal(new URL(url).origin,'https://api.cloudflare.com');assert.equal(options.method,'GET');assert.equal(options.redirect,'error');assert.equal(options.headers.Authorization,'Bearer fixture-read-token');}
 const summary=JSON.stringify(result);assert.ok(!summary.includes('fake-response-private'));assert.ok(!summary.includes('fixture-read-token'));
});

test('build configuration accepts only the explicit observed empty tuple, with all independent guards intact',()=>{
 const empty={destination_dir:'',build_command:'',root_dir:''};
 for(const config of [empty,{destination_dir:'public'},{destination_dir:'./public'}]){
  const input=fixture();input.project.result.build_config=config;assert.equal(validatePreviewRelease(input).ok,true);
 }
 for(const key of Object.keys(empty)){
  const missing={...empty};delete missing[key];
  const inherited=Object.assign(Object.create({[key]:''}),missing);
  for(const build of [missing,inherited,...[null,undefined,' ','.','build','./src',0,false].map(value=>({...empty,[key]:value}))]){
   const input=fixture();input.project.result.build_config=build;assert.throws(()=>validatePreviewRelease(input),/Deploy bloqueado/);
  }
 }
 for(const mutate of [p=>p.source.config.production_deployments_enabled=true,p=>delete p.source.config.production_deployments_enabled,p=>p.source.config.preview_deployment_setting='all',p=>p.source.config.preview_deployment_setting=null,p=>p.production_branch='other',p=>p.deployment_configs.preview.d1_databases.TRAFFIC_DB.id=preview.productionDatabaseId]){
  const input=fixture();input.project.result.build_config=empty;mutate(input.project.result);assert.throws(()=>validatePreviewRelease(input),/Deploy bloqueado/);
 }
});

const historic=i=>deployment({id:'88888888-8888-8888-8888-'+String(i).padStart(12,'0'),environment:'preview',branch:preview.deployBranch,commit:sha.old});
function manyRows(count){const input=fixture();return [input.deployments.result[0],...Array.from({length:count-2},(_,i)=>historic(i)),input.deployments.result[1]];}
function pagesFixture(rows,{mutate=()=>{},mutateProject=()=>{}}={}){
 let sweep=0,projectCalls=0;const calls=[],input=fixture();
 const opts={accountId:'a'.repeat(32),token:'fixture-read-token',fetcher:async(url,options)=>{
  const u=new URL(url);calls.push({url,options});
  if(u.pathname.endsWith('/deployments')){
   const page=Number(u.searchParams.get('page'));if(page===1)sweep++;
   assert.equal(u.searchParams.get('per_page'),'25');assert.equal(u.searchParams.get('env'),'preview');
   const value=structuredClone(paged(rows,page));mutate(value,page,sweep);return Response.json(value);
  }
  const value=structuredClone(input.project);mutateProject(value,++projectCalls);return Response.json(value);
 }};return {calls,run:()=>runPreviewCheck({...input,phase:'inspect'},opts)};
}

test('complete pagination finds later exact alias, never selects idle first; exact 25, observed 508 / 21 pages and 1000 limit',async()=>{
 assert.equal(deploymentMaxPages,40);assert.equal(deploymentPageSize,25);
 for(const count of [25,26,50,500,508,1000]){
  const rows=manyRows(count);rows[0].aliases=null;
  const x=pagesFixture(rows),result=await x.run();assert.equal(result.current.id,ids.old);
  const nums=x.calls.filter(c=>c.url.includes('/deployments?')).map(c=>Number(new URL(c.url).searchParams.get('page')));
  const expected=Array.from({length:Math.ceil(count/25)},(_,i)=>i+1);
  assert.deepEqual(nums,[...expected,...expected]);
 }
});

test('pagination refuses missing, malformed, incomplete or inconsistent metadata, duplicate IDs and over-cap listing',async()=>{
 const cases=[
  (e,p)=>{if(p===2)delete e.result_info;},
  (e,p)=>{if(p===2)e.result_info.count=2;},
  e=>e.result_info.page=7,e=>e.result_info.per_page=100,e=>e.result_info.total_count='26',
  e=>e.result_info.total_count=Number.MAX_SAFE_INTEGER+1,e=>e.result_info.total_pages=3,
  e=>{delete e.result_info.total_pages;},e=>e.result_info.count=25.5,
  (e,p)=>{if(p===2){e.result=[];e.result_info.count=0;}},
  (e,p)=>{if(p===2){e.result.push(historic(28));e.result_info.count=2;e.result_info.total_count=27;}},
  (e,p)=>{if(p===2)e.result[0].id=historic(0).id.toUpperCase();},
  (e,p)=>{if(p===2)e.result[0].environment='production';},
  (e,p)=>{if(p===2)e.result[0].project_name='other';},
  e=>e.result[0].id='invalid',e=>{delete e.result[0].aliases;},
  e=>e.result[0].aliases=['bad',null],e=>e.result[0].aliases=[' '],
  (e,p)=>{if(p===2)e.result[0].aliases=undefined;},
  e=>e.result[0].aliases={},e=>e.result[0].aliases=''+preview.alias,e=>e.result[0].aliases=[1],
 ];
 for(const mutate of cases){const x=pagesFixture(manyRows(26),{mutate});await assert.rejects(x.run(),/Paginacao Preview/,String(mutate));assert.ok(x.calls.length<=3);}
 const x=pagesFixture(manyRows(1001));await assert.rejects(x.run(),/Paginacao Preview/);assert.equal(x.calls.length,2);
});

test('exact alias must be unique across every page, and missing alias never authorizes deployment',async()=>{
 const duplicate=manyRows(26);duplicate[0].aliases=[preview.alias];
 await assert.rejects(pagesFixture(duplicate).run(),/univocamente/);
 const missing=manyRows(26);missing.at(-1).aliases=['https://different.pages.dev'];
 await assert.rejects(pagesFixture(missing).run(),/univocamente/);
});

test('observed 508-row history: explicit null on 456 successful and 46 nondeployed records, exact alias on one of six arrays',async()=>{
 const rows=manyRows(508);
 for(let i=0;i<502;i++){rows[i].aliases=null;if(i<46){rows[i].latest_stage={name:'queued',status:'idle'};}}
 for(let i=502;i<507;i++)rows[i].aliases=['https://historical-'+i+'.meccartplace.pages.dev'];
 assert.equal(rows.filter(r=>r.aliases===null&&r.latest_stage.status==='success').length,456);
 assert.equal(rows.filter(r=>r.aliases===null&&r.latest_stage.status!=='success').length,46);
 assert.equal(rows.filter(r=>Array.isArray(r.aliases)).length,6);
 const x=pagesFixture(rows),result=await x.run();assert.equal(result.current.id,ids.old);assert.equal(x.calls.length,44);
 const numbers=x.calls.filter(c=>c.url.includes('/deployments?')).map(c=>Number(new URL(c.url).searchParams.get('page')));
 const expected=Array.from({length:21},(_,i)=>i+1);assert.deepEqual(numbers,[...expected,...expected]);
 for(const [mutate,pattern] of [
  [r=>r.at(-1).aliases=null,/univocamente/],
  [r=>r[0].aliases=[preview.alias],/univocamente/],
  [r=>r.at(-1).aliases=[null],/Paginacao Preview/],
  [r=>r.at(-1).latest_stage.status='failure',/Alias n/],
  [r=>r.at(-1).uses_functions=false,/Alias n/],
  [r=>delete r[46].aliases,/Paginacao Preview/],
  [r=>r[46].aliases=undefined,/Paginacao Preview/],
 ]){const changed=structuredClone(rows);mutate(changed);await assert.rejects(pagesFixture(changed).run(),pattern,String(mutate));}
});

test('explicit null versus empty/nonmatching array changes are observed across sweeps; never authorize on drift',async()=>{
 for(const [before,after] of [[null,[]],[[],null],[null,['https://historic.meccartplace.pages.dev']],[['https://historic.meccartplace.pages.dev'],null]]){
  const rows=manyRows(26);rows[1].aliases=before;
  const x=pagesFixture(rows,{mutate(e,p,n){if(n===2&&p===1)e.result[1].aliases=after;}});
  await assert.rejects(x.run(),/Paginacao Preview/);assert.equal(x.calls.length,5);
 }
});

test('second complete scan and final project read detect same-count drift; no retry',async()=>{
 for(const mutate of [
  (e,p,n)=>{if(n===2&&p===1)e.result[0].latest_stage.status='failure';},
  (e,p,n)=>{if(n===2&&p===1)e.result[1].aliases=[preview.alias];},
  (e,p,n)=>{if(n===2&&p===2)e.result[0].deployment_trigger.metadata.commit_hash=sha.next;},
  (e,p,n)=>{if(n===2&&p===1)e.result[1].id=historic(999).id;},
 ]){const x=pagesFixture(manyRows(26),{mutate});await assert.rejects(x.run(),/Paginacao Preview/);assert.equal(x.calls.length,5);}
 for(const mutateProject of [
  (p,n)=>{if(n===2)p.result.canonical_deployment.id=ids.next;},
  (p,n)=>{if(n===2)p.result.build_config={destination_dir:'./public'};},
  (p,n)=>{if(n===2)p.result.source.config.production_deployments_enabled=true;},
 ]){const x=pagesFixture(manyRows(26),{mutateProject});await assert.rejects(x.run(),/Paginacao Preview|Deploy bloqueado/);assert.equal(x.calls.length,6);}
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

async function schemaFixture(t,{jarvis=false}={}){
 const sql=new DatabaseSync(':memory:');t.after(()=>sql.close());
 class St{constructor(q,a=[]){this.q=q;this.a=a}bind(...a){return new St(this.q,a)}async first(){return sql.prepare(this.q).get(...this.a)??null}async all(){return {results:sql.prepare(this.q).all(...this.a)}}async run(){return {meta:{changes:Number(sql.prepare(this.q).run(...this.a).changes)}}}}
 const db={prepare:q=>new St(q),async batch(rows){sql.exec('BEGIN');try{const out=[];for(const r of rows)out.push(/^\s*SELECT\b/i.test(r.q)?await r.all():await r.run());sql.exec('COMMIT');return out}catch(e){sql.exec('ROLLBACK');throw e}}};
 sql.exec(readFileSync('infra/001-foundation.sql','utf8'));await ensureTeam(db);await ensureErp(db);await ensureAffiliateReleaseLinks(db);
 for(const file of rolloutMigrations)sql.exec(readFileSync('infra/'+file,'utf8'));
 if(jarvis)sql.exec(readFileSync('migrations/jarvis_tasks.sql','utf8'));
 const manifest=rolloutManifest(jarvis?jarvisSourceBranch:undefined);
 return {sql,manifest,rows:()=>sql.prepare(rolloutSchemaSQL(manifest)).all()};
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
function transport(input,rows,{alter=()=>{},start=1700000000000,jarvisRows=0,preMigrationSql=null}={}){
 const jarvis=input.sourceBranch===jarvisSourceBranch,beforeMigration=input.phase==='pre-migration',manifest=rolloutManifest(beforeMigration?undefined:input.sourceBranch);
 let now=start,round=0;const calls=[],waits=[];
 const snapshot=()=>{
  const p=fixture(input.phase),state={
   project:p.project,deployments:p.deployments,schedules:api({schedules:[]}),
   workerDeployments:api({deployments:[{id:workerIds.dep,versions:[{version_id:workerIds.version,percentage:100}]}]}),
   version:api({id:workerIds.version,resources:{bindings:[{name:'TRAFFIC_DB',type:'d1',database_id:preview.databaseId},{name:'PRIVATE',type:'secret_text',value:'fake-secret'}],script:{handlers:['scheduled']}}}),
   database:api({uuid:preview.databaseId,name:preview.database}),
   schema:rows.map(x=>({...x})),health:{checkedAt:now,heartbeat:start-quietMs-10000,activeLocks:0,invariantRows:0,mutationRows:0}
  };
  if(jarvis){
   state.project.result.deployment_configs.preview.env_vars={JARVIS_ENABLED:{type:'plain_text',value:'0'},PRIVATE:{type:'secret_text',value:'fake-secret'}};
   state.deployments.result[1].env_vars={JARVIS_ENABLED:{type:'plain_text',value:'0'}};
   state.health.jarvisRows=jarvisRows;
  }
  alter(state,round);return state;
 };
 const read=(results,meta={changed_db:false,changes:0,rows_written:0,served_by_primary:true})=>api([{success:true,meta,results}]);
 const fetcher=async(url,options)=>{
  calls.push({url,options});
  const u=new URL(url),s=snapshot(),p=u.pathname;
  if(p.endsWith('/pages/projects/meccartplace'))return Response.json(s.project);
  if(p.endsWith('/pages/projects/meccartplace/deployments'))return Response.json(paged(s.deployments.result,Number(u.searchParams.get('page'))));
  if(p.endsWith('/workers/scripts/'+workerName+'/schedules'))return Response.json(s.schedules);
  if(p.endsWith('/workers/scripts/'+workerName+'/deployments'))return Response.json(s.workerDeployments);
  if(p.includes('/workers/scripts/'+workerName+'/versions/'))return Response.json(s.version);
  if(p.endsWith('/d1/database/'+preview.databaseId))return Response.json(s.database);
  if(p.endsWith('/d1/database/'+preview.databaseId+'/query')){
   const sql=JSON.parse(options.body).sql;
   if(beforeMigration&&preMigrationSql&&(sql===previewTableNamesSQL||sql===jarvisAbsenceSQL||/^SELECT COUNT[(][*][)] AS n FROM "[A-Za-z_][A-Za-z0-9_]*"$/.test(sql)))
    return Response.json(read(preMigrationSql.prepare(sql).all()));
   return Response.json(sql===rolloutSchemaSQL(manifest)?read(s.schema,s.schemaMeta):read([s.health],s.healthMeta));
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
 assert.deepEqual(x.waits,[quietMs+1000]);assert.equal(x.calls.length,24);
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

const jarvisInput=(phase='pre')=>({...fixture(phase),sourceBranch:jarvisSourceBranch});
test('Jarvis migration: pinned SQL, actual SQLite schema, all 19 columns and 3 explicit indexes, legacy unchanged',async t=>{
 const f=await schemaFixture(t,{jarvis:true}),rows=f.rows();
 const proof=validateRolloutSchema(rows,f.manifest);
 assert.equal(proof.through,'016+jarvis_tasks');
 assert.deepEqual(proof.jarvis,{migrationSha256:jarvisMigrationSHA,columns:19,explicitIndexes:3});
 assert.equal(jarvisMigrationSHA,'bb84ffde530b9ce1289326c16917ef2f39bf34b003284390e02c9f55372b5c6e');
 assert.equal(f.sql.prepare("PRAGMA table_info('jarvis_tasks')").all().length,19);
 assert.equal(f.sql.prepare("PRAGMA index_list('jarvis_tasks')").all().filter(r=>r.origin==='c').length,3);
 assert.equal(f.sql.prepare('SELECT COUNT(*) AS n FROM jarvis_tasks').get().n,0);
 assert.ok(!rolloutManifest().has('jarvis_tasks'));
 for(const name of ['jarvis_tasks','jarvis_tasks_queue_v1','jarvis_tasks_created_v1','jarvis_single_processing_v1','sqlite_autoindex_jarvis_tasks_1','sqlite_autoindex_jarvis_tasks_2']){
  assert.throws(()=>validateRolloutSchema(rows.filter(r=>r.name!==name),f.manifest),/Jarvis|jarvis_tasks/);
 }
 for(const [name,change] of [
  ['jarvis_tasks',sql=>sql.replace('attempts BETWEEN 0 AND 1','attempts BETWEEN 0 AND 2')],
  ['jarvis_tasks_queue_v1',sql=>sql.replace('status,created_at,id','created_at,status,id')],
  ['jarvis_tasks_created_v1',sql=>sql.replace('(created_at)','(updated_at)')],
  ['jarvis_single_processing_v1',sql=>sql.replace("WHERE status='processando'","WHERE status='pendente'")]
 ]){
  assert.throws(()=>validateRolloutSchema(rows.map(r=>r.name===name?{...r,sql:change(r.sql)}:r),f.manifest),/Migration Preview pendente/);
 }
 f.sql.exec('CREATE INDEX jarvis_extra ON jarvis_tasks(tipo)');
 assert.throws(()=>validateRolloutSchema(f.rows(),f.manifest),/Objeto adicional Jarvis/);
 f.sql.exec('DROP INDEX jarvis_extra; CREATE TRIGGER jarvis_extra BEFORE INSERT ON jarvis_tasks BEGIN SELECT RAISE(IGNORE); END');
 assert.throws(()=>validateRolloutSchema(f.rows(),f.manifest),/Gatilho adicional/);
});

test('Jarvis OFF requires explicit env metadata, absent or string zero only, no token or local dev mode; secret never echoed',()=>{
 const s=value=>({type:'plain_text',value});
 assert.equal(validateJarvisOff({env_vars:{}}).enabled,'absent');
 assert.equal(validateJarvisOff({env_vars:{JARVIS_ENABLED:s('0')}}).enabled,'0');
 for(const env_vars of [undefined,null,[],{JARVIS_ENABLED:s('1')},{JARVIS_ENABLED:s(0)},{JARVIS_ENABLED:s('false')},
  {JARVIS_ENABLED:{type:'secret_text',value:'fake-secret'}},{JARVIS_ENABLED:{type:'plain_text'}},
  {JARVIS_TOKEN:{type:'secret_text',value:'fake-secret'}},{JARVIS_LOCAL_DEV:s('1')}]){
  assert.throws(()=>validateJarvisOff({env_vars}),e=>!e.message.includes('fake-secret')&&/Jarvis/.test(e.message));
 }
});

test('Jarvis preflight and postflight read only, prove OFF in project and deployed alias, empty queue, exact binding and quiet window',async t=>{
 const f=await schemaFixture(t,{jarvis:true}),rows=f.rows(),input=jarvisInput(),x=transport(input,rows);
 const result=await runPreviewCheck(input,x.options);
 assert.equal(result.rolloutReady,true);
 assert.equal(result.schema.through,'016+jarvis_tasks');
 assert.equal(result.jarvis.project.flag,'OFF');assert.equal(result.jarvis.deployed.flag,'OFF');
 assert.equal(result.jarvis.queueRows,0);assert.equal(result.worker.databaseId,preview.databaseId);
 assert.equal(result.worker.cronCount,0);assert.equal(result.quiet.observedMs,quietMs+1000);
 assert.deepEqual(x.waits,[quietMs+1000]);
 const sqls=x.calls.filter(c=>c.options.method==='POST').map(c=>JSON.parse(c.options.body).sql);
 assert.equal(sqls.length,4);
 assert.equal(sqls.filter(s=>s.includes('COUNT(*) FROM jarvis_tasks')).length,2);
 for(const {url,options} of x.calls){
  assert.equal(new URL(url).origin,'https://api.cloudflare.com');
  assert.ok(!url.includes(preview.productionDatabaseId));assert.ok(!url.includes('/workers/scripts/meccartplace-automation/'));
  if(options.method==='POST'){assert.ok(url.endsWith('/d1/database/'+preview.databaseId+'/query'));assert.match(JSON.parse(options.body).sql,/^SELECT(?:\s|$)/i);}
 }
 assert.doesNotMatch(JSON.stringify(result),/fake-secret|fixture-read-token/);
 const post=jarvisInput('post'),p=transport(post,rows);
 const verified=await runPreviewCheck(post,p.options);
 assert.equal(verified.jarvis.queueRows,0);assert.equal(verified.current.commit,sha.next);assert.deepEqual(p.waits,[]);
});

test('Jarvis preflight refuses missing/wrong SQL, queue nonempty (including past states), unknown or changed flag, credential, active cron/locks, binding and write metadata',async t=>{
 const f=await schemaFixture(t,{jarvis:true}),rows=f.rows(),input=jarvisInput();
 // Use valid actual SQLite fixture to prove even one previously persisted row blocks.
 f.sql.prepare("INSERT INTO jarvis_tasks(id,tipo,prompt,actor,rota_solicitada,created_at,updated_at) VALUES('fixture','test','fixture',?,'local',1,1)").run('admin-session:'+'a'.repeat(64));
 const count=f.sql.prepare('SELECT COUNT(*) AS n FROM jarvis_tasks').get().n;
 const occupied=transport(input,rows,{jarvisRows:count});
 await assert.rejects(runPreviewCheck(input,occupied.options),/Sinal do Worker/);
 for(const alter of [
  s=>delete s.project.result.deployment_configs.preview.env_vars,
  s=>delete s.deployments.result[1].env_vars,
  s=>s.project.result.deployment_configs.preview.env_vars.JARVIS_ENABLED.value='1',
  s=>s.deployments.result[1].env_vars.JARVIS_ENABLED.value='1',
  s=>s.project.result.deployment_configs.preview.env_vars.JARVIS_TOKEN={type:'secret_text'},
  s=>s.deployments.result[1].env_vars.JARVIS_LOCAL_DEV={type:'plain_text',value:'1'},
  (s,round)=>{if(round)delete s.project.result.deployment_configs.preview.env_vars.JARVIS_ENABLED},
  (s,round)=>{if(round)delete s.deployments.result[1].env_vars.JARVIS_ENABLED},
  s=>s.schema=s.schema.filter(r=>r.name!=='jarvis_tasks'),
  s=>s.schema=s.schema.map(r=>r.name==='jarvis_single_processing_v1'?{...r,sql:r.sql.replace('UNIQUE','')}:r),
  s=>delete s.health.jarvisRows,
  s=>s.health.jarvisRows='0',
  (s,round)=>{if(round)s.health.jarvisRows=1},
  s=>s.health.activeLocks=1,
  s=>s.schedules.result.schedules=[{cron:'*/5 * * * *'}],
  s=>s.project.result.deployment_configs.preview.d1_databases.TRAFFIC_DB.id=preview.productionDatabaseId,
  s=>s.version.result.resources.bindings[0].database_id=preview.productionDatabaseId,
  s=>s.healthMeta={changed_db:true,changes:1,rows_written:1,served_by_primary:true}
 ]){const x=transport(input,rows,{alter});await assert.rejects(runPreviewCheck(input,x.options),undefined,String(alter));}
 const post=jarvisInput('post');
 await assert.rejects(runPreviewCheck(post,transport(post,rows,{alter:s=>s.deployments.result[1].env_vars.JARVIS_ENABLED.value='1'}).options),/OFF/);
 await assert.rejects(runPreviewCheck(post,transport(post,rows,{jarvisRows:1}).options),/Sinal do Worker/);
});

test('D1 count helper uses one SELECT per table, even above compound limit, and stops on invalid data',async t=>{
 const db=new DatabaseSync(':memory:');t.after(()=>db.close());
 for(let i=0;i<25;i++){db.exec('CREATE TABLE t_'+i+'(x TEXT); INSERT INTO t_'+i+" VALUES ('fixture')");}
 db.exec('CREATE TABLE "_cf_KV"(secret TEXT); CREATE TABLE "_cf_KV_other"(x TEXT)');
 const calls=[],excluded=[];
 const counts=await countPreviewTables(async sql=>{calls.push(sql);if(sql.includes('FROM "_cf_KV"'))throw Error('SQLITE_AUTH');return db.prepare(sql).all()},excluded);
 assert.equal(Object.keys(counts).length,26);assert.equal(counts._cf_KV_other,0);
 assert.ok(Object.entries(counts).filter(([k])=>k.startsWith('t_')).every(([,n])=>n===1));assert.equal(calls.length,27);
 assert.deepEqual(excluded,[{name:'_cf_KV',reason:'Cloudflare internal table: SQLITE_AUTH (7500)'}]);
 assert.ok(calls.slice(1).every(sql=>/^SELECT COUNT[(][*][)] AS n FROM "(t_[0-9]+|_cf_KV_other)"$/.test(sql)));
 let n=0;await assert.rejects(countPreviewTables(async sql=>{n++;return [{name:'t"; DROP TABLE t_0;--'}]}),/Nomes/);assert.equal(n,1);
 n=0;await assert.rejects(countPreviewTables(async sql=>{n++;return n===1?[{name:'a'},{name:'b'}]:[{n:'0'}]}),/Contagem/);assert.equal(n,2);
});
test('pre-migration checks exact Jarvis OFF, absence, baseline schema, counts individually; never returns rolloutReady or opens other branches',async t=>{
 const f=await schemaFixture(t);f.sql.exec('CREATE TABLE "_cf_KV"(secret TEXT)');const input=jarvisInput('pre-migration'),x=transport(input,f.rows(),{preMigrationSql:f.sql});
 const result=await runPreviewCheck(input,x.options);
 assert.equal(result.backupReady,true);assert.equal(result.rolloutReady,false);assert.equal(result.schema.through,'016');
 assert.equal(result.jarvis.tableAbsent,true);assert.equal(result.jarvis.project.flag,'OFF');
 const tables=f.sql.prepare(previewTableNamesSQL).all();
 assert.equal(Object.keys(result.counts).length,tables.length-1);assert.deepEqual(result.excludedSystemTables,[{name:'_cf_KV',reason:'Cloudflare internal table: SQLITE_AUTH (7500)'}]);
 const sqls=x.calls.filter(c=>c.options.method==='POST').map(c=>JSON.parse(c.options.body).sql);
 assert.equal(sqls.filter(s=>/^SELECT COUNT[(][*][)] AS n FROM "/.test(s)).length,tables.length-1);assert.ok(!sqls.some(s=>s.includes('FROM "_cf_KV"')));
 assert.equal(sqls.filter(s=>s===jarvisAbsenceSQL).length,2);
 assert.ok(sqls.every(s=>s.startsWith('SELECT ')));
 assert.deepEqual(x.waits,[]);
 await assert.rejects(runPreviewCheck({...input,sourceBranch:'feature/control-theme'},{...x.options,fetcher:async()=>{throw Error('must not fetch')}}),/ramo fonte autorizado/);
 f.sql.exec(readFileSync('migrations/jarvis_tasks.sql','utf8'));
 await assert.rejects(runPreviewCheck(input,transport(input,f.rows(),{preMigrationSql:f.sql}).options),/jarvis_tasks ja existe/);
 await assert.rejects(runPreviewCheck(input,transport(input,f.rows(),{preMigrationSql:f.sql,alter:s=>s.health.activeLocks=1}).options),/Worker Preview nao esta quieto/);
});
