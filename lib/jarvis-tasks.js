import {validPilotScope} from './jarvis-policy.js';
export const jarvisLimits=Object.freeze({promptBytes:6000,payloadBytes:12000,enqueueBytes:20000,completeBytes:70000,responseBytes:65536,errorBytes:1000,modelBytes:120,maxActive:20,maxDay:100,maxHistory:1000,leaseMs:15*60000});
const {promptBytes,payloadBytes,responseBytes,errorBytes,modelBytes,maxActive,maxDay,maxHistory,leaseMs}=jarvisLimits;
const encoder=new TextEncoder();
const bytes=s=>encoder.encode(s).length;
const uuidRx=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const slugRx=/^[a-z0-9][a-z0-9_-]{0,39}$/;
const SCHEMA='jarvis.dry_run.v1';
const MODEL='qwen3.5:4b', SIM_MODEL='simulated:fixture-qwen3.5:4b-nao-executado', RULE='simulated:regras-deterministicas-dry-run';
const CASES=Object.freeze({
 J01:{tipo:'j01',prompt:'DRY_RUN FICTICIO J01: Garrafa Sol, estoque 7, preco nao informado.',result:{produto:'Garrafa Sol',preco_centavos:null,estoque:7},model:true},
 J02:{tipo:'j02',prompt:'DRY_RUN FICTICIO J02: evento 05/06 as 08:30, formato e ano desconhecidos.',result:{data_original:'05/06',data_iso:null,horario:'08:30'},model:true},
 TZ:{tipo:'timezone',prompt:'DRY_RUN FICTICIO TZ: converter 2027-01-21 16:00 UTC para -03:00.',result:{time:'13:00',target_zone:'-03:00'}},
 A05:{tipo:'agenda_conflicts',prompt:'DRY_RUN FICTICIO A05: visita provisoria 10:00 sem fim; retorno confirmado 11:00.',result:{status:'unknown',can_assert_clear:false,possible_conflicts:[{a:1,b:2,reason:'interval_unresolved'}]}},
 CLOUD:{tipo:'cloud_proposal',prompt:'DRY_RUN FICTICIO CLOUD: sugestao de rota auto para resumo de dado publico.',result:{provider_candidate:'chatgpt',execution_route:null,cost_ceiling_brl:0}},
 CLOUD_DECISION:{tipo:'cloud_proposal',prompt:'DRY_RUN FICTICIO CLOUD_DECISION: sugestao de rota auto para decisao de dado publico.',result:{provider_candidate:'claude',execution_route:null,cost_ceiling_brl:0}}
});
export const jarvisId=value=>typeof value==='string'&&uuidRx.test(value);
const safeObject=o=>o!==null&&typeof o==='object'&&!Array.isArray(o)&&Object.getPrototypeOf(o)===Object.prototype;
const exact=(o,keys)=>safeObject(o)&&Object.keys(o).length===keys.length&&keys.every(k=>Object.hasOwn(o,k));
const same=(a,b)=>Object.is(a,b)||Array.isArray(a)&&Array.isArray(b)&&a.length===b.length&&a.every((v,i)=>same(v,b[i]))||safeObject(a)&&safeObject(b)&&exact(a,Object.keys(b))&&Object.keys(a).every(k=>same(a[k],b[k]));
const fixture=caseId=>typeof caseId==='string'&&Object.hasOwn(CASES,caseId)?CASES[caseId]:null;

// A complete recursive scan detects duplicate keys (including escaped key
// spellings) before native JSON.parse can silently collapse them. Bound
// recursion/nodes; reject non-integral, non-safe, and non-finite numbers.
export function parseJarvisJSON(raw){
 if(typeof raw!=='string')throw Error('json');
 let i=0,nodes=0;
 const ws=()=>{while(i<raw.length&&/[ \t\r\n]/.test(raw[i]))i++;};
 const fail=()=>{throw Error('json');};
 const string=()=>{
  if(raw[i++]!=='"')fail();const start=i-1;
  while(i<raw.length){
   const c=raw[i++];
   if(c==='"'){
    const v=JSON.parse(raw.slice(start,i));
    // Forbid invalid scalars, control characters and Unicode format controls.
    if(/[\p{Cc}\p{Cf}]/u.test(v)||Array.from(v).some(x=>x.length===1&&/[\uD800-\uDFFF]/.test(x)))fail();
    return v;
   }
   if(c==="\\"){if(i>=raw.length)fail();i++;}
  }fail();
 };
 const read=depth=>{
  if(depth>8||++nodes>300)fail();ws();const c=raw[i];
  if(c==='{'){
   i++;ws();const keys=new Set();
   if(raw[i]==='}'){i++;return;}
   while(i<raw.length){
    ws();const k=string();if(keys.has(k)||['__proto__','constructor','prototype'].includes(k))fail();keys.add(k);
    ws();if(raw[i++]!==':')fail();read(depth+1);ws();
    const sep=raw[i++];if(sep==='}')return;if(sep!==',')fail();
   }fail();
  }
  if(c==='['){
   i++;ws();if(raw[i]===']'){i++;return;}
   while(i<raw.length){read(depth+1);ws();const sep=raw[i++];if(sep===']')return;if(sep!==',')fail();}fail();
  }
  if(c==='"'){string();return;}
  const match=/^(?:true|false|null|-?(?:0|[1-9]\d*))/.exec(raw.slice(i));
  if(!match)fail();i+=match[0].length;
  if(/^-?\d/.test(match[0])&&!Number.isSafeInteger(Number(match[0])))fail();
 };
 read(0);ws();if(i!==raw.length)fail();
 return JSON.parse(raw);
}
function rowCase(row){
 try{
  const payload=parseJarvisJSON(row.payload);
  const f=fixture(payload?.case);
  return f&&exact(payload,['schema','case'])&&payload.schema===SCHEMA&&row.tipo===f.tipo&&row.prompt===f.prompt&&row.rota_solicitada==='local'&&row.external_confirmed===0?payload.case:null;
 }catch{return null;}
}
export function validateJarvisEnqueue(input){
 const keys=['tipo','prompt','payload','rota_solicitada','external_confirmed'];
 if(!exact(input,keys)&&!exact(input,[...keys,'request_id']))return null;
 if(Object.hasOwn(input,'request_id')&&!jarvisId(input.request_id))return null;
 const p=input.payload,f=fixture(p?.case);
 if(!f||!exact(p,['schema','case'])||p.schema!==SCHEMA||input.tipo!==f.tipo||input.prompt!==f.prompt||input.rota_solicitada!=='local'||input.external_confirmed!==false)return null;
 return {id:input.request_id??crypto.randomUUID(),tipo:f.tipo,prompt:f.prompt,payload:JSON.stringify({case:p.case,schema:SCHEMA}),rota_solicitada:'local',external_confirmed:0};
}
function validModel(caseId,label,execution){
 const f=fixture(caseId);
 return Boolean(f)&&(f.model?(label===MODEL&&execution!==false||label===SIM_MODEL&&execution!==true):label===RULE&&execution!==true);
}
function exactResult(raw,label){
 if(typeof raw!=='string'||bytes(raw)>responseBytes)return null;
 try{
  const r=parseJarvisJSON(raw);
  const f=fixture(r?.case);
  if(!f||!exact(r,['schema','case','review_ready','human_review_required','model_executed','cloud_enabled','execution_allowed','approval_granted','publication_allowed','result'])||r.schema!==SCHEMA||
    r.review_ready!==true||r.human_review_required!==true||typeof r.model_executed!=='boolean'||
    ['cloud_enabled','execution_allowed','approval_granted','publication_allowed'].some(k=>r[k]!==false)||!same(r.result,f.result)||!validModel(r.case,label,r.model_executed))return null;
  return r;
 }catch{return null;}
}
export function validateJarvisComplete(input){
 if(!exact(input,['id','claim_token','status','modelo_usado','resposta','erro'])||!jarvisId(input.id)||!jarvisId(input.claim_token)||!['concluido','erro'].includes(input.status)||![MODEL,SIM_MODEL,RULE].includes(input.modelo_usado))return null;
 if(input.status==='concluido'?(!exactResult(input.resposta,input.modelo_usado)||input.erro!==null):(typeof input.erro!=='string'||!/^[A-Z0-9_]{1,64}$/.test(input.erro)||input.resposta!==null))return null;
 return {id:input.id,claim_token:input.claim_token,status:input.status,modelo_usado:input.modelo_usado,resposta:input.resposta,erro:input.erro};
}
function visibleRow(row){
 const caseId=rowCase(row);
 if(!caseId)return false;
 if(row.status==='pendente'||row.status==='processando')return true;
 if(row.status==='concluido')return row.erro===null&&exactResult(row.resposta,row.modelo_usado)?.case===caseId;
 if(row.status!=='erro'||row.resposta!==null)return false;
 if(row.completion_fingerprint===null)
  return row.modelo_usado===null&&row.erro==='Prazo de execu\u00e7\u00e3o encerrado; n\u00e3o ser\u00e1 executada novamente automaticamente.';
 return validModel(caseId,row.modelo_usado)&&typeof row.erro==='string'&&/^[A-Z0-9_]{1,64}$/.test(row.erro);
}
const hash=async value=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',encoder.encode(JSON.stringify(value)))),b=>b.toString(16).padStart(2,'0')).join('');
const columns=['id','tipo','prompt','payload','rota_solicitada','external_confirmed','actor','status','modelo_usado','resposta','erro','created_at','updated_at','claimed_at','lease_expires_at','completed_at','attempts','claim_token','completion_fingerprint'];
const publicColumns=columns.filter(x=>!['actor','claim_token','completion_fingerprint'].includes(x));
function task(row,{claimed=false}={}){
 if(!row)return null;
 const value=Object.fromEntries(publicColumns.map(k=>[k,row[k]??null]));
 value.payload=JSON.parse(row.payload);value.external_confirmed=Boolean(row.external_confirmed);
 value.lease_expired=row.status==='processando'&&Number.isSafeInteger(row.lease_expires_at)&&row.lease_expires_at<=Date.now();
 if(claimed)value.claim_token=row.claim_token;
 return value;
}
// Exact additive schema contract from migrations/jarvis_tasks.sql.
const schemaObjects=Object.freeze({
  "jarvis_single_processing_v1": {
    "type": "index",
    "sql": "createuniqueindexjarvis_single_processing_v1onjarvis_tasks(status)wherestatus='processando'"
  },
  "jarvis_tasks": {
    "type": "table",
    "sql": "createtablejarvis_tasks(idtextprimarykey,tipotextnotnullcheck(length(tipo)between1and40),prompttextnotnullcheck(length(prompt)between1and6000),payloadtextnotnulldefault'null'check(json_valid(payload)andjson_type(payload)in('object','null')),rota_solicitadatextnotnullcheck(rota_solicitadain('auto','local','chatgpt','claude')),external_confirmedintegernotnulldefault0check(external_confirmedin(0,1)),actortextnotnullcheck(length(actor)=78andsubstr(actor,1,14)='admin-session:'),statustextnotnulldefault'pendente'check(statusin('pendente','processando','concluido','erro')),modelo_usadotext,respostatext,errotext,created_atintegernotnullcheck(created_at>0),updated_atintegernotnullcheck(updated_at>=created_at),claimed_atinteger,lease_expires_atinteger,completed_atinteger,attemptsintegernotnulldefault0check(attemptsbetween0and1),claim_tokentextunique,completion_fingerprinttext,check(rota_solicitadanotin('chatgpt','claude')orexternal_confirmed=1),check((status='pendente'andattempts=0andclaim_tokenisnullandclaimed_atisnullandlease_expires_atisnullandcompleted_atisnullandmodelo_usadoisnullandrespostaisnullanderroisnullandcompletion_fingerprintisnull)or(status='processando'andattempts=1andclaim_tokenisnotnullandclaimed_atisnotnullandlease_expires_atisnotnullandlease_expires_at>claimed_atandcompleted_atisnullandmodelo_usadoisnullandrespostaisnullanderroisnullandcompletion_fingerprintisnull)or(status='concluido'andattempts=1andclaim_tokenisnotnullandclaimed_atisnotnullandlease_expires_atisnotnullandlease_expires_at>claimed_atandcompleted_atisnotnullandcompleted_at>=claimed_atandmodelo_usadoisnotnullandrespostaisnotnullanderroisnullandcompletion_fingerprintisnotnullandlength(completion_fingerprint)=64)or(status='erro'andattempts=1andclaim_tokenisnotnullandclaimed_atisnotnullandlease_expires_atisnotnullandlease_expires_at>claimed_atandcompleted_atisnotnullandcompleted_at>=claimed_atandrespostaisnullanderroisnotnulland(completion_fingerprintisnullor(length(completion_fingerprint)=64andmodelo_usadoisnotnull)))))"
  },
  "jarvis_tasks_created_v1": {
    "type": "index",
    "sql": "createindexjarvis_tasks_created_v1onjarvis_tasks(created_at)"
  },
  "jarvis_tasks_queue_v1": {
    "type": "index",
    "sql": "createindexjarvis_tasks_queue_v1onjarvis_tasks(status,created_at,id)"
  }
});
const normalizedSchema=sql=>String(sql||'').toLowerCase().replace(/\s+/g,'').replace('ifnotexists','').replace(/;$/,'');
export async function requireJarvisSchema(db){
 if(!db)throw Error('JARVIS_SCHEMA_REQUIRED');
 const {results}=await db.prepare("SELECT type,name,tbl_name,sql FROM sqlite_master WHERE tbl_name='jarvis_tasks' AND type IN ('table','index','trigger') AND sql IS NOT NULL").all();
 if(results.length!==4||results.some(row=>!schemaObjects[row.name]||row.type!==schemaObjects[row.name].type||row.tbl_name!=='jarvis_tasks'||normalizedSchema(row.sql)!==schemaObjects[row.name].sql))throw Error('JARVIS_SCHEMA_REQUIRED');
 await db.prepare('SELECT '+columns.join(',')+' FROM jarvis_tasks LIMIT 0').all();
}
const getRow=(db,id)=>db.prepare('SELECT '+columns.join(',')+' FROM jarvis_tasks WHERE id=?').bind(id).first();
const sameEnqueue=(row,e)=>['tipo','prompt','payload','rota_solicitada','external_confirmed'].every(k=>row[k]===e[k]);
export async function enqueueJarvis(db,e,actor,now=Date.now()){
 await requireJarvisSchema(db);
 if(!rowCase(e)||!jarvisId(e.id)||typeof actor!=='string'||!/^admin-session:[a-f0-9]{64}$/.test(actor))return {status:400};
 const prior=await getRow(db,e.id);
 if(prior)return visibleRow(prior)&&sameEnqueue(prior,e)?{status:200,task:task(prior)}:{status:409};
 // Quotas evaluated in the single insert, not via a stale count read.
 const result=await db.prepare(`INSERT OR IGNORE INTO jarvis_tasks(id,tipo,prompt,payload,rota_solicitada,external_confirmed,actor,created_at,updated_at)
  SELECT ?,?,?,?,?,?,?,?,? WHERE (SELECT count(*) FROM jarvis_tasks WHERE status IN ('pendente','processando'))<?
  AND (SELECT count(*) FROM jarvis_tasks WHERE created_at>?)<?
  AND (SELECT count(*) FROM jarvis_tasks)<? RETURNING ${publicColumns.join(',')}`)
  .bind(e.id,e.tipo,e.prompt,e.payload,e.rota_solicitada,e.external_confirmed,actor,now,now,maxActive,now-86400000,maxDay,maxHistory).first();
 if(result)return {status:201,task:task(result)};
 const raced=await getRow(db,e.id);
 return raced?visibleRow(raced)&&sameEnqueue(raced,e)?{status:200,task:task(raced)}:{status:409}:{status:429};
}
export async function statusJarvis(db,id){
 await requireJarvisSchema(db);const row=await getRow(db,id);return visibleRow(row)?task(row):null;
}
function expire(db,now){
 return db.prepare("UPDATE jarvis_tasks SET status='erro',erro='Prazo de execução encerrado; não será executada novamente automaticamente.',updated_at=?,completed_at=? WHERE status='processando' AND lease_expires_at<=?").bind(now,now,now);
}
// P10A.1: an explicitly scoped claim is not an expiry/maintenance poll.
// Every condition that could change after the candidate read is repeated in
// ONE atomic UPDATE. An unavailable expected row (including any active or
// expired processing row) never causes expiry, lease or status writes.
export async function nextJarvisExpected(db,expectedTaskId,{j02Only=false,now=Date.now()}={}){
 if(!jarvisId(expectedTaskId)||expectedTaskId.length!==36||typeof j02Only!=='boolean'||!Number.isSafeInteger(now)||now<=0||!Number.isSafeInteger(now+leaseMs))throw Error('JARVIS_EXPECTED_INVALID');
 await requireJarvisSchema(db);
 const candidate=await db.prepare('SELECT '+columns.join(',')+' FROM jarvis_tasks WHERE id=? AND status=? LIMIT 1').bind(expectedTaskId,'pendente').first();
 const caseId=rowCase(candidate);
 if(!caseId||j02Only&&caseId!=='J02'||!Number.isSafeInteger(candidate.created_at)||!Number.isSafeInteger(candidate.updated_at)||candidate.created_at>now||candidate.updated_at>now)return null;
 const token=crypto.randomUUID(),deadline=now+leaseMs;
 const claimed=await db.prepare(`UPDATE jarvis_tasks SET status='processando',attempts=1,claim_token=?,claimed_at=?,lease_expires_at=?,updated_at=?
  WHERE id=? AND status='pendente' AND attempts=0 AND claim_token IS NULL AND claimed_at IS NULL AND lease_expires_at IS NULL AND completed_at IS NULL
   AND payload=? AND tipo=? AND prompt=? AND rota_solicitada='local' AND external_confirmed=0 AND created_at=? AND updated_at=?
   AND created_at<=? AND updated_at<=?
   AND id=(SELECT id FROM jarvis_tasks WHERE status='pendente' ORDER BY created_at,id LIMIT 1)
   AND NOT EXISTS(SELECT 1 FROM jarvis_tasks WHERE status='processando') RETURNING ${columns.join(',')}`).bind(token,now,deadline,now,expectedTaskId,candidate.payload,candidate.tipo,candidate.prompt,candidate.created_at,candidate.updated_at,now,now).first();
 return task(claimed,{claimed:true});
}
export async function nextJarvis(db,now=Date.now()){
 await requireJarvisSchema(db);
 const candidate=await db.prepare('SELECT '+columns.join(',')+' FROM jarvis_tasks WHERE status=? ORDER BY created_at,id LIMIT 1').bind('pendente').first();
 if(candidate&&!rowCase(candidate))throw Error('JARVIS_LEGACY_PENDING');
 const token=crypto.randomUUID(),deadline=now+leaseMs;
 const [expired,claimed]=await db.batch([
  expire(db,now),
  db.prepare(`UPDATE jarvis_tasks SET status='processando',attempts=1,claim_token=?,claimed_at=?,lease_expires_at=?,updated_at=?
  WHERE status='pendente' AND id=? AND payload=? AND tipo=? AND prompt=? AND rota_solicitada='local' AND external_confirmed=0 AND id=(SELECT id FROM jarvis_tasks WHERE status='pendente' ORDER BY created_at,id LIMIT 1)
   AND NOT EXISTS(SELECT 1 FROM jarvis_tasks WHERE status='processando')
   AND changes()=0 RETURNING ${columns.join(',')}`).bind(token,now,deadline,now,candidate?.id??null,candidate?.payload??null,candidate?.tipo??null,candidate?.prompt??null)
 ]);
 // After expiring work, give the worker an empty poll. It must not start a new
 // task in the same cycle as a timed-out task being retired.
 return task(claimed?.results?.[0],{claimed:true});
}
export async function completeJarvis(db,e,now=Date.now()){
 await requireJarvisSchema(db);if(!validateJarvisComplete(e))return {status:409};
 const prior=await getRow(db,e.id),caseId=rowCase(prior);
 if(!caseId||!validModel(caseId,e.modelo_usado)||e.status==='concluido'&&exactResult(e.resposta,e.modelo_usado)?.case!==caseId)return {status:409};
 const fingerprint=await hash(e);
 const [,updated]=await db.batch([
  expire(db,now),
  db.prepare(`UPDATE jarvis_tasks SET status=?,modelo_usado=?,resposta=?,erro=?,completion_fingerprint=?,completed_at=?,updated_at=?
   WHERE id=? AND status='processando' AND claim_token=? AND lease_expires_at>? AND payload=? AND tipo=? AND prompt=? AND rota_solicitada='local' AND external_confirmed=0 RETURNING ${columns.join(',')}`)
   .bind(e.status,e.modelo_usado,e.resposta,e.erro,fingerprint,now,now,e.id,e.claim_token,now,prior.payload,prior.tipo,prior.prompt)
 ]);
 const done=updated?.results?.[0];
 if(done)return {status:200,task:task(done)};
 const row=await getRow(db,e.id);
 if(!row)return {status:409};
 // A lost response may be retried, but neither an expired task nor a different
 // completion can be overwritten. The same claim+fingerprint is read-only.
 if(visibleRow(row)&&['concluido','erro'].includes(row.status)&&row.claim_token===e.claim_token&&row.completion_fingerprint===fingerprint&&['status','modelo_usado','resposta','erro'].every(k=>row[k]===e[k]))return {status:200,task:task(row)};
 return {status:409};
}

// P10A.2 narrow master-OFF pilot. SQLite's 'now' is stable within one
// sqlite3_step; integer seconds + millisecond fraction avoids floating-point
// rounding and checks the deadline at the actual statement, not before awaits.
export const jarvisPilotClockSQL="(CAST(strftime('%s','now') AS INTEGER)*1000+CAST(substr(strftime('%f','now'),4,3) AS INTEGER))";
const pilotClock=jarvisPilotClockSQL;
const pilotWindowSQL=pilotClock+'<? AND ?<='+pilotClock+'+'+leaseMs;
const actorValid=actor=>typeof actor==='string'&&actor.length===78&&/^admin-session:[a-f0-9]{64}$/.test(actor);
const exactUUID=id=>jarvisId(id)&&id.length===36;
const pilotFixture=row=>rowCase(row)==='J02'&&exactUUID(row.id)&&actorValid(row.actor);
function pilotRowReady(row,scope){
 if(!pilotFixture(row)||row.id!==scope.id||!Number.isSafeInteger(row.created_at)||row.created_at<scope.expiresAt-leaseMs||row.created_at>=scope.expiresAt)return false;
 if(row.status==='pendente')return row.attempts===0&&Number.isSafeInteger(row.updated_at)&&row.updated_at>=row.created_at&&row.updated_at<scope.expiresAt&&
  ['claimed_at','lease_expires_at','claim_token','completed_at','modelo_usado','resposta','erro','completion_fingerprint'].every(k=>row[k]===null);
 if(!Number.isSafeInteger(row.claimed_at)||row.claimed_at<row.created_at||row.claimed_at>=scope.expiresAt||row.lease_expires_at!==row.claimed_at+leaseMs||
  row.attempts!==1||!exactUUID(row.claim_token))return false;
 if(row.status==='processando')return row.updated_at===row.claimed_at&&['completed_at','modelo_usado','resposta','erro','completion_fingerprint'].every(k=>row[k]===null);
 if(row.status!=='concluido'||row.modelo_usado!==MODEL||row.erro!==null||!Number.isSafeInteger(row.completed_at)||
  row.completed_at<row.claimed_at||row.completed_at>=row.lease_expires_at||row.completed_at>=scope.expiresAt||row.updated_at!==row.completed_at||
  typeof row.completion_fingerprint!=='string'||!/^[a-f0-9]{64}$/.test(row.completion_fingerprint)||row.completion_fingerprint.length!==64)return false;
 const result=exactResult(row.resposta,row.modelo_usado);
 return result?.case==='J02'&&result.model_executed===true;
}
async function getPilotRow(db,scope){
 if(!validPilotScope(scope))return null;
 const row=await db.prepare('SELECT '+columns.join(',')+' FROM jarvis_tasks WHERE id=? AND '+pilotWindowSQL+
  ' AND created_at>=? AND created_at<? AND NOT EXISTS(SELECT 1 FROM jarvis_tasks WHERE id<>?)')
  .bind(scope.id,scope.expiresAt,scope.expiresAt,scope.expiresAt-leaseMs,scope.expiresAt,scope.id).first();
 if(!validPilotScope(scope)||!pilotRowReady(row,scope))return null;
 if(row.status==='concluido'){
  const receipt={id:row.id,claim_token:row.claim_token,status:row.status,modelo_usado:row.modelo_usado,resposta:row.resposta,erro:row.erro};
  if(await hash(receipt)!==row.completion_fingerprint||!validPilotScope(scope))return null;
 }
 return row;
}
function pilotEnqueueReplay(row,e,actor){
 return row&&row.actor===actor&&sameEnqueue(row,e)?{status:200,task:task(row)}:{status:409};
}
export async function enqueueJarvisPilot(db,e,actor,scope){
 if(!validPilotScope(scope)||e?.id!==scope.id||rowCase(e)!=='J02'||!actorValid(actor))return {status:409};
 await requireJarvisSchema(db);
 const prior=await getPilotRow(db,scope);
 if(prior)return pilotEnqueueReplay(prior,e,actor);
 // Only one history row ever in the authorized pilot; no maintenance, no
 // replacement. D1 statement checks vacancy and the actual server deadline.
 const result=await db.prepare(`INSERT OR IGNORE INTO jarvis_tasks(id,tipo,prompt,payload,rota_solicitada,external_confirmed,actor,created_at,updated_at)
  SELECT ?,?,?,?,?,?,?,${pilotClock},${pilotClock} WHERE ${pilotWindowSQL} AND NOT EXISTS(SELECT 1 FROM jarvis_tasks) RETURNING ${columns.join(',')} `)
  .bind(e.id,e.tipo,e.prompt,e.payload,e.rota_solicitada,e.external_confirmed,actor,scope.expiresAt,scope.expiresAt).first();
 if(result)return {status:201,task:task(result)};
 return pilotEnqueueReplay(await getPilotRow(db,scope),e,actor);
}
export async function statusJarvisPilot(db,scope){
 if(!validPilotScope(scope))return null;
 await requireJarvisSchema(db);
 const row=await getPilotRow(db,scope);
 return row?task(row):null;
}
export async function nextJarvisPilot(db,scope){
 if(!validPilotScope(scope))return null;
 await requireJarvisSchema(db);
 const candidate=await getPilotRow(db,scope);
 if(!candidate||candidate.status!=='pendente')return null;
 const claimToken=crypto.randomUUID();
 const claimed=await db.prepare(`UPDATE jarvis_tasks SET status='processando',attempts=1,claim_token=?,claimed_at=${pilotClock},lease_expires_at=${pilotClock}+${leaseMs},updated_at=${pilotClock}
  WHERE id=? AND status='pendente' AND attempts=0 AND claim_token IS NULL AND claimed_at IS NULL AND lease_expires_at IS NULL AND completed_at IS NULL
   AND modelo_usado IS NULL AND resposta IS NULL AND erro IS NULL AND completion_fingerprint IS NULL
   AND payload=? AND tipo=? AND prompt=? AND actor=? AND rota_solicitada='local' AND external_confirmed=0 AND created_at=? AND updated_at=?
   AND created_at<=${pilotClock} AND updated_at<=${pilotClock} AND ${pilotWindowSQL}
   AND id=(SELECT id FROM jarvis_tasks WHERE status='pendente' ORDER BY created_at,id LIMIT 1)
   AND NOT EXISTS(SELECT 1 FROM jarvis_tasks WHERE status='processando')
   AND NOT EXISTS(SELECT 1 FROM jarvis_tasks WHERE id<>?) RETURNING ${columns.join(',')} `)
  .bind(claimToken,scope.id,candidate.payload,candidate.tipo,candidate.prompt,candidate.actor,candidate.created_at,candidate.updated_at,scope.expiresAt,scope.expiresAt,scope.id).first();
 return task(claimed,{claimed:true});
}
export function validateJarvisPilotComplete(input,expectedId){
 const e=validateJarvisComplete(input);
 if(!e||!exactUUID(expectedId)||e.id!==expectedId||!exactUUID(e.claim_token)||e.status!=='concluido'||e.modelo_usado!==MODEL||e.erro!==null)return null;
 const result=exactResult(e.resposta,e.modelo_usado);
 return result?.case==='J02'&&result.model_executed===true?e:null;
}
function pilotReceipt(row,e,fingerprint){
 return row?.status==='concluido'&&row.claim_token===e.claim_token&&row.completion_fingerprint===fingerprint&&
  ['status','modelo_usado','resposta','erro'].every(k=>row[k]===e[k])?{status:200,task:task(row)}:{status:409};
}
export async function completeJarvisPilot(db,input,scope){
 if(!validPilotScope(scope))return {status:409};
 const e=validateJarvisPilotComplete(input,scope.id);if(!e)return {status:409};
 await requireJarvisSchema(db);
 const fingerprint=await hash(e);
 const prior=await getPilotRow(db,scope);
 if(!prior)return {status:409};
 // Identical terminal retry is a pure read. A wrong token or different body
 // never touches any row. No expire(), batch, cleanup or fallback here.
 if(prior.status==='concluido')return pilotReceipt(prior,e,fingerprint);
 if(prior.status!=='processando'||prior.claim_token!==e.claim_token)return {status:409};
 const done=await db.prepare(`UPDATE jarvis_tasks SET status='concluido',modelo_usado=?,resposta=?,erro=NULL,completion_fingerprint=?,completed_at=${pilotClock},updated_at=${pilotClock}
  WHERE id=? AND status='processando' AND attempts=1 AND claim_token=? AND lease_expires_at=? AND lease_expires_at>${pilotClock}
   AND claimed_at=? AND claimed_at<=${pilotClock} AND updated_at=? AND created_at=? AND completion_fingerprint IS NULL
   AND completed_at IS NULL AND modelo_usado IS NULL AND resposta IS NULL AND erro IS NULL
   AND payload=? AND tipo=? AND prompt=? AND actor=? AND rota_solicitada='local' AND external_confirmed=0
   AND ${pilotWindowSQL} AND NOT EXISTS(SELECT 1 FROM jarvis_tasks WHERE id<>?) RETURNING ${columns.join(',')} `)
  .bind(e.modelo_usado,e.resposta,fingerprint,scope.id,e.claim_token,prior.lease_expires_at,prior.claimed_at,prior.updated_at,prior.created_at,prior.payload,prior.tipo,prior.prompt,prior.actor,scope.expiresAt,scope.expiresAt,scope.id).first();
 if(done)return {status:200,task:task(done)};
 // Concurrent identical winner: read-only reconciliation, never second write.
 return pilotReceipt(await getPilotRow(db,scope),e,fingerprint);
}
