import { humanDecisionActorFor } from './_middleware.js';
import { REVIEW_PREVIEW } from '../../lib/review-dedupe.js';
import { decideBrandSelection, selectionData } from '../../lib/brand-selection.js';
import { readLimit } from './affiliate-reconciliation.js';

const json=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store'}});
const preview=request=>new URL(request.url).origin===REVIEW_PREVIEW;
export async function onRequestGet({request,env}){
 if(!preview(request))return json({error:'Disponível apenas no Preview.'},404);
 try{return json(await selectionData(env.TRAFFIC_DB));}catch{return json({error:'Seleção indisponível.'},503);}
}
export async function onRequestPost({request,env,data}){
 if(!preview(request))return json({error:'Disponível apenas no Preview.'},404);
 if(request.headers.get('Origin')!==REVIEW_PREVIEW||!/^application\/json(?:\s*;|$)/i.test(request.headers.get('Content-Type')||''))
  return json({error:'Origem ou formato inválido.'},403);
 const actor=humanDecisionActorFor(data,request,env.TRAFFIC_DB);
 if(!actor)return json({error:'Entre no painel com sua sessão administrativa para decidir.'},403);
 const body=await readLimit(request,4000);
 if(body?.confirmed!==true)return json({error:'Confirme a decisão sobre a versão exata.'},400);
 try{
  const r=await decideBrandSelection(env.TRAFFIC_DB,body,Date.now(),{actor});
  if(r==='saved')return json(await selectionData(env.TRAFFIC_DB));
  return json({error:r==='stale'?'A fila mudou ou falta aprovar a marca. Atualize antes de decidir.':
   'Confira a evidência, as confirmações e o motivo da decisão.'},r==='stale'?409:400);
 }catch{return json({error:'Não foi possível registrar a decisão.'},503);}
}
