import { isPilotKit } from '../../assets/maya-pilot-kit.js';
import { readSite } from '../../lib/site.js';
import { liveDestinations, readLiveReviewChecks, refreshSingleReview, reviewLiveEvidence, reviewTargets } from '../../lib/review-live-gate.js';
import { EDITORIAL_WAITING } from '../../lib/organic-editorial.js';
import { tickAutomaticVitrine } from '../../lib/automatic-publication.js';
import { ensureCampaignPace, paceError } from '../../lib/campaign-pace.js';
import { ensurePublicationTimeline } from '../../lib/publication-timeline.js';
﻿import { archiveOlderReview, reviewViews } from '../../lib/review-versions.js';
import { claimReview, ensureReviewDedupe, releaseReview, reviewHandle, REVIEW_PREVIEW } from '../../lib/review-dedupe.js';
import { reviewRepresentative } from '../../lib/review-preview.js';
import { catalogChangeKinds } from '../../assets/decision-model.js';
import { reviewAgentUpdate, teamStatus, ensureTeam } from '../../lib/ai-team.js';

const headers={'Cache-Control':'no-store'};
const json=(data,status=200)=>Response.json(data,{status,headers});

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
  return json(await teamStatus(db,'reviews',{selected:id&&id.length<=128?id:'',dedupe,reviewView:dedupe&&reviewViews.has(view)?view:'legacy',liveReview:dedupe}));
 }catch{return json({error:'Fila de revisão indisponível.'},503);}
}

export async function onRequestPost({request,env,data}){
 if(request.headers.get('Origin')!==new URL(request.url).origin||request.headers.get('Content-Type')!=='application/json')
  return json({error:'Origem ou formato inválido.'},403);
 const body=await request.json().catch(()=>null);
 if(body?.action==='withdraw'){
  if(typeof body.id!=='string'||!body.id||body.id.length>128||!['awaiting_review','approved'].includes(body.expectedStatus)||typeof body.expectedTitle!=='string'||!Number.isSafeInteger(body.createdAt))return json({error:'Proposta inválida. Atualize a fila.'},400);
  const db=env.TRAFFIC_DB,modern=new URL(request.url).origin===REVIEW_PREVIEW;
  let key,attempt,done=false;
  try{
    await ensureTeam(db);
    const entry=modern?await reviewRepresentative(db,body.id):await db.prepare('SELECT * FROM ai_proposals WHERE id=?').bind(body.id).first();
    if(!entry||entry.id!==body.id||entry.status!==body.expectedStatus||entry.title!==body.expectedTitle||Number(entry.created_at)!==body.createdAt)return json({error:'A proposta mudou ou saiu da fila. Atualize antes de retirar.'},409);
    if(modern&&entry.reviewFingerprint){
      if(entry.reviewFingerprint!==body.reviewFingerprint)return json({error:'A versão mudou. Atualize a fila.'},409);
      key=(await db.prepare('SELECT exact_key FROM review_exact_index WHERE proposal_id=?').bind(body.id).first())?.exact_key;
      if(!key||await reviewHandle(key)!==entry.reviewFingerprint||!(attempt=await claimReview(db,body.id,key)))return json({error:'Outra decisão está em andamento ou já foi registrada.'},409);
    }
    const detail='Retirada da fila pela administração. Sem aprovação, publicação ou exclusão de histórico.';
    const statements=[db.prepare("UPDATE ai_proposals SET status='archived',detail=COALESCE(detail,'') || ' • ' || ? WHERE id=? AND status=? AND title=? AND payload_json=? AND created_at=?").bind(detail,entry.id,entry.status,entry.title,entry.payload_json,entry.created_at)];
    if(key)statements.push(db.prepare("UPDATE ai_proposals SET status='archived',detail=COALESCE(detail,'') || ' • ' || ? WHERE changes()=1 AND id<>? AND status IN ('approved','awaiting_review') AND id IN (SELECT proposal_id FROM review_exact_index WHERE exact_key=?)").bind(detail,entry.id,key));
    const result=await db.batch(statements);
    done=Boolean(result[0].meta.changes);
    return done?json({ok:true,id:entry.id,status:'archived',detail}):json({error:'A proposta mudou durante a retirada.'},409);
  }catch{return json({error:'Não foi possível retirar a proposta.'},503);}
  finally{if(attempt)await releaseReview(db,key,attempt,done).catch(()=>{});}
 }
 if(body?.action==='archive_version'){
  if(new URL(request.url).origin!==REVIEW_PREVIEW)return json({error:'Disponível apenas no Preview.'},404);
  if(typeof body.id!=='string'||body.id.length>128||!body.id)return json({error:'Proposta inválida.'},400);
  try{
   await ensureTeam(env.TRAFFIC_DB);
   await ensurePublicationTimeline(env.TRAFFIC_DB);
   const original=await reviewRepresentative(env.TRAFFIC_DB,body.id);
   if(!original||original.id!==body.id||!['approved','awaiting_review'].includes(original.status))
    return json({error:'Não é possível arquivar esta ocorrência. Atualize e abra a versão principal pendente.'},409);
   const {status,...result}=await archiveOlderReview(env.TRAFFIC_DB,body);
   return json(result,status);
  }catch{return json({error:'Não foi possível arquivar a versão.'},503);}
 }
 if(body?.action==='verify_live'){
  if(new URL(request.url).origin!==REVIEW_PREVIEW)return json({error:'Disponível apenas no Preview.'},404);
  if(typeof body.id!=='string'||!body.id||body.id.length>128)return json({error:'Proposta inválida.'},400);
  try{
   const db=env.TRAFFIC_DB;
   await ensureTeam(db);
   const entry=await reviewRepresentative(db,body.id);
   if(!entry||entry.id!==body.id||!['approved','awaiting_review'].includes(entry.status))
    return json({error:'A proposta não está pendente.'},409);
   if(entry.reviewFingerprint&&entry.reviewFingerprint!==body.reviewFingerprint)
    return json({error:'A proposta mudou. Atualize antes de conferir.'},409);
   const evidence=await refreshSingleReview(env,{...entry,payload:JSON.parse(entry.payload_json)},await readSite(db));
   if(!evidence)return json({error:'Esta proposta não precisa de cotação.'},409);
   return json({ok:evidence.ready,evidence});
  }catch{return json({error:'Não foi possível conferir o anúncio agora.'},503);}
 }
 if (body?.action === 'record_reply_sent') {
  if (typeof body.id !== 'string' || !/^ig-reply-\d{1,30}$/.test(body.id)) return json({error:'Resposta inválida.'},400);
  try {
   const result = await env.TRAFFIC_DB.prepare(`UPDATE ai_proposals SET status='sent',detail='Envio manual informado pela administração.'
    WHERE id=? AND kind='social_reply' AND status='reviewed'`).bind(body.id).run();
   if (!result.meta.changes) return json({error:'A resposta precisa estar aprovada e ainda sem registro de envio.'},409);
   return json({ok:true,status:'sent'});
  } catch { return json({error:'Não foi possível registrar o envio.'},503); }
 }
 if(typeof body?.id!=='string'||body.id.length>128||typeof body.approve!=='boolean'||(body.revision!==undefined&&(!Number.isSafeInteger(body.revision)||body.revision<0)))
  return json({error:'Decisão inválida.'},400);
 const db=env.TRAFFIC_DB;
 let attempt, key, done=false, expectedProposal,liveQuote;
 try{
  if(new URL(request.url).origin===REVIEW_PREVIEW){
   await ensureTeam(db);
   if(body.approve)await ensureCampaignPace(db);
   await ensurePublicationTimeline(db);
   const entry=await reviewRepresentative(db,body.id);
   if(!entry || entry.id!==body.id)return json({error:'Esta ocorrência não pode ser revisada separadamente. Atualize e abra o cartão principal.'},409);
   if(entry.reviewFingerprint && entry.reviewFingerprint!==body.reviewFingerprint)
    return json({error:'A proposta mudou ou o cartão ficou desatualizado. Atualize antes de decidir.'},409);
   if(body.approve && catalogChangeKinds.includes(entry.kind) && !data?.catalogGrant)
    return json({error:'Para aplicar ao catálogo, entre no painel e confirme a revisão atual.'},403);
   expectedProposal=entry;
   if(entry.reviewFingerprint){
    key=(await db.prepare('SELECT exact_key FROM review_exact_index WHERE proposal_id=?').bind(body.id).first())?.exact_key;
    if(!key || await reviewHandle(key)!==entry.reviewFingerprint || !(attempt=await claimReview(db,body.id,key)))
     return json({error:'Uma proposta idêntica já está sendo revisada ou já foi decidida. Atualize a fila.'},409);
   }
   if(body.approve){
    const item={...entry,payload:JSON.parse(entry.payload_json)};
    const site=await readSite(db);
    const targets=reviewTargets(item,site);
    if(targets!==null){
     if(body.revision!==site.revision)return json({error:'A vitrine mudou. Atualize a proposta antes de aprovar.'},409);
     const [checks,destination]=await Promise.all([readLiveReviewChecks(db,targets),liveDestinations(db,[item])]);
     const shown=reviewLiveEvidence(item,site,checks,Date.now(),destination);
     if(!shown.ready||!body.liveEvidenceHandle||shown.handle!==body.liveEvidenceHandle)
      return json({error:shown.reason||'A conferência mudou. Atualize a proposta antes de aprovar.'},409);
     const live=await refreshSingleReview(env,item,site);
     if(!live?.ready||live.handle!==shown.handle)return json({error:live?.reason||
      'O anúncio ou o valor mudou na nova consulta. Confira os dados antes de aprovar.'},409);
     if((await readSite(db)).revision!==site.revision)
      return json({error:'A vitrine mudou durante a consulta. Atualize e confira novamente.'},409);
     liveQuote=live.checks[0];
    }
   }

  }
  const preview=new URL(request.url).origin===REVIEW_PREVIEW;
  const publishedPayload=expectedProposal?JSON.parse(expectedProposal.payload_json):null;
  const autoVitrine=!isPilotKit(publishedPayload?.productId,publishedPayload?.maya?.kit)&&preview&&body.approve&&body.autoVitrine===true&&['organic_editorial','campaign_draft'].includes(expectedProposal?.kind);
  done=await reviewAgentUpdate(env,body.id,body.approve,{catalogGrant:data?.catalogGrant,expectedRevision:body.revision,expectedProposal,allowOrganic:preview,autoVitrine,feedback:body.mayaFeedback,liveQuote});
  if(!done)return json({error:'Item já revisado ou indisponível.'},409);
  const item=await env.TRAFFIC_DB.prepare('SELECT status, detail FROM ai_proposals WHERE id=?').bind(body.id).first();
  const waiting=item?.detail===EDITORIAL_WAITING;
  const published=autoVitrine&&!waiting&&await tickAutomaticVitrine(db,{id:body.id}).catch(()=>0);
  return json({ok:true,status:item?.status,detail:autoVitrine&&!waiting?
   published?'Publicada na vitrine Preview. Nada saiu no Instagram.':'Aprovada. A publicação na vitrine Preview aguarda as conferências e o limite de campanhas; veja a Sala.'
   :item?.detail});
 }catch(error){
  const paced=paceError(error);if(paced)return json({error:paced},409);
  if(error?.message?.startsWith('A oferta mudou ou expirou.')||error?.message?.startsWith('A proposta ainda precisa')||error?.message?.startsWith('A vitrine mudou')||error?.message?.startsWith('A proposta contém'))return json({error:error.message},409);
  return json({error:'Não foi possível concluir a revisão.'},503);
 }finally{
  if(attempt)await releaseReview(db,key,attempt,done).catch(()=>{});
 }
}

export async function onRequestDelete({request,env}){
 if(request.headers.get('Origin')!==new URL(request.url).origin||request.headers.get('Content-Type')!=='application/json')
  return json({error:'Origem ou formato inválido.'},403);
 const body=await request.json().catch(()=>null);
 if(typeof body?.id!=='string'||!body.id||body.id.length>128)return json({error:'Proposta inválida.'},400);
 try{
  const db=env.TRAFFIC_DB;
  if(new URL(request.url).origin===REVIEW_PREVIEW){
   await ensureTeam(db);
   await ensureReviewDedupe(db);
   const kept=await db.prepare(`DELETE FROM ai_proposals WHERE id=? AND NOT EXISTS (
     SELECT 1 FROM review_exact_index a JOIN review_exact_index b ON a.exact_key=b.exact_key
      AND a.proposal_id<>b.proposal_id WHERE a.proposal_id=ai_proposals.id)`).bind(body.id).run();
   if(kept.meta?.changes)return json({ok:true,id:body.id});
   if(await db.prepare('SELECT 1 AS found FROM ai_proposals WHERE id=?').bind(body.id).first())
    return json({error:'O grupo de ocorrências não pode ser excluído. Os votos e o histórico permanecem.'},409);
   return json({error:'Proposta não encontrada.'},404);
  }
  const result=await db.prepare('DELETE FROM ai_proposals WHERE id=?').bind(body.id).run();
  if(!result.meta?.changes)return json({error:'Proposta não encontrada.'},404);
  return json({ok:true,id:body.id});
 }catch{return json({error:'Não foi possível excluir a proposta.'},503);}
}
