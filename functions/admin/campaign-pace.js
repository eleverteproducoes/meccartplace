import { humanDecisionActorFor } from './_middleware.js';
import { ensureCampaignPace, readCampaignPace, setCampaignPace, PACE_PREVIEW } from '../../lib/campaign-pace.js';
import { ensureAffiliateReconciliation, readLimit } from './affiliate-reconciliation.js';
const json=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store'}});
async function prepare(db){await ensureCampaignPace(db);await ensureAffiliateReconciliation(db);}
export async function onRequestGet({request,env}){
 if(new URL(request.url).origin!==PACE_PREVIEW)return json({error:'Disponível apenas no Preview.'},404);
 try{await prepare(env.TRAFFIC_DB);return json(await readCampaignPace(env.TRAFFIC_DB));}
 catch{return json({error:'Não foi possível carregar o ritmo. Nenhum limite foi removido.'},503);}
}
export async function onRequestPost({request,env,data}){
 if(new URL(request.url).origin!==PACE_PREVIEW)return json({error:'Disponível apenas no Preview.'},404);
 if(request.headers.get('Origin')!==PACE_PREVIEW||!/^application\/json(?:;|$)/i.test(request.headers.get('Content-Type')||''))
  return json({error:'Origem ou formato inválido.'},403);
 if(!humanDecisionActorFor(data,request,env.TRAFFIC_DB))return json({error:'Entre no painel com sua sessão administrativa para decidir.'},403);
 const body=await readLimit(request,1800),db=env.TRAFFIC_DB;
 if(!body)return json({error:'Decisão inválida.'},400);
 try{
  await prepare(db);
  if(!await setCampaignPace(db,body))return json({error:'O nível mudou, faltam os sinais de demanda ou o motivo da decisão está incompleto. Atualize e confira.'},409);
  return json(await readCampaignPace(db));
 }catch{return json({error:'Não foi possível registrar a decisão.'},503);}
}
