// Read-only Pages/D1/Worker preflight and postflight. Never changes settings, schema,
// deploys, pushes Git, or retries uncertain writes. Tests inject fake transport and clock.
import { resolve } from 'node:path';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { preview } from './stage-preview.mjs';
import { parseJarvisJSON } from '../lib/jarvis-tasks.js';

export const jarvisSourceBranch='release/jarvis-v3-preview-p8';
export const jarvisPilotSourceBranch='release/jarvis-v3-preview-p10a1';
const isJarvisBranch=branch=>branch===jarvisSourceBranch||branch===jarvisPilotSourceBranch;
const SHA=/^[a-f0-9]{40}$/;
const RECEIPT=/^[a-f0-9]{64}$/;
const PILOT_UUID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const validPilotId=id=>typeof id==='string'&&id.length===36&&PILOT_UUID.test(id);
const validReceipt=digest=>typeof digest==='string'&&digest.length===64&&RECEIPT.test(digest);
const validDeadline=deadline=>typeof deadline==='string'&&deadline.length===13&&/^[1-9][0-9]{12}$/.test(deadline)&&Number.isSafeInteger(Number(deadline));
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
// API examples contain HTTPS URLs; also accept the exact bare Pages hostname if returned.
// No prefix/suffix, credentials, ports, path or query matching.
const aliasHost=new URL(preview.alias).hostname;
const aliasMatches=value=>value===preview.alias||value===preview.alias+'/'||value===aliasHost;
const error=message=>{throw Error(message);};
const success=d=>d?.latest_stage?.name==='deploy'&&d.latest_stage.status==='success'&&d.is_skipped!==true;
const metadata=d=>d?.deployment_trigger?.metadata;
function unwrap(envelope){
  if(envelope?.success!==true||!envelope.result)error('Cloudflare não confirmou a leitura.');
  return envelope.result;
}
function validBinding(config,id){
  const list=config?.d1_databases;
  return list&&Object.keys(list).length===1&&list[preview.binding]?.id===id;
}
const owns=(value,key)=>value!==null&&typeof value==='object'&&Object.hasOwn(value,key);
// Only explicit Pages environment metadata proves OFF. Never echo secret values.
export function validateJarvisOff(config,strictPilot=false){
  const vars=config?.env_vars;
  if(!owns(config,'env_vars')||!vars||typeof vars!=='object'||Array.isArray(vars))
    error('Metadados de variaveis Jarvis nao confirmados. Sem deploy.');
  const off=key=>{
    if(!owns(vars,key))return 'absent';
    const v=vars[key];
    if(!v||v.type!=='plain_text'||v.value!=='0')error('Jarvis deve permanecer OFF. Sem deploy.');
    return '0';
  };
  if(owns(vars,'JARVIS_TOKEN'))error('Credencial Jarvis inesperada no Preview. Sem deploy.');
  // Even the old Jarvis gate refuses a surviving pilot configuration.
  const pilotRestricted=off('JARVIS_PILOT_RESTRICTED');
  if(owns(vars,'JARVIS_PILOT_TASK_ID')||owns(vars,'JARVIS_PILOT_EXPIRES_AT'))
    error('Escopo Jarvis piloto inesperado no Preview. Sem deploy.');
  return {flag:'OFF',enabled:off('JARVIS_ENABLED'),localDev:off('JARVIS_LOCAL_DEV'),
    ...(strictPilot?{pilotRestricted,pilotTaskId:'absent',pilotExpiresAt:'absent',token:'absent'}:{})};
}
// Shutdown exception is ONLY for the exact expired prior alias in explicit
// cleanup mode. The project configuration and the new deployment are strictly
// OFF, secret absent. Never deploy from an active or unbound prior pilot.
export function validateJarvisClosedAlias(config,{taskId,expiresAt},now){
 try { return validateJarvisOff(config,true); } catch {}
 const vars=config?.env_vars;
 if(!validPilotId(taskId)||!validDeadline(expiresAt)||!Number.isSafeInteger(now)||Number(expiresAt)>now||
    !owns(config,'env_vars')||!vars||typeof vars!=='object'||Array.isArray(vars))
  error('Janela anterior Jarvis ainda ativa ou nao confirmada. Sem deploy.');
 const exactPlain=(key,value)=>owns(vars,key)&&vars[key]?.type==='plain_text'&&vars[key].value===value;
 const off=key=>{
  if(!owns(vars,key))return 'absent';
  if(!exactPlain(key,'0'))error('Jarvis geral deve permanecer OFF. Sem deploy.');
  return '0';
 };
 if(!exactPlain('JARVIS_PILOT_RESTRICTED','1')||!exactPlain('JARVIS_PILOT_TASK_ID',taskId)||!exactPlain('JARVIS_PILOT_EXPIRES_AT',expiresAt)||
    (owns(vars,'JARVIS_TOKEN')&&vars.JARVIS_TOKEN?.type!=='secret_text'))
  error('Janela anterior Jarvis divergente. Sem deploy.');
 return {flag:'EXPIRED_PILOT',enabled:off('JARVIS_ENABLED'),localDev:off('JARVIS_LOCAL_DEV'),pilotRestricted:'1',
  pilotTaskId:taskId,pilotExpiresAt:expiresAt,token:owns(vars,'JARVIS_TOKEN')?'sealed':'absent'};
}
function validBuildConfig(build){
  if(!owns(build,'destination_dir'))return false;
  if(['public','./public'].includes(build.destination_dir))return true;
  // Empty API values mean no build is configured, not a public root destination.
  // Only the explicit observed all-empty tuple is accepted; auto builds must
  // still be disabled by the independent checks below. Staging stays public/.
  return ['destination_dir','build_command','root_dir'].every(key=>owns(build,key)&&build[key]==='');
}
export function validatePreviewProject(projectEnvelope){
  const project=unwrap(projectEnvelope), source=project?.source?.config;
  if(project.name!==preview.project||project.subdomain!==preview.project+'.pages.dev'||project.production_branch!==preview.productionBranch||
      project.source?.type!=='github'||[source?.owner,source?.repo_name].join('/').toLowerCase()!==preview.repository||
      source.production_branch!==preview.productionBranch||source.production_deployments_enabled!==false||source.preview_deployment_setting!=='none'||
      !validBuildConfig(project.build_config)||
      !validBinding(project.deployment_configs?.preview,preview.databaseId)||!validBinding(project.deployment_configs?.production,preview.productionDatabaseId))
    error('Projeto, repositório, main, builds automáticos, pasta public ou TRAFFIC_DB divergentes. Deploy bloqueado.');
  const production=project.canonical_deployment;
  if(!UUID.test(production?.id||'')||production.environment!=='production'||production.project_name!==preview.project||
      metadata(production)?.branch!==preview.productionBranch||!SHA.test(metadata(production)?.commit_hash||'')||metadata(production)?.commit_dirty!==false||!success(production)||production.uses_functions!==true)
    error('Implantação canônica de produção/main não confirmada.');
  return {production:{id:production.id,commit:metadata(production).commit_hash}};
}

// Cloudflare Pages lists at most 25 deployments per request. Bound each scan
// to 40 pages; an incomplete or changing list cannot authorize deployment.
export const deploymentPageSize=25, deploymentMaxPages=40;
const pageFailure=()=>error('Paginacao Preview incompleta, divergente ou acima do limite. Sem deploy.');
function validateDeploymentRows(rows,seen=new Set()){
  if(!Array.isArray(rows))pageFailure();
  for(const row of rows){
    if(typeof row?.id!=='string'||!UUID.test(row.id)||seen.has(row.id.toLowerCase())||
      row.environment!=='preview'||row.project_name!==preview.project||!owns(row,'aliases'))pageFailure();
    seen.add(row.id.toLowerCase());
    const aliases=row.aliases;
    // Cloudflare's explicit null means no alias, including on successful
    // historical rows. It cannot match the exact alias or authorize a release.
    if(aliases!==null&&(!Array.isArray(aliases)||aliases.some(value=>typeof value!=='string'||!value||value.trim()!==value)))pageFailure();
  }
}
async function scanDeployments(call,pagesBase){
  const rows=[],seen=new Set();let totalCount,totalPages;
  for(let page=1;page<=deploymentMaxPages;page++){
    const envelope=await call(pagesBase+'/deployments?env=preview&page='+page+'&per_page='+deploymentPageSize);
    const list=unwrap(envelope),info=envelope.result_info;
    if(!Array.isArray(list)||!['page','per_page','count','total_count','total_pages'].every(key=>owns(info,key)&&Number.isSafeInteger(info[key]))||
       info.page!==page||info.per_page!==deploymentPageSize||info.count!==list.length||
       info.total_count<1||info.total_count>deploymentMaxPages*deploymentPageSize||
       info.total_pages!==Math.ceil(info.total_count/deploymentPageSize)||info.total_pages>deploymentMaxPages||page>info.total_pages||
       info.count!==Math.min(deploymentPageSize,info.total_count-(page-1)*deploymentPageSize))pageFailure();
    if(page===1){totalCount=info.total_count;totalPages=info.total_pages;}
    else if(info.total_count!==totalCount||info.total_pages!==totalPages)pageFailure();
    validateDeploymentRows(list,seen);rows.push(...list);
    if(page===totalPages){if(rows.length!==totalCount)pageFailure();return {success:true,result:rows};}
  }
  pageFailure();
}
// Compare security/identity fields across complete scans without returning
// secret env_vars or other unrelated API response contents.
function deploymentFingerprint(envelope){
  return JSON.stringify(envelope.result.map(d=>[d.id,d.environment,d.project_name,d.aliases===null?null:[...d.aliases].sort(),
    d.is_skipped,d.uses_functions,d.latest_stage?.name,d.latest_stage?.status,metadata(d)?.branch,metadata(d)?.commit_hash,
    metadata(d)?.commit_dirty,d.modified_on]));
}
function projectFingerprint(envelope,jarvis=false,strictPilot=false){
  const p=envelope.result,b=p.build_config;
  return JSON.stringify([validatePreviewProject(envelope),['destination_dir','build_command','root_dir'].map(key=>[owns(b,key),b?.[key]]),...(jarvis?[validateJarvisOff(p.deployment_configs.preview,strictPilot)]:[])]);
}
export function validatePreviewDeployment(deploymentsEnvelope){
  const deployments=unwrap(deploymentsEnvelope);
  if(!Array.isArray(deployments))error('Lista de implantações Preview inválida.');
  validateDeploymentRows(deployments);
  // Never infer current deployment from latest/first/idle rows; only the exact alias.
  const candidates=deployments.filter(d=>Array.isArray(d?.aliases)&&d.aliases.some(aliasMatches));
  if(candidates.length!==1)error('Alias atual do Preview não identificado univocamente.');
  const current=candidates[0], meta=metadata(current);
  if(!UUID.test(current.id||'')||current.environment!=='preview'||current.project_name!==preview.project||
      meta?.branch!==preview.deployBranch||!SHA.test(meta?.commit_hash||'')||meta?.commit_dirty!==false||!success(current)||current.uses_functions!==true)
    error('Alias não aponta para implantação Preview válida, com Functions.');
  return {id:current.id,commit:meta.commit_hash,dirty:meta.commit_dirty,alias:preview.alias};
}
export function validateApproval({phase,commit,sourceBranch,productionDeploymentId,previewDeploymentId,productionCommit,previewCommit,cleanup,cleanupTaskId,cleanupFingerprint,cleanupExpiresAt}={}){
  if(!['pre','post','pre-migration'].includes(phase)||(phase==='pre-migration'&&sourceBranch!==jarvisSourceBranch)||!SHA.test(commit||'')||!(preview.sourceBranches.includes(sourceBranch)||isJarvisBranch(sourceBranch))||
      !UUID.test(productionDeploymentId||'')||!UUID.test(previewDeploymentId||'')||productionDeploymentId===previewDeploymentId)
    error('Exige ramo fonte autorizado, SHA completo e IDs distintos aprovados de produção canônica e Preview.');
  const pilot=sourceBranch===jarvisPilotSourceBranch;
  if(pilot?typeof productionCommit!=='string'||productionCommit.length!==40||!SHA.test(productionCommit)||typeof previewCommit!=='string'||previewCommit.length!==40||!SHA.test(previewCommit)||(previewCommit===commit&&cleanup!==true):
      productionCommit!==undefined||previewCommit!==undefined)
    error('SHAs anteriores aprovados exigidos exclusivamente pelo gate Jarvis P10A. Sem deploy.');
  if(cleanup!==undefined||cleanupTaskId!==undefined||cleanupFingerprint!==undefined||cleanupExpiresAt!==undefined){
    if(!pilot||cleanup!==true||!validPilotId(cleanupTaskId)||!validReceipt(cleanupFingerprint)||!validDeadline(cleanupExpiresAt))
      error('Encerramento Jarvis exige autorizacao exclusiva, UUID e fingerprint completos. Sem deploy.');
  }
}
export function validatePreviewRelease({project,deployments,phase='inspect',commit,sourceBranch,productionDeploymentId,previewDeploymentId,productionCommit,previewCommit,cleanup,cleanupTaskId,cleanupFingerprint,cleanupExpiresAt,now=Date.now()}){
  if(phase!=='inspect')validateApproval({phase,commit,sourceBranch,productionDeploymentId,previewDeploymentId,productionCommit,previewCommit,cleanup,cleanupTaskId,cleanupFingerprint,cleanupExpiresAt});
  const pilot=sourceBranch===jarvisPilotSourceBranch&&phase!=='inspect';
  const {production}=validatePreviewProject(project), current=validatePreviewDeployment(deployments);
  if(production.id===current.id)error('Isolamento inválido; produção e Preview não podem compartilhar a implantação.');
  if(phase!=='inspect'&&production.id!==productionDeploymentId)error('A produção canônica mudou; não continue.');
  if(pilot&&(production.commit!==productionCommit||(phase==='pre'&&current.commit!==previewCommit)))
    error('SHAs anteriores Jarvis P10A divergentes. Sem deploy.');
  if(phase==='pre'||phase==='pre-migration'){
    if(current.id!==previewDeploymentId)error('O Preview atual mudou; revise a nova base antes de publicar.');
    if(current.commit===commit&&!(pilot&&phase==='pre'&&cleanup===true))error('SHA já presente no alias. Valide o resultado existente, não publique novamente.');
  }
  if(phase==='post'&&(current.id===previewDeploymentId||current.commit!==commit||current.dirty!==false))
    error('Novo SHA limpo ainda não confirmado no alias. Consulte Cloudflare; não repita o deploy.');
  const jarvis=isJarvisBranch(sourceBranch)&&phase!=='inspect'?{
    project:validateJarvisOff(project.result.deployment_configs.preview,pilot),
    deployed:pilot&&phase==='pre'&&cleanup===true?validateJarvisClosedAlias(deployments.result.find(d=>d.id===current.id),{taskId:cleanupTaskId,expiresAt:cleanupExpiresAt},now):
      validateJarvisOff(deployments.result.find(d=>d.id===current.id),pilot)
  }:null;
  // Same SHA is allowed only to close a provably expired pilot deployment;
  // a duplicate attempt against an already OFF alias is never authorized.
  if(pilot&&phase==='pre'&&current.commit===commit&&jarvis?.deployed?.flag!=='EXPIRED_PILOT')
    error('SHA ja presente no alias OFF. Nao repita o deploy.');
  return {ok:true,phase,project:preview.project,sourceBranch:sourceBranch??null,deployBranch:preview.deployBranch,
    ...(jarvis?{jarvis}:{}),
    databaseId:preview.databaseId,production,current:{id:current.id,commit:current.commit,alias:current.alias},
    ...(phase==='inspect'?{}:{authorizedCommit:commit,previousPreview:previewDeploymentId})};
}

// All filenames are explicit; a missing reviewed migration blocks rollout. The ERP
// prerequisite is shared SQL installed on Preview; this does not access production D1.
export const rolloutMigrations=Object.freeze([
 '001-foundation.sql','002-traffic-sources-preview.sql','003-price-collection-preview.sql','production-erp-price-review.sql','004-browser-manual-preview.sql',
 '005-site-release-preview.sql','006-publication-human-preview.sql','007-official-price-review-preview.sql',
 '008-site-release-guard-preview.sql','009-site-release-outbox-preview.sql','010-human-link-audit-preview.sql',
 '011-administrative-receipts-preview.sql','012-publication-action-receipts-preview.sql',
 '013-browser-manual-verified-preview.sql','014-official-price-identity-preview.sql',
 '015-transaction-invariants-preview.sql','016-human-publication-receipt-immutability-preview.sql',
]);
export const workerName='meccartplace-automation-preview';
export const quietMs=20*60*1000;
const sqlName=/^[a-z][a-z0-9_]*$/;
const tokenSQL=sql=>typeof sql==='string'?(sql.match(/--[^\r\n]*|\/\*[\s\S]*?\*\/|'(?:''|[^'])*'|"(?:[^"]|"")*"|[a-zA-Z0-9_]+|<=|>=|<>|!=|==|\|\||[^\s]/g)||[])
 .filter(x=>!x.startsWith('--')&&!x.startsWith('/*')).map(x=>x.startsWith("'")||x.startsWith('"')?x:x.toLowerCase()):[];
// sqlite_master omits IF NOT EXISTS and may change whitespace; preserve quoted
// literals and all other tokens. Compare actual DDL, not just trigger names.
export function normalizeDDL(sql){
 const tokens=tokenSQL(sql);
 const prefix=tokens[0]==='create'&&tokens[1]==='unique'?3:2;
 if(tokens.slice(prefix,prefix+3).join(' ')==='if not exists')tokens.splice(prefix,3);
 if(tokens.at(-1)===';')tokens.pop();
 return tokens.join(' ');
}
// Exact reviewed bytes from P8. Unlike prior migrations this file lives outside infra.
export const jarvisMigrationSHA='bb84ffde530b9ce1289326c16917ef2f39bf34b003284390e02c9f55372b5c6e';
const jarvisFile='jarvis_tasks.sql';
const jarvisObjects=new Map([['jarvis_tasks','table'],['jarvis_tasks_queue_v1','index'],['jarvis_tasks_created_v1','index'],['jarvis_single_processing_v1','index']]);
const jarvisImplicit=new Set(['sqlite_autoindex_jarvis_tasks_1','sqlite_autoindex_jarvis_tasks_2']);
export function rolloutManifest(sourceBranch){
 const jarvis=isJarvisBranch(sourceBranch);
 const manifest=new Map();
 for(const file of [...rolloutMigrations,...(jarvis?[jarvisFile]:[])]){
  let text;
  try{
   const bytes=readFileSync(new URL((file===jarvisFile?'../migrations/':'../infra/')+file,import.meta.url));
   if(file===jarvisFile&&createHash('sha256').update(bytes).digest('hex')!==jarvisMigrationSHA)
     error('SHA-256 do SQL Jarvis divergente. Sem deploy.');
   text=bytes.toString('utf8').replace(/^[ \t]*--.*$/gm,'');
  }
  catch(e){if(file===jarvisFile&&e?.message==='SHA-256 do SQL Jarvis divergente. Sem deploy.')throw e;error('Migration local obrigatória ausente: '+file+'. Sem deploy.');}
  // 001 has one known seed, intentionally not executed or compared.
  if(file==='001-foundation.sql'){
   const seed=/^INSERT OR IGNORE INTO automation_state\(id\) VALUES\(1\);\s*$/m;
   if(!seed.test(text))error('Fundação local divergente. Sem deploy.');
   text=text.replace(seed,'');
  }
  // Reviewed migrations are DDL-only; trigger bodies have indented SQL and
  // terminate before the next top-level CREATE. Refuse unsupported changes.
  const matches=[...text.matchAll(/^CREATE\s+(?:UNIQUE\s+)?(TABLE|TRIGGER|INDEX)\s+IF NOT EXISTS\s+([a-z0-9_]+)\b/gim)];
  if(!matches.length||text.slice(0,matches[0].index).trim())error('Manifesto de migration não reconhecido: '+file+'.');
  for(let i=0;i<matches.length;i++){
   const m=matches[i],sql=text.slice(m.index,matches[i+1]?.index??text.length).trim();
   const type=m[1].toLowerCase(),name=m[2];
   if(!sqlName.test(name)||manifest.has(name)||!sql.endsWith(';')||/^(?:ALTER|DROP|INSERT|UPDATE|DELETE|PRAGMA|REPLACE)\b/im.test(sql.substring(sql.indexOf('\n')+1)))
     error('DDL local divergente: '+file+'. Pause e revise.');
   manifest.set(name,{type,name,sql:normalizeDDL(sql),file});
  }
 }
 if(jarvis){
  const entries=[...manifest.values()].filter(r=>r.file===jarvisFile);
  if(entries.length!==jarvisObjects.size||entries.some(r=>jarvisObjects.get(r.name)!==r.type))
    error('Manifesto Jarvis divergente. Sem deploy.');
 }
 return manifest;
}
const criticalTables=['site_versions','seo_guides','offer_price_sources','offer_price_history','decision_logs','affiliate_release_links','browser_manual_checks',
 'ai_creatives','ai_creative_approvals','ai_proposals','marketing_campaigns','catalog_brand_selection','catalog_product_selection','catalog_selection_decisions','ai_creative_requests','ai_creative_request_items','ai_messages',
 'publication_timeline_sent','publication_review_receipts','creative_publications','instagram_feed_attempts'];
// Known original runtime triggers, reviewed in the repo. New/unknown triggers
// on protected tables need human review; never accept a silent-extra-insert guard.
const runtimeTriggers=new Map([['site_publication_audit','site_versions'],
 ...['campaign_pace_guard_insert','campaign_pace_guard_status','campaign_pace_count_insert','campaign_pace_count_update'].map(n=>[n,'marketing_campaigns']),
 ...['review_exact_index_insert_v2','review_exact_index_update_v2','review_exact_index_delete_v1',
 'publication_timeline_proposal_insert_v1','publication_timeline_proposal_update_v1','publication_timeline_proposal_delete_v1'].map(n=>[n,'ai_proposals']),
 ...['publication_timeline_studio_insert_v1','publication_timeline_studio_update_v1','publication_timeline_studio_delete_v1'].map(n=>[n,'ai_creatives'])]);
const listSQL=names=>[...names].map(n=>{if(!sqlName.test(n))error('Identificador SQL inesperado.');return "'"+n+"'"}).join(',');
export function rolloutSchemaSQL(manifest=rolloutManifest()){
 const names=manifest.keys(),tables=[...manifest.values()].filter(r=>r.type==='table').map(r=>r.name);
 return "SELECT type,name,tbl_name,sql FROM sqlite_master WHERE name IN ("+listSQL(names)+") OR (type='trigger' AND tbl_name IN ("+listSQL(new Set([...tables,...criticalTables]))+"))"+(manifest.has('jarvis_tasks')?" OR tbl_name='jarvis_tasks'":"")+" ORDER BY name LIMIT 256";
}
// D1 restricts compound SELECT terms (HTTP 400/code 7500). One identifier-
 // validated COUNT per table, no UNION, no retries, no row contents.
export const previewTableNamesSQL="SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name";
export const jarvisAbsenceSQL="SELECT type,name,tbl_name FROM sqlite_master WHERE tbl_name='jarvis_tasks' OR name='jarvis_tasks'";
export async function countPreviewTables(read,excludedSystemTables=[]){
 const names=await read(previewTableNamesSQL);
 if(!Array.isArray(names)||!names.length||names.length>=200||names.some(r=>!r||typeof r.name!=='string'||!/^[A-Za-z_][A-Za-z0-9_]*$/.test(r.name))||
    new Set(names.map(r=>r.name.toLowerCase())).size!==names.length)error('Nomes de tabelas Preview invalidos. Sem backup.');
 const counts=Object.create(null);
 for(const {name} of names){
  // Cloudflare reserves exactly _cf_KV; D1 Read returned SQLITE_AUTH (7500).
  // This is provider metadata, not an application table. Never query its rows.
  if(name==='_cf_KV'){excludedSystemTables.push({name,reason:'Cloudflare internal table: SQLITE_AUTH (7500)'});continue;}
  const rows=await read('SELECT COUNT(*) AS n FROM "'+name+'"');
  if(!Array.isArray(rows)||rows.length!==1||!Number.isSafeInteger(rows[0]?.n)||rows[0].n<0)error('Contagem Preview nao confirmada. Sem backup.');
  counts[name]=rows[0].n;
 }
 if(!Object.keys(counts).length)error('Nenhuma tabela da aplicacao confirmada. Sem backup.');
 return counts;
}
const healthSQL=`SELECT CAST(strftime('%s','now') AS INTEGER)*1000 AS checkedAt,
 (SELECT checked FROM job_heartbeat WHERE id=1) AS heartbeat,
 (SELECT COUNT(*) FROM job_rules WHERE lock_until>CAST(strftime('%s','now') AS INTEGER)*1000) AS activeLocks,
 (SELECT COUNT(*) FROM transaction_invariants) AS invariantRows,
 (SELECT COUNT(*) FROM transaction_mutation_counts) AS mutationRows`;
export function validateRolloutSchema(rows,manifest=rolloutManifest()){
 if(!Array.isArray(rows)||rows.length>=256)error('Schema D1 Preview indisponível ou incompleto.');
 const map=new Map();
 for(const r of rows){
  if(!r||!sqlName.test(r.name)||map.has(r.name))error('Schema D1 Preview inválido.');
  map.set(r.name,r);
 }
 for(const [name,expected] of manifest){
  const actual=map.get(name);
  if(actual?.type!==expected.type||(expected.file===jarvisFile&&actual.tbl_name!=='jarvis_tasks')||normalizeDDL(actual.sql)!==expected.sql)error('Migration Preview pendente ou divergente: '+expected.file+' / '+name+'. Sem deploy.');
 }
 for(const r of rows)if(r.type==='trigger'&&!manifest.has(r.name)&&(runtimeTriggers.get(r.name)!==r.tbl_name||['transaction_invariants','transaction_mutation_counts'].includes(r.tbl_name)))
  error('Gatilho adicional não revisado no D1 Preview: '+r.name+'. Sem deploy.');
 const jarvis=manifest.has('jarvis_tasks');
 if(jarvis){
  // Reject any extra attached table/index/trigger, and require the actual implicit
  // primary-key and UNIQUE indexes. SQL text validates all 19 columns and 3 indexes.
  for(const r of rows)if(r.tbl_name==='jarvis_tasks'&&!jarvisObjects.has(r.name)&&
     !(jarvisImplicit.has(r.name)&&r.type==='index'&&r.sql===null))
    error('Objeto adicional Jarvis nao revisado. Sem deploy.');
  for(const name of jarvisImplicit){const r=map.get(name);if(r?.tbl_name!=='jarvis_tasks'||r.type!=='index'||r.sql!==null)
    error('Indice implicito Jarvis nao confirmado. Sem deploy.');}
 }
 return {objects:manifest.size,fingerprint:createHash('sha256').update(JSON.stringify([...rows].sort((a,b)=>a.name.localeCompare(b.name)).map(r=>[r.type,r.name,r.tbl_name,normalizeDDL(r.sql)]))).digest('hex'),through:jarvis?'016+jarvis_tasks':'016',...(jarvis?{jarvis:{migrationSha256:jarvisMigrationSHA,columns:19,explicitIndexes:3}}:{})};
}
export function validateWorkerPause(deploymentEnvelope,versionEnvelope,scheduleEnvelope){
 const deployments=unwrap(deploymentEnvelope).deployments,dep=deployments?.[0];
 if(!Array.isArray(deployments)||!UUID.test(dep?.id||'')||!Array.isArray(dep.versions)||dep.versions.length!==1||dep.versions[0]?.percentage!==100||
  !UUID.test(dep.versions[0]?.version_id||''))error('Versão ativa única do Worker Preview não confirmada. Sem deploy.');
 const v=unwrap(versionEnvelope),r=v.resources,bindings=r?.bindings,script=r?.script;
 if(v.id!==dep.versions[0].version_id||!Array.isArray(bindings)||!Array.isArray(script?.handlers)||script.handlers.join(',')!=='scheduled'||
  (script.named_handlers!==undefined&&(!Array.isArray(script.named_handlers)||script.named_handlers.length!==0)))
  error('Worker Preview não comprovado como exclusivamente agendado. Sem deploy.');
 if(bindings.some(b=>!b||!['d1','plain_text','secret_text','json'].includes(b.type)))error('Worker Preview contém ligação não revisada. Sem deploy.');
 const d1=bindings.filter(b=>b.type==='d1');
 if(d1.length!==1||d1[0].name!==preview.binding||(d1[0].database_id??d1[0].id)!==preview.databaseId||
  (d1[0].database_id!==undefined&&d1[0].id!==undefined&&d1[0].database_id!==d1[0].id))
  error('Worker Preview vinculado a banco inesperado. Sem deploy.');
 const schedules=unwrap(scheduleEnvelope).schedules;
 if(!Array.isArray(schedules)||schedules.length!==0)error('Pause os Cron Triggers do Worker Preview no Cloudflare e valide novamente. Sem deploy.');
 return {name:workerName,deploymentId:dep.id,versionId:v.id,cronCount:0,scheduledOnly:true,databaseId:preview.databaseId};
}
const jarvisHealthSQL=healthSQL+', (SELECT COUNT(*) FROM jarvis_tasks) AS jarvisRows';
// Same read-only D1 statement returns count and exactly one sanitized row.
// Validate actor/claim_token shape within SQL; never return their contents.
export const pilotCleanupHealthSQL=jarvisHealthSQL+`, (SELECT json_object(
 'id',id,'tipo',tipo,'prompt',prompt,'payload',payload,'rota_solicitada',rota_solicitada,
 'external_confirmed',external_confirmed,'status',status,'modelo_usado',modelo_usado,
 'resposta',resposta,'erro',erro,'created_at',created_at,'updated_at',updated_at,
 'claimed_at',claimed_at,'lease_expires_at',lease_expires_at,'completed_at',completed_at,
 'attempts',attempts,'completion_fingerprint',completion_fingerprint,
 'actor_valid',CASE WHEN typeof(actor)='text' AND length(actor)=78 AND substr(actor,1,14)='admin-session:' AND substr(actor,15) NOT GLOB '*[^a-f0-9]*' THEN 1 ELSE 0 END,
 'claim_valid',CASE WHEN typeof(claim_token)='text' AND length(claim_token)=36 AND substr(claim_token,9,1)='-' AND substr(claim_token,14,1)='-' AND substr(claim_token,19,1)='-' AND substr(claim_token,24,1)='-' AND length(replace(claim_token,'-',''))=32 AND replace(claim_token,'-','') NOT GLOB '*[^a-f0-9]*' THEN 1 ELSE 0 END
 ) FROM jarvis_tasks LIMIT 1) AS jarvisReceipt`;
const exactObject=(value,keys)=>value!==null&&typeof value==='object'&&!Array.isArray(value)&&Object.keys(value).length===keys.length&&keys.every(key=>owns(value,key));
const receiptFail=()=>error('Recibo Jarvis J02 nao confirmado para encerramento. Sem deploy.');
const j02Prompt='DRY_RUN FICTICIO J02: evento 05/06 as 08:30, formato e ano desconhecidos.';
const resultKeys=['schema','case','review_ready','human_review_required','model_executed','cloud_enabled','execution_allowed','approval_granted','publication_allowed','result'];
const historyKeys=['id','tipo','prompt','payload','rota_solicitada','external_confirmed','status','modelo_usado','resposta','erro','created_at','updated_at','claimed_at','lease_expires_at','completed_at','attempts','completion_fingerprint','actor_valid','claim_valid'];
export function validatePilotCleanupHistory(raw,count,checkedAt,taskId,expectedFingerprint,expiresAt){
 if(count!==1||!Number.isSafeInteger(checkedAt)||!validPilotId(taskId)||!validReceipt(expectedFingerprint)||!validDeadline(expiresAt)||Number(expiresAt)>checkedAt||typeof raw!=='string'||Buffer.byteLength(raw)>10000)receiptFail();
 let row,value;
 try{row=parseJarvisJSON(raw);value=parseJarvisJSON(row.resposta);}catch{receiptFail();}
 if(!exactObject(row,historyKeys)||row.id!==taskId||row.completion_fingerprint!==expectedFingerprint||
   row.tipo!=='j02'||row.prompt!==j02Prompt||row.payload!==JSON.stringify({case:'J02',schema:'jarvis.dry_run.v1'})||
   row.rota_solicitada!=='local'||row.external_confirmed!==0||row.status!=='concluido'||row.modelo_usado!=='qwen3.5:4b'||row.erro!==null||
   row.attempts!==1||row.actor_valid!==1||row.claim_valid!==1||
   !['created_at','updated_at','claimed_at','lease_expires_at','completed_at'].every(k=>Number.isSafeInteger(row[k])&&row[k]>0)||
   row.created_at>row.claimed_at||row.claimed_at>row.completed_at||row.completed_at!==row.updated_at||
   row.completed_at>=row.lease_expires_at||row.lease_expires_at-row.claimed_at!==15*60*1000||row.completed_at>checkedAt+999||row.completed_at>=Number(expiresAt)||row.created_at<Number(expiresAt)-15*60*1000||
   !exactObject(value,resultKeys)||value.schema!=='jarvis.dry_run.v1'||value.case!=='J02'||
   value.review_ready!==true||value.human_review_required!==true||value.model_executed!==true||
   ['cloud_enabled','execution_allowed','approval_granted','publication_allowed'].some(k=>value[k]!==false)||
   !exactObject(value.result,['data_original','data_iso','horario'])||value.result.data_original!=='05/06'||value.result.data_iso!==null||value.result.horario!=='08:30')receiptFail();
 // Expected fingerprint is an independently retained local receipt, not a
 // cryptographic attestation that physical inference occurred.
 return {taskId,completionFingerprint:expectedFingerprint,expiresAt,rowFingerprint:createHash('sha256').update(JSON.stringify(historyKeys.map(k=>row[k]))).digest('hex'),status:'concluido'};
}
const validateHealth=(rows,now,jarvis=false,cleanup=null)=>{
 const r=Array.isArray(rows)&&rows.length===1?rows[0]:null;
 if(!r||!Number.isSafeInteger(r.checkedAt)||Math.abs(r.checkedAt-now)>120000||
  !Number.isSafeInteger(r.heartbeat)||r.heartbeat<=0||r.heartbeat>r.checkedAt+1000||
  !Number.isSafeInteger(r.activeLocks)||r.activeLocks<0||r.invariantRows!==0||r.mutationRows!==0||(jarvis&&(r.jarvisRows!==(cleanup?1:0)||r.activeLocks!==0)))
  error('Sinal do Worker ou marcadores transacionais do D1 Preview não confirmados. Sem deploy.');
 if(cleanup){
  const history=validatePilotCleanupHistory(r.jarvisReceipt,r.jarvisRows,r.checkedAt,cleanup.taskId,cleanup.fingerprint,cleanup.expiresAt);
  return {checkedAt:r.checkedAt,heartbeat:r.heartbeat,activeLocks:r.activeLocks,invariantRows:r.invariantRows,mutationRows:r.mutationRows,jarvisRows:r.jarvisRows,history};
 }
 return r;
};
export function requireQuiet(first,last,cleanup=false){
 if(first.worker.versionId!==last.worker.versionId||first.worker.deploymentId!==last.worker.deploymentId||
 first.schema.fingerprint!==last.schema.fingerprint||first.health.heartbeat!==last.health.heartbeat||
 last.health.checkedAt-first.health.checkedAt<quietMs-1000||last.health.checkedAt-last.health.heartbeat<quietMs-1000||last.health.activeLocks!==0||
 first.pages.production.id!==last.pages.production.id||first.pages.production.commit!==last.pages.production.commit||
 first.pages.current.id!==last.pages.current.id||first.pages.current.commit!==last.pages.current.commit||
 JSON.stringify(first.pages.jarvis??null)!==JSON.stringify(last.pages.jarvis??null)||
 (first.pages.jarvis&&(first.health.jarvisRows!==(cleanup?1:0)||last.health.jarvisRows!==(cleanup?1:0)||first.health.activeLocks!==0||
  (cleanup&&(!first.health.history||JSON.stringify(first.health.history)!==JSON.stringify(last.health.history))))))
 error('Pausa quieta de 20 min, schema e versões não confirmados. Confira o Worker Preview e repita a validação, não o deploy.');
 return {verified:true,observedMs:last.health.checkedAt-first.health.checkedAt,lastHeartbeat:last.health.heartbeat,activeLocks:0,checkedAt:last.health.checkedAt};
}

// Official endpoints: GET Pages + Worker metadata, D1 POST /query with only
// constant SELECT statements (D1 Read permission). Never accept caller SQL.
export async function runPreviewCheck(input,{accountId,token,fetcher=globalThis.fetch,clock=Date.now,wait=ms=>new Promise(resolve=>setTimeout(resolve,ms))}={}){
 const phase=input?.phase,jarvis=isJarvisBranch(input?.sourceBranch)&&phase!=='inspect',beforeMigration=phase==='pre-migration',pilot=input?.sourceBranch===jarvisPilotSourceBranch&&phase!=='inspect';
 if(phase!=='inspect')validateApproval(input);
 const cleanup=pilot&&input.cleanup===true?{taskId:input.cleanupTaskId,fingerprint:input.cleanupFingerprint,expiresAt:input.cleanupExpiresAt}:null;
 if(!/^[a-f0-9]{32}$/i.test(accountId||'')||typeof token!=='string'||token.trim()!==token||!token||/[\r\n]/.test(token))
  error('Preflight remoto exige CLOUDFLARE_ACCOUNT_ID e credencial temporária MECCARTPLACE_PREFLIGHT_TOKEN (Pages Read, D1 Read, Workers Scripts Read).');
 const base='https://api.cloudflare.com/client/v4/accounts/'+accountId;
 const call=async(path,sql)=>{
  try{
   const response=await fetcher(base+path,{method:sql?'POST':'GET',redirect:'error',signal:AbortSignal.timeout(20000),
    headers:{Authorization:'Bearer '+token,Accept:'application/json','Cache-Control':'no-cache',...(sql?{'Content-Type':'application/json'}:{})},...(sql?{body:JSON.stringify({sql})}:{})});
   if(!response.ok)error('Falha HTTP.');
   return await response.json();
  }catch{error('Não foi possível obter a leitura segura do Cloudflare. Verifique acesso e conectividade.');}
 };
 const pagesBase='/pages/projects/'+preview.project;
 const pages=async()=>{
  const project=await call(pagesBase);validatePreviewProject(project);
  const deployments=await scanDeployments(call,pagesBase);
  const first=validatePreviewRelease({...input,project,deployments,now:clock()});
  const repeated=await scanDeployments(call,pagesBase);
  if(deploymentFingerprint(deployments)!==deploymentFingerprint(repeated))pageFailure();
  const projectAfter=await call(pagesBase);
  if(projectFingerprint(project,jarvis,pilot)!==projectFingerprint(projectAfter,jarvis,pilot))pageFailure();
  // Not an atomic remote snapshot; abort on observed drift rather than retry.
  const verified=validatePreviewRelease({...input,project:projectAfter,deployments:repeated,now:clock()});
  if(jarvis&&JSON.stringify(first.jarvis)!==JSON.stringify(verified.jarvis))pageFailure();
  return first;
 };
 // Inspect remains Pages-only so the owner can identify the current deployment
 // before migrations. It is never accepted as rollout authorization.
 if(phase==='inspect')return {...await pages(),rolloutReady:false};
 if(beforeMigration)rolloutManifest(jarvisSourceBranch); // pin reviewed migration before any D1 read
 const manifest=rolloutManifest(beforeMigration?undefined:input.sourceBranch);
 const d1Base='/d1/database/'+preview.databaseId,wBase='/workers/scripts/'+workerName;
 const d1Read=async sql=>{
  const list=unwrap(await call(d1Base+'/query',sql)),r=Array.isArray(list)&&list.length===1?list[0]:null;
  if(r?.success!==true||r.meta?.changed_db!==false||r.meta?.changes!==0||r.meta?.rows_written!==0||r.meta?.served_by_primary!==true||!Array.isArray(r.results))
   error('Leitura SQL Preview não confirmada como somente leitura. Sem deploy.');
  return r.results;
 };
 const snapshot=async()=>{
  const pageState=await pages();
  const schedule=await call(wBase+'/schedules');
  if(!Array.isArray(unwrap(schedule).schedules)||unwrap(schedule).schedules.length!==0)
   error('Pause os Cron Triggers do Worker Preview no Cloudflare e valide novamente. Sem deploy.');
  const deployments=await call(wBase+'/deployments?max_items=1'),versions=unwrap(deployments).deployments?.[0]?.versions;
  if(!Array.isArray(versions)||versions.length!==1||!UUID.test(versions[0]?.version_id||''))error('Versão ativa única do Worker Preview não confirmada. Sem deploy.');
  const worker=validateWorkerPause(deployments,await call(wBase+'/versions/'+versions[0].version_id),schedule);
  const database=unwrap(await call(d1Base));
  if((database.uuid??database.id)!==preview.databaseId||database.name!==preview.database||(database.uuid!==undefined&&database.id!==undefined&&database.uuid!==database.id))error('Banco Preview não confirmado. Sem deploy.');
  const schema=validateRolloutSchema(await d1Read(rolloutSchemaSQL(manifest)),manifest);
  const health=validateHealth(await d1Read(cleanup?pilotCleanupHealthSQL:jarvis&&!beforeMigration?jarvisHealthSQL:healthSQL),clock(),jarvis&&!beforeMigration,cleanup);
  let counts=null;const excludedSystemTables=[];
  if(beforeMigration){
   if(health.activeLocks!==0||health.checkedAt-health.heartbeat<quietMs-1000)error('Worker Preview nao esta quieto ha 20 min. Sem backup.');
   if((await d1Read(jarvisAbsenceSQL)).length!==0)error('jarvis_tasks ja existe. Sem backup ou migration.');
   counts=await countPreviewTables(d1Read,excludedSystemTables);
   if((await d1Read(jarvisAbsenceSQL)).length!==0)error('jarvis_tasks mudou durante leitura. Sem backup.');
  }
  // Recheck the active deployment and schedule after the D1 reads; never use
  // a pause result observed before a concurrent version/configuration change.
  const workerAfter=unwrap(await call(wBase+'/deployments?max_items=1')).deployments?.[0];
  if(workerAfter?.id!==worker.deploymentId||!Array.isArray(workerAfter.versions)||workerAfter.versions.length!==1||
    workerAfter.versions[0]?.version_id!==worker.versionId||workerAfter.versions[0]?.percentage!==100)
   error('Worker Preview mudou durante a leitura. Sem deploy.');
  const schedulesAfter=unwrap(await call(wBase+'/schedules')).schedules;
  if(!Array.isArray(schedulesAfter)||schedulesAfter.length!==0)error('Cron do Worker Preview mudou durante a leitura. Sem deploy.');
  return {pages:pageState,worker,schema,health,counts,excludedSystemTables};
 };
 const first=await snapshot();
 const jarvisProof=s=>({jarvis:{...s.pages.jarvis,queueRows:s.health.jarvisRows,...(pilot?{history:s.health.history??null}:{})}});
 if(beforeMigration)return {...first.pages,rolloutReady:false,backupReady:true,worker:first.worker,schema:first.schema,
   jarvis:{...first.pages.jarvis,tableAbsent:true,migrationSha256:jarvisMigrationSHA},
   counts:first.counts,excludedSystemTables:first.excludedSystemTables,quiet:{verified:true,checkedAt:first.health.checkedAt,lastHeartbeat:first.health.heartbeat,activeLocks:0}};
 if(phase==='post'){
  if(first.health.activeLocks!==0||first.health.checkedAt-first.health.heartbeat<quietMs-1000)error('Worker Preview voltou a executar. Não repita o deploy; confira Cloudflare.');
  return {...first.pages,rolloutReady:true,worker:first.worker,schema:first.schema,...(jarvis?jarvisProof(first):{}),quiet:{verified:true,checkedAt:first.health.checkedAt,lastHeartbeat:first.health.heartbeat,activeLocks:0}};
 }
 await wait(quietMs+1000);
 const last=await snapshot(),quiet=requireQuiet(first,last,!!cleanup);
 return {...last.pages,rolloutReady:true,worker:last.worker,schema:last.schema,...(jarvis?jarvisProof(last):{}),quiet};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
  const [phase,commit,sourceBranch,productionDeploymentId,previewDeploymentId,...extra]=process.argv.slice(2);
  try{
    if(!['inspect','pre','post','pre-migration'].includes(phase)||phase==='inspect'&&process.argv.length!==3)error('Use inspect, pre-migration, pre ou post com os parâmetros autorizados.');
    const pilot=sourceBranch===jarvisPilotSourceBranch;
    if(pilot?!(extra.length===2||extra.length===6&&extra[2]==='cleanup'):extra.length!==0)error('Parametros Jarvis P10A nao confirmados. Sem deploy.');
    const [productionCommit,previewCommit,,cleanupTaskId,cleanupFingerprint,cleanupExpiresAt]=extra;
    const result=await runPreviewCheck({phase,commit,sourceBranch,productionDeploymentId,previewDeploymentId,
      ...(pilot?{productionCommit,previewCommit}:{}),...(extra.length===6?{cleanup:true,cleanupTaskId,cleanupFingerprint,cleanupExpiresAt}:{})},
      {accountId:process.env.CLOUDFLARE_ACCOUNT_ID,token:process.env.MECCARTPLACE_PREFLIGHT_TOKEN});
    console.log(JSON.stringify(result));
  }catch(e){console.error(e.message);process.exitCode=1;}
}
