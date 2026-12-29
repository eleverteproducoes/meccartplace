import {test} from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdirSync,mkdtempSync,writeFileSync,readFileSync,existsSync,rmSync,symlinkSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,dirname,relative,isAbsolute,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {preview,previewConfig,stagePreview,validatePreviewRoutes} from '../scripts/stage-preview.mjs';

const config=[
 'name = "meccartplace"','pages_build_output_dir = "."','compatibility_date = "2026-12-10"',
 '[[env.production.d1_databases]]','database_id = "'+preview.productionDatabaseId+'"','binding = "TRAFFIC_DB"','database_name = "'+preview.productionDatabase+'"',
 '[[env.preview.d1_databases]]','database_id = "'+preview.databaseId+'"','binding = "TRAFFIC_DB"','database_name = "'+preview.database+'"'
].join('\n')+'\n';
const routes=JSON.stringify({version:1,include:['/*'],exclude:['/assets/*','/robots.txt']});
function fixture(t){
 const temp=tmpdir(),base=mkdtempSync(join(temp,'mc-preview-stage-test-')),repo=join(base,'repo'),out=join(base,'stage');
 t.after(()=>{const path=relative(temp,base);assert.ok(path.startsWith('mc-preview-stage-test-')&&!isAbsolute(path));rmSync(base,{recursive:true,force:true});});
 mkdirSync(repo);
 const git=(...args)=>execFileSync('git',args,{cwd:repo,stdio:['ignore','pipe','pipe']}).toString().trim();
 const put=(file,content='fixture')=>{const p=join(repo,file);mkdirSync(dirname(p),{recursive:true});writeFileSync(p,content);};
 const commit=()=>{git('add','-A');git('commit','-qm','fixture');return git('rev-parse','HEAD');};
 git('init','-q','-b','feature/command-center');git('config','user.email','test@example.invalid');git('config','user.name','Test');
 for(const file of ['index.html','privacidade.html','termos.html','robots.txt','sitemap.xml','_headers','produto/redmi-buds-6-play.html','assets/logo.svg','assets/app.js','assets/product-pages/earbuds.webp','functions/index.js','functions/_middleware.js','functions/admin/_middleware.js','lib/model.js','index-backup.html','doc.zip','assets/file.zip','assets/raw.mp4','assets/private/key.js','assets/token.js','assets/secret.json','lib/credentials.js','functions/private/foo.js','deploy secreto','tests/test.js','infra/db.sql','automation-worker/index.js','.env','assets/.env.js'])put(file);
 put('_routes.json',routes);put('wrangler.toml',config);const revision=commit();
 return {repo,out,git,put,commit,revision};
}

test('Preview staging only committed blobs and exact Preview binding; production binding and sensitive loose files excluded',t=>{
 const {repo,out,revision,put}=fixture(t);
 put('index.html','dirty');put('assets/local.js');put('functions/local.js');put('rascunho.zip');
 const result=stagePreview({repo,out,revision,sourceBranch:'feature/command-center'});
 assert.equal(result.commit,revision);assert.equal(result.sourceBranch,'feature/command-center');assert.equal(result.deployBranch,'feature/control-theme');
 assert.equal(result.alias,'https://feature-control-theme.meccartplace.pages.dev');assert.equal(result.databaseId,preview.databaseId);assert.equal(result.publicFiles,11);
 assert.equal(readFileSync(join(out,'public/index.html'),'utf8'),'fixture');
 for(const path of ['public/functions/index.js','public/lib/model.js','public/index-backup.html','public/doc.zip','public/assets/file.zip','public/assets/raw.mp4','public/assets/private/key.js','public/assets/token.js','public/deploy secreto','public/tests/test.js','public/infra/db.sql','public/.env','public/assets/.env.js','public/assets/local.js','functions/local.js','public/rascunho.zip','public/wrangler.toml','automation-worker/index.js','lib/credentials.js','functions/private/foo.js'])assert.equal(existsSync(join(out,path)),false,path);
 assert.ok(existsSync(join(out,'functions/admin/_middleware.js')));assert.ok(existsSync(join(out,'lib/model.js')));assert.ok(existsSync(join(out,'assets/app.js')));
 const staged=readFileSync(join(out,'wrangler.toml'),'utf8');
 assert.match(staged,/pages_build_output_dir = "\.\/public"/);assert.match(staged,/\[\[env\.preview\.d1_databases\]\]/);
 assert.ok(staged.includes(preview.databaseId));assert.ok(!staged.includes(preview.productionDatabaseId));assert.ok(!staged.includes('env.production'));
 assert.throws(()=>stagePreview({repo,out,revision}),/vazio/);
 assert.throws(()=>stagePreview({repo,out:join(repo,'inside'),revision}),/fora do repositório/);
});

test('Preview TOML fails closed on database UUID, extra or wrong environment, duplicate keys and unsafe output',()=>{
 for(const text of [config.replace('name = "meccartplace"','name = "another"'),config.replace(preview.databaseId,preview.productionDatabaseId),
   config.replace(preview.productionDatabaseId,preview.databaseId),config.replace('database_name = "meccartplace-preview"','database_name = "meccartplace-traffic"'),
   config.replace('binding = "TRAFFIC_DB"','binding = "OTHER_DB"'),config+'database_name = "another"\n',config+'[[env.preview.d1_databases]]\n',
   config.replace('env.preview','env.other'),config.replace('pages_build_output_dir = "."','pages_build_output_dir = "another"'),config+'[env.preview.vars]\nSECRET = "fake"\n',config.split('[[env.production.d1_databases]]')[0]+config.slice(config.indexOf('[[env.preview.d1_databases]]'))])assert.throws(()=>previewConfig(text));
 assert.doesNotThrow(()=>previewConfig(config.replace('pages_build_output_dir = "."','pages_build_output_dir = "./public"')));
});

test('Preview stage refuses main, detached/unknown source, mismatched expected source and stale or abbreviated SHA',t=>{
 const {repo,out,git,put,commit,revision}=fixture(t);
 assert.throws(()=>stagePreview({repo,out,sourceBranch:'feature/control-theme'}),/Ramo fonte/);
 assert.throws(()=>stagePreview({repo,out,revision:revision.slice(0,7)}),/SHA completo/);
 put('assets/app.js','new');commit();assert.throws(()=>stagePreview({repo,out,revision}),/divergente de HEAD/);
 git('switch','-c','main');assert.throws(()=>stagePreview({repo,out}),/Ramo fonte/);
 git('switch','-c','unreviewed');assert.throws(()=>stagePreview({repo,out}),/Ramo fonte/);
 git('checkout','--detach');assert.throws(()=>stagePreview({repo,out}),/Ramo fonte/);
});

test('Preview staging fails if route config bypasses admin middleware or if middleware is missing',t=>{
 const {repo,out,git,put,commit}=fixture(t);
 put('_routes.json',JSON.stringify({version:1,include:['/*'],exclude:['/assets/*','/robots.txt','/admin/*']}));
 commit();assert.throws(()=>stagePreview({repo,out}),/middleware/);assert.equal(existsSync(out),false);
 put('_routes.json',routes);git('rm','functions/admin/_middleware.js');commit();
 assert.throws(()=>stagePreview({repo,out}),/functions\/admin\/_middleware.js/);
 assert.throws(()=>validatePreviewRoutes('{broken'));assert.throws(()=>validatePreviewRoutes('{"version":1,"include":["/*"],"exclude":[]}'));
});

test('Preview staging rejects tracked links in the allowlist',t=>{
 const {repo,out,git,commit}=fixture(t);
 if(process.platform==='win32')return t.skip('symlink creation may need Windows permission');
 symlinkSync('../index.html',join(repo,'assets','linked.js'));commit();
 assert.throws(()=>stagePreview({repo,out}),/não regular/);
});

test('CLI entry point with real Git fixture, no remote, produces Preview-only manifest',t=>{
 const {repo,out,revision}=fixture(t);
 const script=resolve(fileURLToPath(new URL('../scripts/stage-preview.mjs',import.meta.url)));
 const output=execFileSync(process.execPath,[script,out,revision,'feature/command-center'],{cwd:repo}).toString();
 assert.equal(JSON.parse(output).databaseId,preview.databaseId);assert.equal(JSON.parse(output).deployBranch,preview.deployBranch);
});
