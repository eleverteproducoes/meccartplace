import { MARKET_PREVIEW, knowledgeIds, refreshKnowledge, readKnowledge, ensureKnowledge,
 addKnowledgeNote, reviewKnowledgeNote } from '../../lib/agent-knowledge.js';
import { readLimit } from './affiliate-reconciliation.js';
const respond=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'no-store'}});
const allowed=r=>new URL(r.url).origin===MARKET_PREVIEW;
export async function onRequestGet({request,env}){
 if(!allowed(request))return respond({error:'Disponível apenas no Preview.'},404);
 const url=new URL(request.url),id=url.searchParams.get('agente')||'';
 if(id&&!knowledgeIds.includes(id))return respond({error:'Agente desconhecido.'},400);
 try{return respond(await readKnowledge(env.TRAFFIC_DB,id,Date.now(),url.searchParams.get('q'),Number(url.searchParams.get('pagina')||0)));}
 catch{return respond({error:'Não foi possível carregar a base.'},503);}
}
export async function onRequestPost({request,env}){
 if(!allowed(request))return respond({error:'Disponível apenas no Preview.'},404);
 if(request.headers.get('Origin')!==MARKET_PREVIEW||!/^application\/json(?:\s*;|$)/i.test(request.headers.get('Content-Type')||''))
  return respond({error:'Origem ou formato inválido.'},403);
 const p=await readLimit(request,8000),db=env.TRAFFIC_DB;
 if(!p||!knowledgeIds.includes(p.agent)||!['refresh','record','review'].includes(p.action))return respond({error:'Ação ou agente inválido.'},400);
 try{
  await ensureKnowledge(db);
  const ok=p.action==='refresh'?await refreshKnowledge(db,p.agent):p.action==='record'?await addKnowledgeNote(db,p.agent,p):await reviewKnowledgeNote(db,p.agent,p);
  return ok?respond(await readKnowledge(db,p.agent,Date.now(),p.query,p.page)):
   respond({error:'Não foi possível salvar. Confira fonte, data, duplicidade, revisão da versão anterior e se o registro está válido.'},409);
 }catch{return respond({error:'Não foi possível concluir. Nenhuma campanha ou publicação foi alterada.'},503);}
}
