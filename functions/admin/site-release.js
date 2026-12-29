import {humanDecisionActorFor} from './_middleware.js';
import {listSiteReleases,decideSiteRelease} from '../../lib/site-release.js';
import {retrySiteReleaseTask} from '../../lib/site-release-outbox.js';
const preview='https://feature-control-theme.meccartplace.pages.dev';
const json=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'no-store','X-Robots-Tag':'noindex, nofollow'}});
const failure=e=>json({error:e?.message==='SITE_RELEASE_SCHEMA_REQUIRED'?'Migration 005 do Preview necessária. Nenhuma alteração foi realizada.':e?.message==='SITE_RELEASE_OUTBOX_SCHEMA_REQUIRED'?'Migration 009 do Preview necessária. Nenhuma alteração foi realizada.':e?.message==='TRANSACTION_INVARIANTS_SCHEMA_REQUIRED'?'Migration 015 do Preview necessária. Nenhuma alteração foi realizada.':'Não foi possível concluir. Nenhuma conclusão de publicação foi presumida.'},503);
export async function onRequestGet({request,env,data}){
 if(new URL(request.url).origin!==preview)return json({error:'Disponível apenas no Preview.'},404);
 const id=new URL(request.url).searchParams.get('id');
 if(id!==null&&!/^sr-[a-f0-9-]{36}$/.test(id))return json({error:'Solicitação inválida.'},400);
 try{const result=await listSiteReleases(env.TRAFFIC_DB,id);return result?json(result):json({error:'Solicitação não encontrada.'},404);}catch(e){return failure(e);}
}
export async function onRequestPost({request,env,data}){
 if(new URL(request.url).origin!==preview)return json({error:'Disponível apenas no Preview.'},404);
 const actor=humanDecisionActorFor(data,request,env.TRAFFIC_DB);
 if(!actor)return json({error:'Sessão administrativa necessária.'},403);
 if(request.headers.get('Origin')!==preview||!/^application\/json(?:\s*;|$)/i.test(request.headers.get('Content-Type')||''))return json({error:'Origem ou formato inválido.'},403);
 const length=Number(request.headers.get('Content-Length'));
 if(length>1024)return json({error:'Conteúdo muito grande.'},413);
 const reader=request.body?.getReader();let chunks=[],size=0;
 if(reader){try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>1024){await reader.cancel();return json({error:'Conteúdo muito grande.'},413);}chunks.push(value);}}catch{return json({error:'Conteúdo inválido.'},400);}}
 let body=null;try{const bytes=new Uint8Array(size);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.byteLength;}body=JSON.parse(new TextDecoder().decode(bytes));}catch{}
 if(!body||body.confirmed!==true||!['approve','publish','discard','retry_task'].includes(body.action)||!/^sr-[a-f0-9-]{36}$/.test(body.id||'')||!/^([a-f0-9]{64})$/.test(body.fingerprint||''))return json({error:'Confirme a ação e a versão exata.'},400);
 try{
  if(body.action==='retry_task'){
   if(typeof body.taskId!=='string'||body.taskId.length>180||!body.taskId.startsWith(body.id+':')||
    !/^sr-[a-f0-9-]{36}:[a-z0-9_-]{1,80}:(creative|seo|gallery)$/.test(body.taskId)||
    !Number.isSafeInteger(body.expectedUpdatedAt)||body.expectedUpdatedAt<=0||!Number.isSafeInteger(body.expectedAttempts)||body.expectedAttempts<0)
    return json({error:'Selecione a tarefa e a versão exata.'},400);
   const result=await retrySiteReleaseTask(env.TRAFFIC_DB,{...body,data,request});
   return result?json(result):json({error:'A tarefa mudou, não pode ser repetida ou o produto foi alterado. Atualize a fila.'},409);
  }
  const result=await decideSiteRelease(env.TRAFFIC_DB,{...body,data,request});return result?json(result):json({error:'Solicitação alterada, inválida ou já decidida. Atualize a fila.'},409);
 }
 catch(e){if(/^A (vitrine mudou|proposta ainda precisa|proposta contém)/.test(e?.message||''))return json({error:e.message},409);return failure(e);}
}
