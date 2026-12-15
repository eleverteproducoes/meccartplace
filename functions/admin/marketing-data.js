import { ensureCampaignPace, paceError } from '../../lib/campaign-pace.js';
import { ensureBrandSelection } from '../../lib/brand-selection.js';
import { releaseFacts } from '../../lib/release-facts.js';
import { campaignReviewPermits } from '../../lib/review-publication-choice.js';
import { LINK_GUARD_PREVIEW, LINK_GATE_ERROR, releaseDestination, compatibleReleaseText } from '../../lib/affiliate-link-guard.js';
import { ensureMarketing,marketingData,saveCampaign,finishCampaignDrafts } from '../../lib/marketing.js';
const fail=(error,status)=>Response.json({error},{status});
export async function onRequestGet({env,request}){
 const days=Number(new URL(request.url).searchParams.get('days')||30);
 if(![7,30,90].includes(days))return fail('Período inválido.',400);
 try{return Response.json(await marketingData(env.TRAFFIC_DB,days))}catch{return fail('Marketing indisponível.',503)}
}
export async function onRequestPost({env,request}){
 if(request.headers.get('Origin')!==new URL(request.url).origin||request.headers.get('Content-Type')!=='application/json')return fail('Origem inválida.',403);
 const size=Number(request.headers.get('Content-Length'));if(!size||size>10000)return fail('Solicitação inválida.',400);
 const body=await request.json().catch(()=>null);if(!body)return fail('Dados inválidos.',400);
 try{
  const db=env.TRAFFIC_DB;
  if(new URL(request.url).origin===LINK_GUARD_PREVIEW)await ensureCampaignPace(db);
  if(body.action==='finish_drafts'){
   if(new URL(request.url).origin!=='https://feature-control-theme.meccartplace.pages.dev')return fail('Disponível apenas no Preview.',404);
   await ensureMarketing(db);
   const finished=await finishCampaignDrafts(db,body.rows);
   if(finished===null)return fail('Selecione entre 1 e 30 rascunhos distintos.',400);
   if(!finished)return fail('A seleção mudou. Atualize a lista. Nenhuma campanha foi encerrada.',409);
   return onRequestGet({env,request});
  }
  await ensureMarketing(db);
  const c=body.campaign;
  if(new URL(request.url).origin===LINK_GUARD_PREVIEW&&c?.status==='active'){
   await ensureBrandSelection(db);
   const destination=c.target==='catalog'?{url:'',partner:'catalog'}:await releaseDestination(db,{productId:c.target,id:c.id});
   if(!destination||!compatibleReleaseText(c.caption,destination))return fail(LINK_GATE_ERROR,409);
   const facts=await releaseFacts(db,{productId:c.target,destination:destination.url,segments:[c.name,c.caption]});
   if(!facts.ok)return fail(facts.error,409);
   if(!await campaignReviewPermits(db,c.id,c.target,c.caption))return fail('A versão mais recente não está aprovada em Revisões.',409);
  }
  if(!await saveCampaign(db,body.campaign,body.version))return fail('Confira os campos, o produto e a versão da campanha.',409);
  return onRequestGet({env,request});
 }catch(error){const blocked=paceError(error);return fail(blocked||'Não foi possível salvar.',blocked?409:503)}
}