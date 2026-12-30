// Preview Pages staging: tracked Git blobs only; no working tree, SQL, credentials or video.
// No network/deployment functionality. deploy-preview.ps1 adds the publish gates.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, realpathSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';

export const preview = Object.freeze({
  project: 'meccartplace',
  repository: 'eleverteproducoes/meccartplace',
  sourceBranches: Object.freeze(['feature/command-center','feature/multiagent-preview','feature/control-theme','feature/admin-obsidiana']),
  // Jarvis sources never belong to legacy release authorization.
  localOnlySourceBranches: Object.freeze(['release/jarvis-v3-preview-p8','release/jarvis-v3-preview-p10a1']),
  productionBranch: 'main',
  deployBranch: 'feature/control-theme',
  alias: 'https://feature-control-theme.meccartplace.pages.dev',
  binding: 'TRAFFIC_DB',
  database: 'meccartplace-preview',
  databaseId: '3a5da994-77d2-4e4c-a090-e8493abbbcc2',
  productionDatabase: 'meccartplace-traffic',
  productionDatabaseId: 'c9d90dd4-8bcb-4a92-b1e6-c168991863c7',
});
const publicRoots = new Set(['index.html','privacidade.html','termos.html','robots.txt','sitemap.xml','_headers','_routes.json']);
const allowedAsset = /\.(?:css|js|mjs|png|jpe?g|webp|svg|gif|ico|woff2?|webmanifest)$/i;
const excluded = /(?:-backup|-anterior|-ajuste)\.|(?:^|\/)(?:secrets?|private|credentials?|tokens?|api[-_]?keys?|passwords?|backups?|rascunhos?)(?:[./_-]|$)/i;
const normalPath = value => value.split('/').every(part => part && !part.startsWith('.') && !/[\\:\x00-\x1f]/.test(part) && !/[. ]$/.test(part) && !/^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(part));
const git = (repo,args) => execFileSync('git',args,{cwd:repo,maxBuffer:40*1024*1024});
const under = (parent,child) => {
  const value=relative(parent,child);
  return value===''||(!isAbsolute(value)&&value!=='..'&&!value.startsWith('..'+sep));
};
function destinations(path){
  if(!normalPath(path)||excluded.test(path))return [];
  if(publicRoots.has(path)||/^produto\/[a-z0-9-]+\.html$/.test(path))return ['public/'+path];
  // Assets are both compilation imports and published resources; server code only outside public/.
  if(path.startsWith('assets/')&&allowedAsset.test(path))return [path,'public/'+path];
  if(path.startsWith('functions/')&&/\.js$/.test(path))return [path];
  if(path.startsWith('lib/')&&(/\.(js|mjs)$/.test(path)||path==='lib/vendor/webauthn.LICENSE.txt'))return [path];
  if(path==='wrangler.toml')return [path];
  return [];
}

// Deliberately strict parser for the repository's string-only Pages TOML. No unreviewed
// options/extra bindings/sections are accepted. The staged config physically omits production.
export function previewConfig(text){
  const sections=new Map([['root',new Map()]]);
  let current=sections.get('root');
  for(const raw of text.replace(/^\uFEFF/,'').split(/\r?\n/)){
    const line=raw.trim();
    if(!line||line.startsWith('#'))continue;
    const header=/^\[\[(env\.(?:production|preview)\.d1_databases)\]\]$/.exec(line);
    if(header){
      if(sections.has(header[1]))throw Error('Seção D1 duplicada.');
      current=new Map();sections.set(header[1],current);continue;
    }
    const pair=/^([a-z_]+)\s*=\s*"([^"\\\r\n]*)"(?:\s*#.*)?$/.exec(line);
    if(!pair||current.has(pair[1]))throw Error('Configuração Pages inesperada ou duplicada.');
    current.set(pair[1],pair[2]);
  }
  const root=sections.get('root'), target=sections.get('env.preview.d1_databases'), production=sections.get('env.production.d1_databases');
  const validBinding=(config,name,id)=>config?.size===3&&config.get('binding')===preview.binding&&config.get('database_name')===name&&config.get('database_id')===id;
  if(root.size!==3||root.get('name')!==preview.project||!['.','public','./public'].includes(root.get('pages_build_output_dir'))||
      !/^\d{4}-\d{2}-\d{2}$/.test(root.get('compatibility_date')||'')||!validBinding(target,preview.database,preview.databaseId)||
      !validBinding(production,preview.productionDatabase,preview.productionDatabaseId))
    throw Error('Configuração Pages/D1 Preview ou produção divergente. Sem staging.');
  return [
    'name = "'+preview.project+'"',
    'pages_build_output_dir = "./public"',
    'compatibility_date = "'+root.get('compatibility_date')+'"','',
    '[[env.preview.d1_databases]]',
    'database_id = "'+preview.databaseId+'"',
    'binding = "'+preview.binding+'"',
    'database_name = "'+preview.database+'"','',
  ].join('\n');
}

export function validatePreviewRoutes(text){
  let routes;
  try{routes=JSON.parse(text.replace(/^\uFEFF/,''));}catch{throw Error('Rotas do Preview inválidas.');}
  // An unreviewed exclude must not bypass middleware for admin/API endpoints.
  if(!routes||Object.keys(routes).sort().join(',')!=='exclude,include,version'||routes.version!==1||
    !Array.isArray(routes.include)||routes.include.length!==1||routes.include[0]!=='/*'||
    !Array.isArray(routes.exclude)||routes.exclude.length!==2||[...routes.exclude].sort().join(',')!=='/assets/*,/robots.txt')
    throw Error('Rotas do Preview divergentes; proteção do middleware não confirmada.');
}

export function stagePreview({repo=process.cwd(),out,revision='HEAD',sourceBranch}={}){
  if(!out)throw Error('Informe a pasta temporária de staging.');
  repo=realpathSync(git(repo,['rev-parse','--show-toplevel']).toString().trim());
  const branch=git(repo,['branch','--show-current']).toString().trim();
  const localValidationOnly=preview.localOnlySourceBranches.includes(branch);
  if((!preview.sourceBranches.includes(branch)&&!localValidationOnly)||(sourceBranch!==undefined&&sourceBranch!==branch))throw Error('Ramo fonte não autorizado para Preview. Sem staging.');
  if(branch==='release/jarvis-v3-preview-p10a1'&&(sourceBranch!==branch||!/^[a-f0-9]{40}$/.test(revision)))throw Error('Jarvis P10A exige ramo e SHA completos autorizados.');
  if(revision!=='HEAD'&&!/^[a-f0-9]{40}$/.test(revision))throw Error('Informe HEAD ou o SHA completo autorizado.');
  const commit=git(repo,['rev-parse','--verify',revision+'^{commit}']).toString().trim();
  if(commit!==git(repo,['rev-parse','HEAD']).toString().trim())throw Error('SHA autorizado divergente de HEAD. Sem staging.');
  // Validate security-relevant tracked blobs before creating output.
  const config=previewConfig(git(repo,['show',commit+':wrangler.toml']).toString('utf8'));
  validatePreviewRoutes(git(repo,['show',commit+':_routes.json']).toString('utf8'));
  out=resolve(out);
  if(under(repo,out))throw Error('O staging deve ficar fora do repositório.');
  mkdirSync(out,{recursive:true});
  out=realpathSync(out);
  if(under(repo,out)||readdirSync(out).length)throw Error('Staging deve ser externo e vazio.');
  const files=git(repo,['ls-tree','-r','-z','--full-tree',commit]).toString('utf8').split('\0').filter(Boolean);
  let count=0;
  const staged=new Set();
  for(const record of files){
    const tab=record.indexOf('\t'),path=record.slice(tab+1),[mode,kind,oid]=record.slice(0,tab).split(' ');
    const targets=destinations(path);
    if(!targets.length)continue;
    if(kind!=='blob'||!['100644','100755'].includes(mode))throw Error('Arquivo não regular no deploy: '+path);
    const bytes=path==='wrangler.toml'?Buffer.from(config):git(repo,['cat-file','blob',oid]);
    for(const target of targets){
      const dest=join(out,target);
      if(!under(out,dest)||staged.has(target.toLowerCase()))throw Error('Caminho de staging inválido: '+target);
      mkdirSync(dirname(dest),{recursive:true});
      writeFileSync(dest,bytes,{flag:'wx'});
      staged.add(target.toLowerCase());
      if(target.startsWith('public/'))count++;
    }
  }
  const jarvisRequired=localValidationOnly?['functions/admin/jarvis/enqueue.js','functions/admin/jarvis/status.js','functions/api/jarvis/enqueue.js','functions/api/jarvis/status.js','functions/api/jarvis/next.js','functions/api/jarvis/complete.js','lib/jarvis-http.js','lib/jarvis-policy.js','lib/jarvis-tasks.js']:[];
  for(const required of [...publicRoots].map(x=>'public/'+x).concat(['wrangler.toml','functions/index.js','functions/_middleware.js','functions/admin/_middleware.js'],jarvisRequired)){
    if(!existsSync(join(out,required)))throw Error('Arquivo obrigatório ausente: '+required);
  }
  return {commit,sourceBranch:branch,deployBranch:preview.deployBranch,alias:preview.alias,project:preview.project,database:preview.database,databaseId:preview.databaseId,publicFiles:count,stage:out,localValidationOnly};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
  const [out,revision,sourceBranch,...extra]=process.argv.slice(2);
  try{if(extra.length)throw Error('Argumentos adicionais inesperados.');console.log(JSON.stringify(stagePreview({out,revision,sourceBranch})));}catch(e){console.error(e.message);process.exitCode=1;}
}
