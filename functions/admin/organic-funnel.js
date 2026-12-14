import { flushEditorialWaitlist } from '../../lib/organic-editorial.js';
import { FUNNEL_PREVIEW, readOrganicFunnel, saveOrganicFunnelCounts } from '../../lib/organic-funnel.js';
import { readLimit } from './affiliate-reconciliation.js';
const json=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'no-store'}});
const preview=req=>new URL(req.url).origin===FUNNEL_PREVIEW;
export async function onRequestGet({env,request}){
 if(!preview(request))return json({error:'Disponível apenas no Preview.'},404);
 try{return json(await readOrganicFunnel(env.TRAFFIC_DB));}
 catch{return json({error:'Não foi possível carregar o funil.'},503);}
}
export async function onRequestPost({env,request}){
 if(!preview(request))return json({error:'Disponível apenas no Preview.'},404);
 if(request.headers.get('Origin')!==FUNNEL_PREVIEW||!/^application\/json(?:\s*;|$)/i.test(request.headers.get('Content-Type')||''))
  return json({error:'Origem ou formato inválido.'},403);
 const data=await readLimit(request,600);
 try{
  if(data?.action==='prepare_redmi'){
   const db=env.TRAFFIC_DB, before=await readOrganicFunnel(db);
   if(before.pilot.state==='needs-campaign'&&before.pilot.reviewId){
    await flushEditorialWaitlist(db,Date.now(),{proposalId:before.pilot.reviewId});
    const result=await readOrganicFunnel(db);
    if(result.pilot.state==='needs-campaign')return json({error:'O rascunho não foi criado. Confira o limite e a versão atual em Revisões.'},409);
    return json(result);
   }
   return json(before);
  }
  if(!await saveOrganicFunnelCounts(env.TRAFFIC_DB,data))
   return json({error:'Use o dia atual e informe contagens válidas. Os envios não podem exceder os pedidos.'},400);
  return json(await readOrganicFunnel(env.TRAFFIC_DB));
 }catch{return json({error:'Não foi possível salvar a contagem.'},503);}
}
