import {test} from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdirSync,mkdtempSync,writeFileSync,readFileSync,existsSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,dirname} from 'node:path';
import {stagePreview} from '../scripts/stage-preview.mjs';

function fixture(t){
 const base=mkdtempSync(join(tmpdir(),'mc-stage-test-')),repo=join(base,'repo'),out=join(base,'stage');
 t.after(()=>rmSync(base,{recursive:true,force:true}));
 mkdirSync(repo);
 const git=(...args)=>execFileSync('git',args,{cwd:repo,stdio:['ignore','pipe','pipe']}).toString().trim();
 const put=(file,content='fixture')=>{const p=join(repo,file);mkdirSync(dirname(p),{recursive:true});writeFileSync(p,content);};
 git('init','-q');git('config','user.email','test@example.invalid');git('config','user.name','Test');
 for(const file of ['index.html','privacidade.html','termos.html','robots.txt','sitemap.xml','_headers','_routes.json','produto/produto.html','assets/logo.svg','assets/app.js','functions/index.js','lib/model.js','index-backup.html','documento.zip','assets/arquivo.zip','deploy secreto','tests/test.js','infra/db.sql','tools/secret.txt','.env','assets/.env.js'])put(file);
 put('wrangler.toml','name = "meccartplace"\npages_build_output_dir = "."\n[[env.preview.d1_databases]]\ndatabase_name = "meccartplace-preview"\n');
 git('add','-A');git('commit','-qm','fixture');
 return {repo,out,git,put};
}
test('staging inclui somente blobs da revisão e não publica código servidor, mídia bruta ou sobras',t=>{
 const {repo,out,git,put}=fixture(t);
 const revision=git('rev-parse','HEAD');
 put('index.html','alteração local não commitada');
 put('assets/local.js','não rastreado');
 put('functions/local.js','não rastreado');
 put('rascunho.zip','não rastreado');
 const result=stagePreview({repo,out,revision});
 assert.equal(result.commit,revision);
 assert.equal(result.publicFiles,10);
 assert.equal(readFileSync(join(out,'public/index.html'),'utf8'),'fixture');
 assert.equal(readFileSync(join(out,'public/assets/logo.svg'),'utf8'),'fixture');
 for(const path of ['public/functions/index.js','public/lib/model.js','public/index-backup.html','public/documento.zip','public/assets/arquivo.zip','public/deploy secreto','public/tests/test.js','public/infra/db.sql','public/.env','public/assets/.env.js','public/assets/local.js','functions/local.js','public/rascunho.zip','public/wrangler.toml']){
  assert.equal(existsSync(join(out,path)),false,path);
 }
 assert.ok(existsSync(join(out,'functions/index.js')));
 assert.ok(existsSync(join(out,'lib/model.js')));
 assert.ok(existsSync(join(out,'assets/app.js')));
 assert.match(readFileSync(join(out,'wrangler.toml'),'utf8'),/pages_build_output_dir = "\.\/public"/);
 assert.match(readFileSync(join(out,'wrangler.toml'),'utf8'),/meccartplace-preview/);
 assert.throws(()=>stagePreview({repo,out,revision}),/vazio/);
 assert.throws(()=>stagePreview({repo,out:join(repo,'inside'),revision}),/fora/);
});
test('staging falha fechado com configuração que aponta a outro banco ou projeto',t=>{
 const {repo,out,git,put}=fixture(t);
 put('wrangler.toml','name = "meccartplace"\npages_build_output_dir = "."\n[[env.preview.d1_databases]]\ndatabase_name = "meccartplace-traffic"\n');
 git('add','wrangler.toml');git('commit','-qm','wrong binding');
 assert.throws(()=>stagePreview({repo,out}),/divergente/);
});
