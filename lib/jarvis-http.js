import { jarvisAccess,validPilotScope,jarvisWorkerAuthorized,jarvisApiPaths,jarvisAdminPaths } from './jarvis-policy.js';
import { signedJarvisActor } from '../functions/admin/_middleware.js';
import { jarvisLimits,jarvisId,parseJarvisJSON,validateJarvisEnqueue,validateJarvisComplete,enqueueJarvis,statusJarvis,nextJarvis,nextJarvisExpected,completeJarvis,enqueueJarvisPilot,statusJarvisPilot,nextJarvisPilot,validateJarvisPilotComplete,completeJarvisPilot } from './jarvis-tasks.js';

const headers={'Cache-Control':'no-store, private','X-Robots-Tag':'noindex, nofollow','Referrer-Policy':'no-referrer'};
const json=(body,status=200,extra={})=>Response.json(body,{status,headers:{...headers,...extra}});
const error=(status,message)=>json({error:message},status);
const method=(req,expected)=>req.method===expected?null:json({error:'Método não permitido.'},405,{Allow:expected});
function canonicalRoute(context,action,admin=false){
 const {request,env}=context,url=new URL(request.url);
 const pathAllowed=jarvisApiPaths.has(url.pathname)&&url.pathname==='/api/jarvis/'+action||admin&&jarvisAdminPaths.has(url.pathname)&&url.pathname==='/admin/jarvis/'+action;
 return pathAllowed?jarvisAccess(env,request):null;
}
function foreignOrigin(request){
 const origin=request.headers.get('Origin');
 return origin!==null&&origin!==new URL(request.url).origin||request.headers.get('Sec-Fetch-Site')==='cross-site';
}
function jsonRequest(request,requireOrigin){
 return (!requireOrigin||request.headers.get('Origin')===new URL(request.url).origin)&&!foreignOrigin(request)&&/^application\/json(?:\s*;.*)?$/i.test(request.headers.get('Content-Type')||'');
}
async function readBody(request,max){
 const length=request.headers.get('Content-Length');
 if(length!==null&&(!/^\d+$/.test(length)||Number(length)>max))return {status:413};
 const reader=request.body?.getReader();if(!reader)return {status:400};
 const chunks=[];let total=0;
 try{
  for(;;){
   const {done,value}=await reader.read();if(done)break;
   total+=value.byteLength;
   if(total>max){await reader.cancel().catch(()=>{});return {status:413};}
   chunks.push(value);
  }
  if(!total)return {status:400};
  const buffer=new Uint8Array(total);let pos=0;
  for(const c of chunks){buffer.set(c,pos);pos+=c.byteLength;}
  return {status:200,data:parseJarvisJSON(new TextDecoder('utf-8',{fatal:true}).decode(buffer))};
 }catch{return {status:400};}
}
const unavailable=()=>error(503,'Jarvis indisponível. Confira a migration e o ambiente antes de repetir.');
const invalid=status=>error(status,status===413?'Conteúdo acima do limite.':'Confira os dados da tarefa.');
const unauthorized=()=>error(401,'Sessão ou credencial necessária.');
const missing=()=>error(404,'Jarvis indisponível neste ambiente ou tarefa não encontrada.');
// Never persist an exact configured credential in a prompt, payload or result.
// Check only known relevant env values (not arbitrary environment contents).
function containsConfiguredSecret(env,values){
 const secrets=[env?.JARVIS_TOKEN,env?.ADMIN_PASSWORD].filter(v=>typeof v==='string'&&v.length>=32)
  .concat([env?.OPENAI_API_KEY,env?.ANTHROPIC_API_KEY].filter(v=>typeof v==='string'&&v.length>=16));
 if(!secrets.length)return false;
 function scan(v){
  if(typeof v==='string')return secrets.some(secret=>v.includes(secret));
  if(v&&typeof v==='object')return Object.entries(v).some(([key,value])=>scan(key)||scan(value));
  return false;
 }
 return values.some(scan);
}

export async function handleJarvisEnqueue(context){
 const {request,env}=context;
 const scope=canonicalRoute(context,'enqueue',true);if(!scope)return missing();
 const pilot=scope.mode==='pilot',url=new URL(request.url);
 const bad=method(request,'POST');if(bad)return bad;
 if(url.searchParams.size||pilot&&(url.href.includes('?')||url.hash))return invalid(400);
 if(!jsonRequest(request,true))return error(403,'Origem ou formato inválido.');
 const actor=await signedJarvisActor(request,env);if(!actor)return unauthorized();
 const parsed=await readBody(request,jarvisLimits.enqueueBytes);if(parsed.status!==200)return invalid(parsed.status);
 const entry=validateJarvisEnqueue(parsed.data);if(!entry)return invalid(400);
 if(pilot){
  if(!validPilotScope(scope))return missing();
  if(!Object.hasOwn(parsed.data,'request_id'))return invalid(400);
  if(entry.id!==scope.id||JSON.parse(entry.payload).case!=='J02')return error(403,'Tarefa fora do escopo do piloto.');
 }
 if(containsConfiguredSecret(env,[entry.prompt,entry.tipo,JSON.parse(entry.payload)]))return error(400,'Retire credenciais do conteúdo antes de enviar.');

 try{
  const result=pilot?await enqueueJarvisPilot(env.TRAFFIC_DB,entry,actor,scope):await enqueueJarvis(env.TRAFFIC_DB,entry,actor);
  if(result.task)return json({task:result.task},result.status);
  return error(result.status,result.status===429?'Limite da fila ou de tarefas atingido. Nenhuma tarefa criada.':'Identificador já utilizado com outros dados.');
 }catch{return unavailable();}
}
export async function handleJarvisStatus(context){
 const {request,env}=context;
 const scope=canonicalRoute(context,'status',true);if(!scope)return missing();
 const pilot=scope.mode==='pilot';
 const bad=method(request,'GET');if(bad)return bad;
 if(foreignOrigin(request)||pilot&&request.headers.get('Origin')!==new URL(request.url).origin)return error(403,'Origem inválida.');
 const actor=await signedJarvisActor(request,env);if(!actor)return unauthorized();
 const url=new URL(request.url),values=url.searchParams.getAll('id');
 if(values.length!==1||!jarvisId(values[0])||[...url.searchParams.keys()].some(k=>k!=='id'))return invalid(400);
 if(pilot){
  if(!validPilotScope(scope))return missing();
  if(url.hash||url.search!=='?id='+values[0]||values[0].length!==36)return invalid(400);
  if(values[0]!==scope.id)return missing();
 }
 try{const task=pilot?await statusJarvisPilot(env.TRAFFIC_DB,scope):await statusJarvis(env.TRAFFIC_DB,values[0]);return task?json({task}):missing();}
 catch{return unavailable();}
}
async function workerAccess(context,action,expected){
 const {request,env}=context;
 const scope=canonicalRoute(context,action);if(!scope)return {bad:missing()};
 const bad=method(request,expected);if(bad)return {bad};
 if(request.headers.has('Origin')||[...request.headers.keys()].some(k=>k.startsWith('sec-fetch-'))||foreignOrigin(request)||/prefetch|prerender/i.test((request.headers.get('Purpose')||'')+' '+(request.headers.get('Sec-Purpose')||'')))return {bad:error(403,'Acesso somente para o worker.')};
 if(!await jarvisWorkerAuthorized(env,request))return {bad:unauthorized()};
 if(scope.mode==='pilot'&&!validPilotScope(scope))return {bad:missing()};
 return {scope};
}
// Raw canonical query only: percent-encoded names/values, separators,
// duplicate or unknown parameters and a bare question mark all fail closed.
function expectedNextQuery(url){
 if(url.hash)return {ok:false};
 if(!url.search)return {ok:!url.href.includes('?'),id:null};
 const prefix='?expected_task_id=';
 if(!url.search.startsWith(prefix))return {ok:false};
 const id=url.search.slice(prefix.length);
 return id.length===36&&jarvisId(id)?{ok:true,id}:{ok:false};
}
function restrictedNextScope(env,id){
 const flag=env?.JARVIS_PILOT_RESTRICTED,configured=env?.JARVIS_PILOT_TASK_ID;
 if(flag===undefined||flag==='0'){
  // Stale restriction configuration cannot silently open legacy polling.
  return configured===undefined||configured===''?{ok:true,j02Only:false}:{ok:false,status:503};
 }
 if(flag!=='1'||!jarvisId(configured)||configured.length!==36)return {ok:false,status:503};
 if(id===null)return {ok:false,status:400};
 if(id!==configured)return {ok:false,status:403};
 return {ok:true,j02Only:true};
}
export async function handleJarvisNext(context){
 const access=await workerAccess(context,'next','GET');if(access.bad)return access.bad;
 if(context.request.body!==null)return invalid(400);
 const query=expectedNextQuery(new URL(context.request.url));
 if(!query.ok)return invalid(400);
 if(access.scope.mode==='pilot'){
  if(query.id===null)return invalid(400);
  if(query.id!==access.scope.id)return error(403,'Tarefa fora do escopo do piloto.');
  try{return json({task:await nextJarvisPilot(context.env.TRAFFIC_DB,access.scope)});}catch{return unavailable();}
 }
 const scope=restrictedNextScope(context.env,query.id);
 if(!scope.ok)return scope.status===503?unavailable():scope.status===403?error(403,'Tarefa fora do escopo do piloto.'):invalid(400);
 try{
  const task=query.id===null?await nextJarvis(context.env.TRAFFIC_DB):await nextJarvisExpected(context.env.TRAFFIC_DB,query.id,{j02Only:scope.j02Only});
  return json({task});
 }catch{return unavailable();}
}
export async function handleJarvisComplete(context){
 const access=await workerAccess(context,'complete','POST');if(access.bad)return access.bad;
 const {request,env}=context,pilot=access.scope.mode==='pilot',url=new URL(request.url);
 if(url.searchParams.size||pilot&&(url.href.includes('?')||url.hash))return invalid(400);
 if(!jsonRequest(request,false))return error(403,'Origem ou formato inválido.');
 const parsed=await readBody(request,jarvisLimits.completeBytes);if(parsed.status!==200)return invalid(parsed.status);
 const completion=validateJarvisComplete(parsed.data);if(!completion)return invalid(400);
 if(pilot){
  if(!validPilotScope(access.scope))return missing();
  if(completion.id!==access.scope.id)return error(403,'Tarefa fora do escopo do piloto.');
  if(!validateJarvisPilotComplete(completion,access.scope.id))return invalid(400);
 }
 if(containsConfiguredSecret(env,[completion.modelo_usado,completion.resposta,completion.erro]))return error(400,'Retire credenciais do resultado antes de enviar.');
 try{
  const result=pilot?await completeJarvisPilot(env.TRAFFIC_DB,completion,access.scope):await completeJarvis(env.TRAFFIC_DB,completion);
  return result.task?json({ok:true,task:result.task},result.status):error(409,'Tarefa ou tentativa alterada, expirada ou concluída com outros dados.');
 }catch{return unavailable();}
}
