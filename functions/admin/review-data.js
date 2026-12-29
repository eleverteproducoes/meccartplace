import {hasHumanProposalReceipt,humanReceiptGuard} from '../../lib/publication-human.js';
import { humanPublicationRequired,PRODUCTION_ORIGIN } from '../../lib/human-publication-policy.js';
import { humanDecisionActorFor } from './_middleware.js';
import { catalogChangeKinds } from '../../assets/decision-model.js';
import { ensureCampaignPace, paceError } from '../../lib/campaign-pace.js';
import { ensurePublicationTimeline } from '../../lib/publication-timeline.js';
﻿import { archiveOlderReview, reviewViews } from '../../lib/review-versions.js';
import { claimReview, ensureReviewDedupe, releaseReview, reviewHandle, reviewDecisionSnapshot, reviewDecisionVersion, decisionSnapshotWhere, decisionSnapshotArgs, REVIEW_PREVIEW } from '../../lib/review-dedupe.js';
import { reviewRepresentative } from '../../lib/review-preview.js';
import { reviewAgentUpdate, reapprovePublicationProposal, teamStatus, ensureTeam } from '../../lib/ai-team.js';

const headers={'Cache-Control':'no-store'};
const json=(data,status=200)=>Response.json(data,{status,headers});
const validVersion=value=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value);
const stale=()=>json({error:'A identidade ou versão da proposta não foi confirmada. Atualize a fila antes de decidir.'},409);
const interactive=()=>json({error:'Entre no painel com sua sessão administrativa para decidir.'},403);

// Never accept body.actor or Basic as a decision authority. The actor is injected
// by the validated middleware session, before the handler reaches the database.
async function confirmedKey(db,id,fingerprint){
 if(!validVersion(fingerprint))return null;
 const row=await db.prepare('SELECT exact_key FROM review_exact_index WHERE proposal_id=?').bind(id).first();
 return row?.exact_key&&await reviewHandle(row.exact_key)===fingerprint?row.exact_key:null;
}

export async function onRequestGet({env,request}){
 const db=env.TRAFFIC_DB;
 try{
  const {searchParams}=new URL(request.url);
  if(searchParams.has('alerts')){
    const {results:alerts}=await db.prepare("SELECT id,name,status FROM ai_agents WHERE enabled=1 AND status IN ('error','blocked') ORDER BY name").all();
    return json({alerts});
  }
  const id=searchParams.get('id');
  const dedupe=new URL(request.url).origin===REVIEW_PREVIEW,view=searchParams.get('view');
  return json(await teamStatus(db,'reviews',{selected:id&&id.length<=128?id:'',dedupe,reviewView:dedupe&&reviewViews.has(view)?view:'legacy'}));
 }catch{return json({error:'Fila de revisão indisponível.'},503);}
}

export async function onRequestPost({request,env,data}){
 if(request.headers.get('Origin')!==new URL(request.url).origin||request.headers.get('Content-Type')!=='application/json')
  return json({error:'Origem ou formato inválido.'},403);
 const modern=new URL(request.url).origin===REVIEW_PREVIEW;
 if(!modern&&humanPublicationRequired(env,request))return json({error:'Abra o ambiente canônico para registrar decisões.'},404);
 const actor=modern?humanDecisionActorFor(data,request,env.TRAFFIC_DB):null;
 if(modern&&!actor)return interactive();
 const body=await request.json().catch(()=>null);
 if(modern&&body?.autoVitrine===true)return json({error:'Aprovação e publicação são decisões separadas. Aprove o conteúdo e use a Sala de Publicação.'},409);
 if(modern&&body?.id&&(!validVersion(body.reviewFingerprint)||!validVersion(body.reviewDecisionVersion)))return stale();
 if(body?.action==='reapprove_publication'){
  if(!modern)return json({error:'Disponível apenas no Preview.'},404);
  if(body.confirmed!==true||typeof body.id!=='string'||!validVersion(body.reviewFingerprint)||!validVersion(body.reviewDecisionVersion))return stale();
  try{
   const db=env.TRAFFIC_DB;await ensureTeam(db);await ensureReviewDedupe(db);
   const row=await reviewDecisionSnapshot(db,body.id);
   if(!row||!await confirmedKey(db,body.id,body.reviewFingerprint)||await reviewDecisionVersion(row)!==body.reviewDecisionVersion)return stale();
   if(!await reapprovePublicationProposal(env,row,{data,request}))return json({error:'Material já autorizado ou desatualizado. Atualize ou gere nova versão.'},409);
   return json({ok:true,status:row.status,humanReceipt:true,detail:'Revisão humana registrada. Nada foi publicado.'});
  }catch{return json({error:'Não foi possível registrar a revisão humana.'},503);}
 }
 if(body?.action==='withdraw'){
  if(typeof body.id!=='string'||!body.id||body.id.length>128||!['awaiting_review','approved'].includes(body.expectedStatus)||typeof body.expectedTitle!=='string'||!Number.isSafeInteger(body.createdAt))return json({error:'Proposta inválida. Atualize a fila.'},400);
  const db=env.TRAFFIC_DB;
  let key,attempt,done=false;
  try{
    await ensureTeam(db);
    const entry=modern?await reviewRepresentative(db,body.id):await db.prepare('SELECT * FROM ai_proposals WHERE id=?').bind(body.id).first();
    if(!entry||entry.id!==body.id||entry.status!==body.expectedStatus||entry.title!==body.expectedTitle||Number(entry.created_at)!==body.createdAt)return json({error:'A proposta mudou ou saiu da fila. Atualize antes de retirar.'},409);
    if(modern){
      if(entry.reviewFingerprint!==body.reviewFingerprint||entry.reviewDecisionVersion!==body.reviewDecisionVersion)return stale();
      key=await confirmedKey(db,body.id,body.reviewFingerprint);
      if(!key||!(attempt=await claimReview(db,body.id,key)))return json({error:'Outra decisão está em andamento ou já foi registrada.'},409);
    }
    const detail='Retirada da fila pela administração. Sem aprovação, publicação ou exclusão de histórico.';
    const snapshotSql=modern?decisionSnapshotWhere('ai_proposals')+` AND EXISTS(
      SELECT 1 FROM review_exact_index i JOIN review_exact_decisions d ON d.exact_key=i.exact_key
      WHERE i.proposal_id=ai_proposals.id AND i.exact_key=? AND d.proposal_id=ai_proposals.id AND d.attempt=? AND d.state='running')`:'';
    const statements=[db.prepare("UPDATE ai_proposals SET status='archived',detail=COALESCE(detail,'') || ' • ' || ? WHERE id=? AND status=? AND title=? AND payload_json=? AND created_at=?"+snapshotSql).bind(detail,entry.id,entry.status,entry.title,entry.payload_json,entry.created_at,...(modern?[...decisionSnapshotArgs(entry),key,attempt]:[]))];
    if(key)statements.push(db.prepare("UPDATE ai_proposals SET status='archived',detail=COALESCE(detail,'') || ' • ' || ? WHERE changes()=1 AND id<>? AND status IN ('approved','awaiting_review') AND id IN (SELECT proposal_id FROM review_exact_index WHERE exact_key=?)").bind(detail,entry.id,key));
    const result=await db.batch(statements);
    done=Boolean(result[0].meta.changes);
    return done?json({ok:true,id:entry.id,status:'archived',detail}):json({error:'A proposta mudou durante a retirada.'},409);
  }catch{return json({error:'Não foi possível retirar a proposta.'},503);}
  finally{if(attempt)await releaseReview(db,key,attempt,done).catch(()=>{});}
 }
 if(body?.action==='archive_version'){
  if(!modern)return json({error:'Disponível apenas no Preview.'},404);
  if(typeof body.id!=='string'||body.id.length>128||!body.id)return json({error:'Proposta inválida.'},400);
  if(!validVersion(body.replacementFingerprint)||!validVersion(body.replacementDecisionVersion))return stale();
  try{
   await ensureTeam(env.TRAFFIC_DB);
   await ensurePublicationTimeline(env.TRAFFIC_DB);
   const original=await reviewRepresentative(env.TRAFFIC_DB,body.id);
   if(!original||original.id!==body.id||!['approved','awaiting_review'].includes(original.status))
    return json({error:'Não é possível arquivar esta ocorrência. Atualize e abra a versão principal pendente.'},409);
   if(original.reviewDecisionVersion!==body.reviewDecisionVersion)return stale();
   const {status,...result}=await archiveOlderReview(env.TRAFFIC_DB,body,{actor});
   return json(result,status);
  }catch{return json({error:'Não foi possível arquivar a versão.'},503);}
 }
 if (body?.action === 'record_reply_sent') {
  if (typeof body.id !== 'string' || !/^ig-reply-\d{1,30}$/.test(body.id)) return json({error:'Resposta inválida.'},400);
  try {
   const db=env.TRAFFIC_DB;
   let result;
   if(modern){
    await ensureTeam(db);
    await ensureReviewDedupe(db);
    const entry=await reviewDecisionSnapshot(db,body.id);
    const key=entry&&await confirmedKey(db,body.id,body.reviewFingerprint);
    if(!key||entry.kind!=='social_reply'||entry.status!=='reviewed'||await reviewDecisionVersion(entry)!==body.reviewDecisionVersion||!await hasHumanProposalReceipt(db,entry))return stale();
    const receipt=await humanReceiptGuard('proposal',entry);
    result=await db.prepare(`UPDATE ai_proposals SET status='sent',detail='Envio manual informado pela administração.'
     WHERE id=? AND kind='social_reply' AND status='reviewed' AND payload_json=? AND title=? AND created_at=? AND votes_json=?
     AND EXISTS(SELECT 1 FROM review_exact_index i WHERE i.proposal_id=ai_proposals.id AND i.exact_key=?)${decisionSnapshotWhere('ai_proposals')}${receipt.sql}`)
     .bind(body.id,entry.payload_json,entry.title,entry.created_at,entry.votes_json,key,...decisionSnapshotArgs(entry),...receipt.args).run();
   }else result = await db.prepare(`UPDATE ai_proposals SET status='sent',detail='Envio manual informado pela administração.'
    WHERE id=? AND kind='social_reply' AND status='reviewed'`).bind(body.id).run();
   if (!result.meta.changes) return json({error:'A resposta precisa estar aprovada e ainda sem registro de envio.'},409);
   return json({ok:true,status:'sent'});
  } catch { return json({error:'Não foi possível registrar o envio.'},503); }
 }
 if(typeof body?.id!=='string'||!body.id||body.id.length>128||typeof body.approve!=='boolean'||(body.revision!==undefined&&(!Number.isSafeInteger(body.revision)||body.revision<0)))
  return json({error:'Decisão inválida.'},400);
 const db=env.TRAFFIC_DB;
 if(body.approve && !data?.catalogGrant){
  const item=await db.prepare('SELECT kind FROM ai_proposals WHERE id=?').bind(body.id).first();
  if(catalogChangeKinds.includes(item?.kind))return json({error:'Entre no painel e confirme a revisão atual.'},403);
 }
 let attempt, key, done=false, expectedProposal;
 try{
  if(modern){
   await ensureTeam(db);
   if(body.approve)await ensureCampaignPace(db);
   await ensurePublicationTimeline(db);
   const entry=await reviewRepresentative(db,body.id);
   if(!entry || entry.id!==body.id)return json({error:'Esta ocorrência não pode ser revisada separadamente. Atualize e abra o cartão principal.'},409);
   if(entry.reviewFingerprint!==body.reviewFingerprint||entry.reviewDecisionVersion!==body.reviewDecisionVersion||!['awaiting_review','approved'].includes(entry.status))return stale();
   expectedProposal=entry;
   key=await confirmedKey(db,body.id,body.reviewFingerprint);
   if(!key || !(attempt=await claimReview(db,body.id,key)))
    return json({error:'Uma proposta idêntica já está sendo revisada ou já foi decidida. Atualize a fila.'},409);
  }
  const preview=new URL(request.url).origin===REVIEW_PREVIEW;
  done=await reviewAgentUpdate(preview?env:{...env,MELI_OAUTH_ORIGIN:PRODUCTION_ORIGIN},body.id,body.approve,{catalogGrant:data?.catalogGrant,expectedRevision:body.revision,expectedProposal,allowOrganic:preview,autoVitrine:false,feedback:body.mayaFeedback,siteRelease:preview?{data,request,key,attempt}:undefined});
  if(!done)return json({error:'Item já revisado ou indisponível.'},409);
  const item=await env.TRAFFIC_DB.prepare('SELECT status, detail FROM ai_proposals WHERE id=?').bind(body.id).first();
  return json({ok:true,status:item?.status,...(done?.id&&done?.fingerprint?{release:done}:{}),detail:item?.detail});
 }catch(error){
  const paced=paceError(error);if(paced)return json({error:paced},409);
  if(error?.message?.startsWith('A oferta mudou ou expirou.')||error?.message?.startsWith('A proposta ainda precisa')||error?.message?.startsWith('A vitrine mudou')||error?.message?.startsWith('A proposta contém'))return json({error:error.message},409);
  return json({error:'Não foi possível concluir a revisão.'},503);
 }finally{
  if(attempt)await releaseReview(db,key,attempt,done).catch(()=>{});
 }
}

export async function onRequestDelete({request,env,data}){
 if(request.headers.get('Origin')!==new URL(request.url).origin||request.headers.get('Content-Type')!=='application/json')
  return json({error:'Origem ou formato inválido.'},403);
 const modern=new URL(request.url).origin===REVIEW_PREVIEW;
 if(!modern&&humanPublicationRequired(env,request))return json({error:'Abra o ambiente canônico para registrar decisões.'},404);
 const actor=modern?humanDecisionActorFor(data,request,env.TRAFFIC_DB):null;
 if(modern&&!actor)return interactive();
 const body=await request.json().catch(()=>null);
 if(typeof body?.id!=='string'||!body.id||body.id.length>128)return json({error:'Proposta inválida.'},400);
 if(modern){
  // Retire ou arquive em vez de apagar: preserve propostas, votos, recibos e histórico.
  if(!validVersion(body.reviewFingerprint)||!validVersion(body.reviewDecisionVersion))return stale();
  return json({error:'A exclusão está bloqueada. Use Retirar ou Arquivar para preservar o histórico e os votos.'},409);
 }
 try{
  const db=env.TRAFFIC_DB;
  const result=await db.prepare('DELETE FROM ai_proposals WHERE id=?').bind(body.id).run();
  if(!result.meta?.changes)return json({error:'Proposta não encontrada.'},404);
  return json({ok:true,id:body.id});
 }catch{return json({error:'Não foi possível excluir a proposta.'},503);}
}
