import {test} from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync,spawnSync} from 'node:child_process';
import {mkdirSync,mkdtempSync,writeFileSync,readFileSync,existsSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,dirname,relative,isAbsolute,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {preview,stagePreview} from '../scripts/stage-preview.mjs';
import {validateApproval,runPreviewCheck} from '../scripts/preflight-preview.mjs';

const BRANCH='release/jarvis-v3-preview-p8';
const jarvisRoutes=['functions/admin/jarvis/enqueue.js','functions/admin/jarvis/status.js',
 'functions/api/jarvis/enqueue.js','functions/api/jarvis/status.js','functions/api/jarvis/next.js','functions/api/jarvis/complete.js'];
const jarvisLibs=['lib/jarvis-http.js','lib/jarvis-policy.js','lib/jarvis-tasks.js'];
const exclusions=['migrations/jarvis_tasks.sql','infra/jarvis_tasks.sql','jarvis-bridge.mjs','local-bridge.py',
 'bridge/jarvis-bridge.mjs','scripts/jarvis-bridge.mjs','jarvis-local.env','assets/raw.mp4','assets/private/token.js',
 'assets/api-key.js','lib/credentials.js','functions/private/secret.js','assets/secret.json','.env','assets/.env.js',
 'doc.zip','tests/jarvis-api.test.mjs','automation-worker/index.js'];
const config=[
 'name = "meccartplace"','pages_build_output_dir = "."','compatibility_date = "2026-12-10"',
 '[[env.production.d1_databases]]','database_id = "'+preview.productionDatabaseId+'"','binding = "TRAFFIC_DB"','database_name = "'+preview.productionDatabase+'"',
 '[[env.preview.d1_databases]]','database_id = "'+preview.databaseId+'"','binding = "TRAFFIC_DB"','database_name = "'+preview.database+'"'
].join('\n')+'\n';
function fixture(t) {
 const temp=resolve(tmpdir()),base=mkdtempSync(join(temp,'mc-jarvis-p8-stage-test-')),repo=join(base,'repo'),out=join(base,'stage');
 t.after(()=>{const path=relative(temp,resolve(base));assert.ok(path.startsWith('mc-jarvis-p8-stage-test-')&&!isAbsolute(path)&&!path.includes('..'));rmSync(base,{recursive:true,force:true});});
 mkdirSync(repo);
 const git=(...args)=>execFileSync('git',args,{cwd:repo,stdio:['ignore','pipe','pipe']}).toString().trim();
 const put=(file,content='fixture')=>{const p=join(repo,file);mkdirSync(dirname(p),{recursive:true});writeFileSync(p,content);};
 const commit=()=>{git('add','-A');git('commit','-qm','fixture');return git('rev-parse','HEAD');};
 git('init','-q','-b',BRANCH);git('config','user.email','test@example.invalid');git('config','user.name','Test');git('config','core.autocrlf','false');
 for(const p of ['index.html','privacidade.html','termos.html','robots.txt','sitemap.xml','_headers','assets/app.js','functions/index.js','functions/_middleware.js','functions/admin/_middleware.js',...jarvisRoutes,...jarvisLibs,...exclusions])put(p);
 put('_routes.json',JSON.stringify({version:1,include:['/*'],exclude:['/assets/*','/robots.txt']}));put('wrangler.toml',config);
 const revision=commit();return {base,repo,out,git,put,commit,revision};
}

test('P8 branch local stage only: route and library blobs server-only, no migration/bridge/secret/MP4, Preview binding only',t=>{
 const f=fixture(t);
 f.put('functions/api/jarvis/enqueue.js','dirty');f.put('functions/api/jarvis/untracked.js');
 const manifest=stagePreview({repo:f.repo,out:f.out,revision:f.revision,sourceBranch:BRANCH});
 assert.equal(manifest.commit,f.revision);assert.equal(manifest.sourceBranch,BRANCH);assert.equal(manifest.localValidationOnly,true);
 assert.equal(manifest.deployBranch,'feature/control-theme');assert.equal(manifest.alias,'https://feature-control-theme.meccartplace.pages.dev');
 assert.equal(manifest.database,'meccartplace-preview');assert.equal(manifest.databaseId,preview.databaseId);
 for(const file of [...jarvisRoutes,...jarvisLibs]){
  assert.equal(readFileSync(join(f.out,file),'utf8'),'fixture',file);
  assert.equal(existsSync(join(f.out,'public',file)),false,'public/'+file);
 }
 for(const file of [...exclusions,'functions/api/jarvis/untracked.js']){
  assert.equal(existsSync(join(f.out,file)),false,file);
  assert.equal(existsSync(join(f.out,'public',file)),false,'public/'+file);
 }
 const stagedConfig=readFileSync(join(f.out,'wrangler.toml'),'utf8');
 assert.match(stagedConfig,/pages_build_output_dir = "\.\/public"/);
 assert.match(stagedConfig,/\[\[env\.preview\.d1_databases\]\]/);
 assert.ok(stagedConfig.includes(preview.databaseId));assert.ok(!stagedConfig.includes(preview.productionDatabaseId));
 assert.ok(!stagedConfig.includes('env.production'));
});

test('P8 exact source branch only and required Jarvis files fail closed',t=>{
 const f=fixture(t);
 assert.throws(()=>stagePreview({repo:f.repo,out:f.out,revision:f.revision,sourceBranch:'feature/command-center'}),/Ramo fonte/);
 f.git('switch','-c',BRANCH+'-extra');assert.throws(()=>stagePreview({repo:f.repo,out:f.out}),/Ramo fonte/);
 f.git('switch',BRANCH);f.git('rm',jarvisRoutes[0]);f.commit();
 assert.throws(()=>stagePreview({repo:f.repo,out:f.out}),/functions\/admin\/jarvis\/enqueue\.js/);
});

test('P8 CLI explicit local stage marker; only exact branch may enter read-only preflight',async t=>{
 const f=fixture(t);
 const script=resolve(fileURLToPath(new URL('../scripts/stage-preview.mjs',import.meta.url)));
 const output=execFileSync(process.execPath,[script,f.out,f.revision,BRANCH],{cwd:f.repo}).toString();
 assert.equal(JSON.parse(output).localValidationOnly,true);
 assert.equal(preview.sourceBranches.includes(BRANCH),false);
 for(const phase of ['pre','post']){
  const input={phase,commit:f.revision,sourceBranch:BRANCH,productionDeploymentId:'11111111-1111-4111-8111-111111111111',previewDeploymentId:'22222222-2222-4222-8222-222222222222'};
  assert.doesNotThrow(()=>validateApproval(input));
  for(const sourceBranch of [BRANCH+'-extra',BRANCH.toUpperCase(),'main']){
   let remoteCalls=0;
   const unknown={...input,sourceBranch};
   assert.throws(()=>validateApproval(unknown),/ramo fonte autorizado/);
   await assert.rejects(runPreviewCheck(unknown,{accountId:'a'.repeat(32),token:'fixture-token',fetcher:async()=>{remoteCalls++;throw Error('Unexpected fetch')}}),/ramo fonte autorizado/);
   assert.equal(remoteCalls,0);
  }
 }
});

test('P8 PowerShell -Publicar explicitly fails before any Git/remote/deploy invocation',t=>{
 if(process.platform!=='win32')return t.skip('Windows PowerShell entrypoint test');
 const f=fixture(t);
 const script=resolve(fileURLToPath(new URL('../deploy-preview.ps1',import.meta.url)));
 // Copy the production-shaped wrapper to the temporary fixture. Fake git/npx
 // executables abort if called: the candidate gate must fire before any command.
 const mockbin=join(f.base,'bin'),marker=join(f.base,'command-called.txt');mkdirSync(mockbin);
 for(const command of ['git','npx','node'])writeFileSync(join(mockbin,command+'.cmd'),'@echo off\r\necho unexpected>"'+marker+'"\r\nexit /b 99\r\n');
 const localScript=join(f.repo,'deploy-preview.ps1');writeFileSync(localScript,readFileSync(script));
 for(const branch of [BRANCH,BRANCH.toUpperCase()]){
  const result=spawnSync('powershell.exe',['-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-File',localScript,
   '-RamoFonte',branch,'-Publicar','-ConfirmarPreview','-CommitEsperado',f.revision,
   '-ProducaoDeploymentEsperado','11111111-1111-4111-8111-111111111111','-PreviewDeploymentAnterior','22222222-2222-4222-8222-222222222222'],
   {cwd:f.repo,encoding:'utf8',timeout:10000,env:{...process.env,PATH:mockbin+';'+process.env.PATH}});
  assert.equal(result.error,undefined);assert.notEqual(result.status,0);
  assert.match(result.stdout+result.stderr,/Jarvis P8 permite somente validacao local/);
  assert.equal(existsSync(marker),false);
 }
});
