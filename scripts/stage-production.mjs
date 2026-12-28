// Production Pages staging: tracked blobs only; no working-tree files, SQL, secrets or video.
// This helper has no network/deployment functionality. The PowerShell wrapper enforces Gate B.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, realpathSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';

export const production = Object.freeze({
  project: 'meccartplace',
  branch: 'main',
  candidate: 'release/production-c4',
  binding: 'TRAFFIC_DB',
  database: 'meccartplace-traffic',
  databaseId: 'c9d90dd4-8bcb-4a92-b1e6-c168991863c7',
});
const publicRoots = new Set(['index.html','privacidade.html','termos.html','robots.txt','sitemap.xml','_headers','_routes.json']);
const assetExtension = /\.(?:css|js|mjs|png|jpe?g|webp|svg|gif|ico|woff2?|webmanifest)$/i;
const normalPath = value => value.split('/').every(part => part && !part.startsWith('.') && !/[\\:\x00-\x1f]/.test(part));
const git = (repo,args) => execFileSync('git',args,{cwd:repo,maxBuffer:60*1024*1024});
const under = (parent,child) => {
  const value=relative(parent,child);
  return value===''||(!isAbsolute(value)&&value!=='..'&&!value.startsWith('..'+sep));
};
function destinations(path){
  if(!normalPath(path))return [];
  if(publicRoots.has(path)||/^produto\/[a-z0-9-]+\.html$/.test(path)) return ['public/'+path];
  // Existing compiled/local assets only. No backup, private or export files.
  if(path.startsWith('assets/')&&assetExtension.test(path)&&!/(?:-backup|-anterior|-ajuste)\.|(?:^|\/)(?:secrets?|private|credentials?|tokens?)(?:[./-]|$)/i.test(path)) return [path,'public/'+path];
  if(path.startsWith('functions/')&&/\.js$/.test(path)) return [path];
  if(path.startsWith('lib/')&&(/\.(js|mjs)$/.test(path)||path==='lib/vendor/webauthn.LICENSE.txt')) return [path];
  if(path==='wrangler.toml')return [path];
  return [];
}

// Deliberately strict configuration parser for this repository's string-only Pages TOML.
// Unreviewed options, duplicate sections/bindings and changed database IDs fail closed.
export function productionConfig(text){
  const sections=new Map([['root',new Map()]]);
  let current=sections.get('root');
  for(const raw of text.replace(/^\uFEFF/,'').split(/\r?\n/)){
    const line=raw.trim();
    if(!line||line.startsWith('#'))continue;
    const header=/^\[\[(env\.(?:production|preview)\.d1_databases)\]\]$/.exec(line);
    if(header){
      if(sections.has(header[1]))throw Error('Duplicate D1 section.');
      current=new Map();sections.set(header[1],current);continue;
    }
    const pair=/^([a-z_]+)\s*=\s*"([^"\\\r\n]*)"(?:\s*#.*)?$/.exec(line);
    if(!pair||current.has(pair[1]))throw Error('Unexpected or duplicate Pages config.');
    current.set(pair[1],pair[2]);
  }
  const root=sections.get('root'), target=sections.get('env.production.d1_databases'), alternate=sections.get('env.preview.d1_databases');
  if(!target||root.size!==3||root.get('name')!==production.project||
      !['.','./public','public'].includes(root.get('pages_build_output_dir'))||
      !/^\d{4}-\d{2}-\d{2}$/.test(root.get('compatibility_date')||'')||
      target.size!==3||target.get('binding')!==production.binding||target.get('database_name')!==production.database||
      target.get('database_id')!==production.databaseId)throw Error('Production Pages/D1 config diverges from approved binding.');
  if(alternate&&(alternate.size!==3||alternate.get('binding')!==production.binding||
      alternate.get('database_name')!=='meccartplace-preview'||
      alternate.get('database_id')!=='3a5da994-77d2-4e4c-a090-e8493abbbcc2'))throw Error('Unexpected Preview D1 config.');
  return [
    'name = "'+production.project+'"',
    'pages_build_output_dir = "./public"',
    'compatibility_date = "'+root.get('compatibility_date')+'"','',
    '[[env.production.d1_databases]]',
    'database_id = "'+production.databaseId+'"',
    'binding = "'+production.binding+'"',
    'database_name = "'+production.database+'"','',
  ].join('\n');
}

export function stageProduction({repo=process.cwd(),out,revision='HEAD',candidate=false}){
  if(!out)throw Error('Provide an external staging directory.');
  repo=realpathSync(git(repo,['rev-parse','--show-toplevel']).toString().trim());
  const branch=git(repo,['branch','--show-current']).toString().trim();
  const expected=candidate?production.candidate:production.branch;
  if(branch!==expected)throw Error('Expected branch '+expected+'; current '+branch+'.');
  const commit=git(repo,['rev-parse','--verify',revision+'^{commit}']).toString().trim();
  if(commit!==git(repo,['rev-parse','HEAD']).toString().trim())throw Error('Revision is not HEAD.');
  // Validate the committed configuration before writing any staging file.
  const config=productionConfig(git(repo,['show',commit+':wrangler.toml']).toString('utf8'));
  out=resolve(out);
  if(under(repo,out))throw Error('Staging must be outside the repository.');
  mkdirSync(out,{recursive:true});
  out=realpathSync(out);
  if(under(repo,out)||readdirSync(out).length)throw Error('Staging must be external and empty.');
  const files=git(repo,['ls-tree','-r','-z','--full-tree',commit]).toString('utf8').split('\0').filter(Boolean);
  let publicFiles=0;
  const staged=new Set();
  for(const record of files){
    const tab=record.indexOf('\t'),path=record.slice(tab+1),[mode,kind,oid]=record.slice(0,tab).split(' ');
    const targets=destinations(path);
    if(!targets.length)continue;
    if(kind!=='blob'||!['100644','100755'].includes(mode))throw Error('Nonregular deployment file: '+path);
    const bytes=path==='wrangler.toml'?Buffer.from(config):git(repo,['cat-file','blob',oid]);
    for(const target of targets){
      const dest=join(out,target);
      if(!under(out,dest)||staged.has(target.toLowerCase()))throw Error('Invalid staging path: '+target);
      mkdirSync(dirname(dest),{recursive:true});
      writeFileSync(dest,bytes,{flag:'wx'});
      staged.add(target.toLowerCase());
      if(target.startsWith('public/'))publicFiles++;
    }
  }
  for(const required of [...publicRoots].map(x=>'public/'+x).concat(['wrangler.toml','functions/index.js'])){
    if(!existsSync(join(out,required)))throw Error('Missing required file: '+required);
  }
  return {commit,branch,project:production.project,database:production.database,publicFiles,stage:out,dryRun:candidate};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
  const [out,revision,mode]=process.argv.slice(2);
  try{
    if(mode&&mode!=='--candidate')throw Error('Invalid mode.');
    console.log(JSON.stringify(stageProduction({out,revision,candidate:mode==='--candidate'})));
  }catch(e){console.error(e.message);process.exitCode=1;}
}
