// Build a Pages deployment from tracked blobs only. Neither the working tree nor
// ignored files participate. Functions and their imports stay outside public/.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, realpathSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';

const publicRoots = new Set(['index.html','privacidade.html','termos.html','robots.txt','sitemap.xml','_headers','_routes.json']);
const allowedAsset = /\.(?:css|js|mjs|png|jpe?g|webp|svg|gif|ico|woff2?|webmanifest)$/i;
const normalPath = value => value.split('/').every(part => part && !part.startsWith('.') && !/[\\:\x00-\x1f]/.test(part));
const git = (repo,args) => execFileSync('git',args,{cwd:repo,maxBuffer:40*1024*1024});
const under = (parent,child) => {
  const value=relative(parent,child);
  return value===''||(!isAbsolute(value)&&value!=='..'&&!value.startsWith('..'+sep));
};
function destinations(path){
  if(!normalPath(path))return [];
  if(publicRoots.has(path)||/^produto\/[a-z0-9-]+\.html$/.test(path))return ['public/'+path];
  if(path.startsWith('assets/')&&allowedAsset.test(path)&&!/(?:-backup|-anterior|-ajuste)\./i.test(path))return [path,'public/'+path];
  if(path.startsWith('functions/')&&/\.js$/.test(path))return [path];
  if(path.startsWith('lib/')&&(/\.(js|mjs)$/.test(path)||path==='lib/vendor/webauthn.LICENSE.txt'))return [path];
  if(path==='wrangler.toml')return [path];
  return [];
}
export function stagePreview({repo=process.cwd(),out,revision='HEAD'}){
  if(!out)throw Error('Informe a pasta temporária de staging.');
  repo=realpathSync(git(repo,['rev-parse','--show-toplevel']).toString().trim());
  out=resolve(out);
  if(under(repo,out))throw Error('O staging deve ficar fora do repositório.');
  mkdirSync(out,{recursive:true});
  out=realpathSync(out);
  if(under(repo,out)||readdirSync(out).length)throw Error('Staging deve ser externo e vazio.');
  const commit=git(repo,['rev-parse','--verify',revision+'^{commit}']).toString().trim();
  const files=git(repo,['ls-tree','-r','-z','--full-tree',commit]).toString('utf8').split('\0').filter(Boolean);
  let count=0;
  const staged=new Set();
  for(const record of files){
    const tab=record.indexOf('\t'),path=record.slice(tab+1),[mode,kind,oid]=record.slice(0,tab).split(' ');
    const targets=destinations(path);
    if(!targets.length)continue;
    if(kind!=='blob'||!['100644','100755'].includes(mode))throw Error('Arquivo não regular no deploy: '+path);
    let bytes=git(repo,['cat-file','blob',oid]);
    if(path==='wrangler.toml'){
      const text=bytes.toString('utf8'),output=/^pages_build_output_dir\s*=\s*"\."\s*$/m;
      if(!/^name\s*=\s*"meccartplace"\s*$/m.test(text)||!output.test(text)||
         !/\[\[env\.preview\.d1_databases\]\][\s\S]*?database_name\s*=\s*"meccartplace-preview"/.test(text))
        throw Error('Configuração Pages Preview divergente; revise wrangler.toml.');
      bytes=Buffer.from(text.replace(output,'pages_build_output_dir = "./public"'));
    }
    for(const target of targets){
      const dest=join(out,target);
      if(!under(out,dest)||staged.has(target.toLowerCase()))throw Error('Caminho de staging inválido: '+target);
      mkdirSync(dirname(dest),{recursive:true});
      writeFileSync(dest,bytes,{flag:'wx'});
      staged.add(target.toLowerCase());
      if(target.startsWith('public/'))count++;
    }
  }
  for(const required of [...publicRoots].map(x=>'public/'+x).concat(['wrangler.toml','functions/index.js'])){
    if(!existsSync(join(out,required)))throw Error('Arquivo obrigatório ausente: '+required);
  }
  return {commit,publicFiles:count,stage:out};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
  const [out,revision]=process.argv.slice(2);
  try{console.log(JSON.stringify(stagePreview({out,revision})));}catch(e){console.error(e.message);process.exitCode=1;}
}
