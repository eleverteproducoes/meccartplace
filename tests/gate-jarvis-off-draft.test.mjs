import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,writeFileSync,readFileSync,existsSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {spawnSync} from 'node:child_process';
const ROOT=new URL('../',import.meta.url);
const SCRIPT=new URL('deploy-preview.ps1',ROOT);
const P='11111111-1111-4111-8111-111111111111',V='22222222-2222-4222-8222-222222222222',
      NEW='33333333-3333-4333-8333-333333333333';
const SHA='a'.repeat(40), PSHA='b'.repeat(40), VSHA='c'.repeat(40);
const DB='3a5da994-77d2-4e4c-a090-e8493abbbcc2';
const BRANCH='release/jarvis-v3-preview-p8';
const ALIAS='https://feature-control-theme.meccartplace.pages.dev';
function proof(phase,branch=BRANCH){
 const now=Date.now(),jarvis=branch===BRANCH;
 return {ok:true,phase,project:'meccartplace',sourceBranch:branch,authorizedCommit:SHA,deployBranch:'feature/control-theme',
   databaseId:DB,previousPreview:V,production:{id:P,commit:PSHA},current:{id:phase==='pre'?V:NEW,commit:phase==='pre'?VSHA:SHA,alias:ALIAS},
   rolloutReady:true,schema:{through:jarvis?'016+jarvis_tasks':'016',fingerprint:'d'.repeat(64),
    ...(jarvis?{jarvis:{migrationSha256:'bb84ffde530b9ce1289326c16917ef2f39bf34b003284390e02c9f55372b5c6e',columns:19,explicitIndexes:3}}:{})},
   ...(jarvis?{jarvis:{project:{flag:'OFF',enabled:'0',localDev:'absent'},deployed:{flag:'OFF',enabled:'0',localDev:'absent'},queueRows:0}}:{}),
   worker:{name:'meccartplace-automation-preview',deploymentId:P,versionId:V,databaseId:DB,scheduledOnly:true,cronCount:0},
   quiet:{verified:true,observedMs:1201000,checkedAt:now,lastHeartbeat:now-1300000,activeLocks:0}};
}
const scriptText=readFileSync(SCRIPT,'utf8');
function run(t,{branch=BRANCH,confirm=true,prior=true,publicar=true,marker,preChange,postChange,legacyJarvis=false,sameToken=false}={}){
 const folder=mkdtempSync(join(tmpdir(),'jarvis-gate-draft-fake-'));
 t.after(()=>{if(existsSync(folder))rmSync(folder,{recursive:true,force:true});});
 const wrapper=join(folder,'deploy-preview.ps1'),runner=join(folder,'runner.ps1'),calls=join(folder,'calls.txt');
 writeFileSync(wrapper,scriptText);
 const pre=proof('pre',branch),post=proof('post',branch);
 if(preChange)preChange(pre);if(postChange)postChange(post);
 writeFileSync(join(folder,'pre.json'),JSON.stringify(pre));writeFileSync(join(folder,'post.json'),JSON.stringify(post));
 const esc=s=>"'"+String(s).replaceAll("'","''")+"'";
 const input=['-RamoFonte',esc(branch),...(publicar?['-Publicar','-ConfirmarPreview']:[]),...(confirm?['-ConfirmarJarvisOff']:[]),
   '-CommitEsperado',esc(SHA),'-ProducaoDeploymentEsperado',esc(P),'-PreviewDeploymentAnterior',esc(V),
   ...(prior?['-ProducaoCommitEsperado',esc(PSHA),'-PreviewCommitAnterior',esc(VSHA)]:[])].join(' ');
 // Every native command in the wrapper is masked by functions in this isolated
 // PowerShell process. PATH only System32; no actual git/node/npx invocation.


 const fake=[
 "$ErrorActionPreference='Stop'",
 "$env:PATH=$env:SystemRoot+'\\System32'",
 "$env:CLOUDFLARE_ACCOUNT_ID='"+'a'.repeat(32)+"'",
 "$env:MECCARTPLACE_PREFLIGHT_TOKEN='fixture-read-only-not-real'",
 "$env:CLOUDFLARE_API_TOKEN='"+(sameToken?'fixture-read-only-not-real':'fixture-deploy-not-real')+"'",
 "$source="+esc(branch),"$sha="+esc(SHA),"$calls="+esc(calls),"$base="+esc(folder),
 "$marker="+(marker===undefined?(branch===BRANCH?'$true':'$false'):(marker?'$true':'$false')),
 "$legacyJarvis="+(legacyJarvis?'$true':'$false'),
 "function global:git { $global:LASTEXITCODE=0; Add-Content -LiteralPath $calls -Value ('git '+($args -join ' ')); switch ($args[0]) { 'branch' { $source } 'rev-parse' { $sha } 'status' {} 'remote' { 'https://github.com/eleverteproducoes/meccartplace.git' } 'ls-remote' { $sha+[char]9+'refs/heads/'+$source } default { throw 'Unexpected mock git' } }}",
 "function global:node { $global:LASTEXITCODE=0; Add-Content -LiteralPath $calls -Value ('node '+$args[0]+' '+$args[1]); if ($args[0] -eq '--test') { return }; if ($args[0] -like '*stage-preview.mjs') { $dest=$args[1]; New-Item -ItemType Directory -Path $dest|Out-Null; if($legacyJarvis){New-Item -ItemType Directory -Path (Join-Path $dest 'functions/api/jarvis') -Force|Out-Null}; @{localValidationOnly=$marker;commit=$sha;sourceBranch=$source;project='meccartplace';deployBranch='feature/control-theme';alias='https://feature-control-theme.meccartplace.pages.dev';databaseId='3a5da994-77d2-4e4c-a090-e8493abbbcc2';publicFiles=177}|ConvertTo-Json -Compress;return }; if ($args[0] -like '*preflight-preview.mjs') { Get-Content -Raw -LiteralPath (Join-Path $base ($args[1]+'.json'));return };throw 'Unexpected mock node' }",
 "function global:npx.cmd { $global:LASTEXITCODE=0; if(Test-Path Env:MECCARTPLACE_PREFLIGHT_TOKEN){throw 'Synthetic read credential leaked to mock deployment'}; Add-Content -LiteralPath $calls -Value ('MOCK_DEPLOY '+($args -join ' ')) }",
 "try { & "+esc(wrapper)+" "+input+"; exit 0 } catch { Write-Output ('BLOCK: '+$_.Exception.Message);exit 17 }"
 ].join('\r\n');
 writeFileSync(runner,fake);
 const exe=join(process.env.SystemRoot,'System32','WindowsPowerShell','v1.0','powershell.exe');
 // Child receives a minimal environment; no real Cloudflare/Git credentials.
 const env={SystemRoot:process.env.SystemRoot,WINDIR:process.env.WINDIR,ComSpec:process.env.ComSpec,
   TEMP:folder,TMP:folder,PATH:join(process.env.SystemRoot,'System32'),PSModulePath:process.env.PSModulePath||''};
 // Script expects a tests directory before mocked node tests invocation.
 const {mkdirSync}=awaitImportNotNeeded();
 mkdirSync(join(folder,'tests'));
 const r=spawnSync(exe,['-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-File',runner],{cwd:folder,env,encoding:'utf8',timeout:15000});
 assert.equal(r.error,undefined,JSON.stringify(r.error));
 const log=existsSync(calls)?readFileSync(calls,'utf8'):'';
 return {status:r.status,text:r.stdout+r.stderr,log,deployed:log.includes('MOCK_DEPLOY')};
}
// No runtime test dependency except Node standard library.
import {mkdirSync} from 'node:fs';
function awaitImportNotNeeded(){return {mkdirSync};}
test('default no Jarvis permission: block before any native command',t=>{
 const r=run(t,{confirm:false});
 assert.notEqual(r.status,0);assert.match(r.text,/permissao OFF separada/);assert.equal(r.log,'');
});
test('case variant, old branch with new permission, and missing prior SHAs block before commands',t=>{
 for(const args of [{branch:BRANCH.toUpperCase()},{branch:'feature/control-theme',prior:false},{prior:false}]){
   const r=run(t,args);assert.notEqual(r.status,0);assert.equal(r.log,'');
 }
});
test('Jarvis local validation still requires true marker and never preflights',t=>{
 const r=run(t,{confirm:false,publicar:false,prior:false});
 assert.equal(r.status,0,r.text);assert.equal(r.deployed,false);assert.ok(!r.log.includes('preflight'));
});
test('explicit exact Jarvis OFF permission passes only complete synthetic pre/postflight',t=>{
 const r=run(t);
 assert.equal(r.status,0,r.text);assert.equal(r.deployed,true);
 assert.match(r.log,/MOCK_DEPLOY --yes wrangler@4\.173\.1 pages deploy public --project-name meccartplace --branch feature\/control-theme --commit-hash a{40} --commit-dirty=false/);
 assert.match(r.log,/node scripts\\preflight-preview\.mjs post/);
});
test('bad preflight, false staging marker, mixed credentials block mock deployment',t=>{
 const changes=[
   {marker:false},{sameToken:true},{preChange:p=>p.schema.through='016'},{preChange:p=>p.schema.jarvis.migrationSha256='e'.repeat(64)},
   {preChange:p=>p.schema.jarvis.columns='19'},{preChange:p=>p.jarvis.queueRows=1},{preChange:p=>p.jarvis.queueRows='0'},
   {preChange:p=>p.jarvis.project.flag='ON'},{preChange:p=>p.jarvis.deployed.enabled='1'},{preChange:p=>delete p.jarvis.deployed.localDev},
   {preChange:p=>p.worker.cronCount=1},{preChange:p=>p.quiet.observedMs=1190000},{preChange:p=>p.quiet.activeLocks=1},
   {preChange:p=>p.quiet.checkedAt-=300000},{preChange:p=>p.production.commit='e'.repeat(40)},
   {preChange:p=>p.current.commit='e'.repeat(40)},{preChange:p=>p.authorizedCommit='e'.repeat(40)},
   {preChange:p=>p.sourceBranch='feature/control-theme'}
 ];
 for(const args of changes){const r=run(t,args);assert.notEqual(r.status,0,r.text);assert.equal(r.deployed,false,r.log);}
});
test('postflight mismatch diagnoses once; never invokes second deployment',t=>{
 for(const alter of [p=>p.jarvis.queueRows=1,p=>p.jarvis.deployed.enabled='1',p=>p.schema.fingerprint='e'.repeat(64),p=>p.worker.versionId=NEW,p=>p.current.id=V]){
   const r=run(t,{postChange:alter});assert.notEqual(r.status,0,r.text);assert.equal((r.log.match(/MOCK_DEPLOY/g)||[]).length,1);
 }
});
test('legacy approved branch unchanged; Jarvis artifact on legacy branch cannot bypass OFF permission',t=>{
 const opt={branch:'feature/control-theme',confirm:false,prior:false};
 const r=run(t,opt);assert.equal(r.status,0,r.text);assert.equal(r.deployed,true);
 const blocked=run(t,{...opt,legacyJarvis:true});assert.notEqual(blocked.status,0);assert.equal(blocked.deployed,false);
});