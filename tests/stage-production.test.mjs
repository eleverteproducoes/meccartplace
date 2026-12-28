import {test} from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdirSync,mkdtempSync,writeFileSync,readFileSync,existsSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,dirname,relative,isAbsolute} from 'node:path';
import {production,productionConfig,stageProduction} from '../scripts/stage-production.mjs';
const config=[
 'name = "meccartplace"','pages_build_output_dir = "."','compatibility_date = "2026-12-10"',
 '[[env.production.d1_databases]]','database_id = "'+production.databaseId+'"','binding = "TRAFFIC_DB"','database_name = "meccartplace-traffic"',
 '[[env.preview.d1_databases]]','database_id = "3a5da994-77d2-4e4c-a090-e8493abbbcc2"','binding = "TRAFFIC_DB"','database_name = "meccartplace-preview"'
].join('\n')+'\n';
function fixture(t){
 const temp=tmpdir(),base=mkdtempSync(join(temp,'mc-prod-stage-test-')),repo=join(base,'repo'),out=join(base,'stage');
 t.after(()=>{const path=relative(temp,base);assert.ok(path.startsWith('mc-prod-stage-test-')&&!isAbsolute(path));rmSync(base,{recursive:true,force:true});});
 mkdirSync(repo);
 const git=(...args)=>execFileSync('git',args,{cwd:repo,stdio:['ignore','pipe','pipe']}).toString().trim();
 const put=(file,content='fixture')=>{const p=join(repo,file);mkdirSync(dirname(p),{recursive:true});writeFileSync(p,content);};
 git('init','-q','-b','main');git('config','user.email','test@example.invalid');git('config','user.name','Test');
 for(const file of ['index.html','privacidade.html','termos.html','robots.txt','sitemap.xml','_headers','_routes.json','produto/redmi-buds-6-play.html','assets/logo.svg','assets/app.js','assets/product-pages/earbuds.webp','functions/index.js','lib/model.js','index-backup.html','doc.zip','assets/file.zip','assets/raw.mp4','assets/private/key.js','assets/token.js','deploy secreto','tests/test.js','infra/db.sql','automation-worker/index.js','.env','assets/.env.js'])put(file);
 put('wrangler.toml',config);
 git('add','-A');git('commit','-qm','fixture');
 return {repo,out,git,put};
}
test('production staging only committed blobs, exact binding, no Preview config or sensitive/loose files',t=>{
 const {repo,out,git,put}=fixture(t);
 const revision=git('rev-parse','HEAD');
 put('index.html','dirty');put('assets/local.js');put('functions/local.js');put('rascunho.zip');
 const result=stageProduction({repo,out,revision});
 assert.equal(result.commit,revision);assert.equal(result.branch,'main');assert.equal(result.publicFiles,11);
 assert.equal(result.database,'meccartplace-traffic');assert.equal(readFileSync(join(out,'public/index.html'),'utf8'),'fixture');
 for(const path of ['public/functions/index.js','public/lib/model.js','public/index-backup.html','public/doc.zip','public/assets/file.zip','public/assets/raw.mp4','public/assets/private/key.js','public/assets/token.js','public/deploy secreto','public/tests/test.js','public/infra/db.sql','public/.env','public/assets/.env.js','public/assets/local.js','functions/local.js','public/rascunho.zip','public/wrangler.toml','automation-worker/index.js'])assert.equal(existsSync(join(out,path)),false,path);
 assert.ok(existsSync(join(out,'functions/index.js')));assert.ok(existsSync(join(out,'lib/model.js')));assert.ok(existsSync(join(out,'assets/app.js')));
 const staged=readFileSync(join(out,'wrangler.toml'),'utf8');
 assert.match(staged,/pages_build_output_dir = "\.\/public"/);
 assert.match(staged,/database_name = "meccartplace-traffic"/);
 assert.ok(staged.includes(production.databaseId));assert.ok(!staged.includes('preview'));
 assert.throws(()=>stageProduction({repo,out,revision}),/empty/);
 assert.throws(()=>stageProduction({repo,out:join(repo,'inside'),revision}),/outside/);
});
test('production config fails closed on mutated project, id, binding, duplicate, wrong section or output',()=>{
 for(const text of [
  config.replace('name = "meccartplace"','name = "another"'),
  config.replace(production.databaseId,'wrong-id'),
  config.replace('database_name = "meccartplace-traffic"','database_name = "meccartplace-preview"'),
  config.replace('binding = "TRAFFIC_DB"','binding = "OTHER_DB"'),
  config+'database_name = "another"\n',
  config+'[[env.production.d1_databases]]\n',
  config.replace('env.production','env.other'),
  config.replace('pages_build_output_dir = "."','pages_build_output_dir = "another"')
 ])assert.throws(()=>productionConfig(text));
});
test('main-only production stage, candidate available only in explicit local mode',t=>{
 const {repo,out,git}=fixture(t);
 git('switch','-c','release/production-c4');
 assert.throws(()=>stageProduction({repo,out}),/Expected branch main/);
 const result=stageProduction({repo,out,candidate:true});
 assert.equal(result.dryRun,true);
 git('switch','-c','unreviewed');
 assert.throws(()=>stageProduction({repo,out:join(out,'other'),candidate:true}),/Expected branch release\/production-c4/);
});
