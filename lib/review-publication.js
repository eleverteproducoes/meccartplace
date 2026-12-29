import {captureMutationCount,changedCountSQL,clearMutationCount} from './transaction-invariants.js';
import {publicationActionStatement,exactPublicationAction,requirePublicationActionSchema,publicationActionInvariant} from './publication-action-receipts.js';
import { humanDecisionActorFor } from '../functions/admin/_middleware.js';
import { hasHumanProposalReceipt,humanReceiptGuard } from './publication-human.js';
import { ensureSocialSendLock,MANUAL_CHANNELS } from './social-send-lock.js';
import { reviewHref,linkHref } from '../assets/editorial-paths.js';
import { EDITORIAL_WAITING } from './organic-editorial.js';
import { mayaArtStillValid } from './maya-learning.js';
import { selectionHolds, SELECTION_REVIEW } from './brand-selection.js';
import { ensurePublicationTimeline } from './publication-timeline.js';
import { creativeFactSegments, evaluateReleaseFacts, releaseClaims, verifiedReleaseOffers } from './release-facts.js';
import { choosePublicationRows, publicationLane, latestPublicationReview, reviewCampaignId, reviewPayload, samePublicationReview } from './review-publication-choice.js';
import { approvedCreative } from './social-creative.js';
import { compatibleReleaseText, ensureAffiliateReleaseLinks, guardedCampaign, LINK_GUARD_PREVIEW, releaseDestination, releaseLinkDecision } from './affiliate-link-guard.js';
import { ensureMarketing } from './marketing.js';
import { readSite,hydrateSite } from './site.js';
import {initialSite} from './defaults.js';
import { today } from '../assets/finance-model.js';
import { reviewHandle } from './review-dedupe.js';

const supported="('organic_editorial','campaign_draft','social_creative')";
const isApproved=row=>row.status===(row.kind==='social_creative'?'reviewed':'applied');
const isRefused=row=>['rejected','archived','vetoed'].includes(row.status);
export const publicationFingerprint=row=>reviewHandle(JSON.stringify([row.id,row.kind,row.created_at,row.status,row.title,row.payload_json]));
const claimsOf=(row,p)=>releaseClaims(row.title,row.kind==='social_creative'?creativeFactSegments(p):p.caption);
const pendingState={state:'review',reason:'A decisão ainda está pendente em Revisões.'};
async function ensure(db){
 await db.prepare(`CREATE TABLE IF NOT EXISTS publication_review_receipts (
  proposal_id TEXT NOT NULL,fingerprint TEXT NOT NULL,campaign_id TEXT NOT NULL,recorded_at INTEGER NOT NULL,
  PRIMARY KEY(proposal_id,fingerprint))`).run();
}
function placement(row,p,c,d,offer,siteProduct,now){
 if(isRefused(row))return {state:'closed',reason:row.status==='archived'?'Versão arquivada. Não pode ser divulgada.':'Proposta rejeitada ou vetada. Não pode ser divulgada.'};
 if(!isApproved(row))return pendingState;
 if(!c&&row.detail===EDITORIAL_WAITING)return {state:'hold',reason:EDITORIAL_WAITING,waiting:true};
 if(!c)return {state:'hold',reason:'O vínculo com a campanha não foi confirmado. Não é seguro liberar este material.'};
 if(!['planned','active'].includes(c.status)||c.target!==p.productId)return {state:'hold',reason:'Campanha indisponível ou com destino diferente.'};
 if(row.kind!=='social_creative'&&c.caption!==p.caption)return {state:'hold',reason:'A legenda da campanha mudou depois da aprovação. Use uma nova versão revisada.'};
 if(row.kind==='social_creative'&&(!siteProduct?.visible||siteProduct.link!==p.link||
  siteProduct.name!==p.name||(p.imagePath&&![siteProduct.image,...(siteProduct.images||[])].includes(p.imagePath))))
  return {state:'hold',reason:'Os dados ou a foto do produto mudaram. Revise uma nova peça.'};
 if(row.kind==='campaign_draft'&&(!offer||offer.amount!==p.amount||offer.product.link!==p.link||p.day!==today(new Date(now))))
  return {state:'hold',reason:'A cotação da versão revisada expirou ou mudou. Confira a oferta antes de refazer o material.'};
 if(d.reason==='shopee_wrong_product')return {state:'hold',reason:'O anúncio da Shopee pertence a outro produto. A divulgação está bloqueada.',linkAction:'links-afiliado'};
 if(!d.url)return {state:'hold',reason:d.reason?.startsWith('shopee')?'O link da Shopee ainda não está confirmado para esta campanha.':'Falta confirmar o link de afiliado do produto.',
  linkAction:d.reason==='shopee_waiting'||d.reason==='shopee_uncertain'?'links-shopee':'links-afiliado'};
 if(!compatibleReleaseText(p.caption,d)||(row.kind!=='organic_editorial'&&p.link!==d.url))
  return {state:'hold',reason:'A peça revisada fala de outro destino. Não troque o link nem a loja sem nova revisão.'};
 const facts=evaluateReleaseFacts(claimsOf(row,p),offer,d.url,now);
 if(!facts.ok)return {state:'hold',reason:facts.error,facts:true};
 return {state:'ready',reason:facts.kind==='price'?'Preço coincide com a cotação oficial atual. O envio é manual.':'Versão revisada e link conferido. O envio é manual.'};
}
export async function readReviewPublications(db,now=Date.now()){
 await Promise.all([ensure(db),ensureMarketing(db),ensureAffiliateReleaseLinks(db)]);
 const indexed=await db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='review_exact_index'").first();
 const [site,data]=await Promise.all([readSite(db),db.batch([
  db.prepare(`SELECT p.*${indexed?',i.exact_key':''} FROM ai_proposals p
   ${indexed?'LEFT JOIN review_exact_index i ON i.proposal_id=p.id':''} WHERE p.kind IN ${supported} ORDER BY p.created_at DESC,p.id DESC LIMIT 250`),
  db.prepare('SELECT id,caption,target,status,channel FROM marketing_campaigns LIMIT 200'),
  db.prepare('SELECT * FROM shopee_link_jobs'),db.prepare('SELECT * FROM affiliate_release_links'),
  db.prepare(`SELECT r.*,p.title,p.kind FROM publication_review_receipts r
   LEFT JOIN ai_proposals p ON p.id=r.proposal_id ORDER BY recorded_at DESC LIMIT 250`),
 ])]);
 const [proposals,campaigns,jobs,proofs,records]=data.map(r=>r.results||[]);
 const own=choosePublicationRows(proposals);
 const selection=await selectionHolds(db,site.products);
 const offers=own.some(r=>isApproved(r)&&(r.kind==='campaign_draft'||claimsOf(r,reviewPayload(r)).amounts.length))?await verifiedReleaseOffers(db,site,now).catch(()=>[]):[];
 const byCampaign=new Map(campaigns.map(c=>[c.id,c])), byJob=new Map(jobs.map(j=>[j.campaign_id,j])),
  byProof=new Map(proofs.map(p=>[p.scope+'|'+p.key,p])), byProduct=new Map(site.products.map(p=>[p.id,p])),
  byOffer=new Map(offers.map(o=>[o.product.id,o])), byRecord=new Map(records.map(r=>[r.proposal_id+'|'+r.fingerprint,r.recorded_at]));
 const currentByLane=new Map(own.map(r=>[publicationLane(r),r]));
 const sourceRows=await Promise.all(proposals.filter(r=>r.kind!=='social_creative').map(async r=>[await reviewCampaignId(r),r]));
 const campaignSource=new Map(sourceRows.filter(([id])=>id));
 const items=await Promise.all(own.map(async row=>{
  const p=reviewPayload(row),id=await reviewCampaignId(row),c=byCampaign.get(id),job=byJob.get(id),product=byProduct.get(p.productId);
  const d=releaseLinkDecision(product,job,byProof.get(job?'shopee|'+id:'catalog|'+p.productId),now);
  const v=await publicationFingerprint(row), recordedAt=byRecord.get(row.id+'|'+v);
  const source=campaignSource.get(id);
  const release=isApproved(row)&&!await hasHumanProposalReceipt(db,row)?{state:'hold',reauthorize:true,reason:'A aprovação antiga não tem recibo humano desta versão. Reconfirme em Revisões.'}:placement(row,p,c,d,byOffer.get(p.productId),product,now);
  const photoReady=p.maya?.art?.kind!=='photo'||(d.url&&await mayaArtStillValid(db,product,p.maya.art,{
   listing:byProof.get(job?'shopee|'+id:'catalog|'+p.productId)?.listing||''}));
  const placementRow=isApproved(row)&&!photoReady?{state:'hold',reason:'A foto precisa continuar autorizada para este anúncio. Revise a referência ou use uma arte sem foto.'}:
   isApproved(row)&&selection.has(p.productId)?{state:'hold',reason:SELECTION_REVIEW,selection:true}:release.state==='ready'&&source&&(!samePublicationReview(source,currentByLane.get(publicationLane(source)))||
    source.status!=='applied'||reviewPayload(source)?.caption!==c.caption)?
   {state:'hold',reason:'Uma nova decisão ou edição da campanha exige revisão antes de divulgar.'}:release;
  return {id:row.id,title:row.title,kind:row.kind,createdAt:row.created_at,campaignId:c?.id||'',version:v,review:reviewHref(row.id),reviewFingerprint:row.exact_key?await reviewHandle(row.exact_key):null,
   ...placementRow,...(placementRow.linkAction&&c?{fix:linkHref({campaign:c.id,product:p.productId,review:row.id,partner:job?'shopee':'mercadolivre',register:placementRow.linkAction==='links-shopee'})}:placementRow.waiting?{fix:'/admin/marketing#fluxo'}:placementRow.facts?{fix:'/admin/ofertas'}:placementRow.selection?{fix:'/admin/parceiros#selecao'}:{}),
   ...(recordedAt?{state:'recorded',reason:placementRow.state==='hold'?'Envio registrado. Confira no canal: '+placementRow.reason:'Envio manual registrado.',recordedAt}:{})};
 }));
 const visibleRecords=new Set(items.filter(x=>x.recordedAt).map(x=>x.id+'|'+x.version));
 for(const r of records)if(!visibleRecords.has(r.proposal_id+'|'+r.fingerprint))items.push({
  id:r.proposal_id,title:(r.title||'Material de campanha')+' · versão anterior',kind:r.kind||'campaign_draft',version:r.fingerprint,
  state:'recorded',reason:'Envio manual registrado. Este comprovante não libera a versão anterior.',recordedAt:r.recorded_at,
 });
 return {items};
}

export async function prepareReviewPublication(db,id,version,{now=Date.now(),record=false,channel,requireHuman=true,data,request}={}){
 if(record&&(!humanDecisionActorFor(data,request,db)||request.method!=='POST'||new URL(request.url).pathname!=='/admin/review-publication'))return null;
 const row=await db.prepare(`SELECT * FROM ai_proposals WHERE id=? AND kind IN ${supported}`).bind(id).first();
 if(!row||!isApproved(row)||requireHuman&&!await hasHumanProposalReceipt(db,row)||await publicationFingerprint(row)!==version||
  !samePublicationReview(row,await latestPublicationReview(db,row)))return null;
 const p=reviewPayload(row), campaign=await reviewCampaignId(row);
 const current=await guardedCampaign(db,LINK_GUARD_PREVIEW,campaign,{requireHuman});
 if(!current||current.target!==p.productId)return null;
 if(p.maya?.art?.kind==='photo'){
  const site=await readSite(db),product=site.products.find(x=>x.visible&&x.id===p.productId);
  const dest=await releaseDestination(db,{productId:p.productId,id:campaign,site,now,includeListing:true});
  if(!dest||dest.url!==current.url||!await mayaArtStillValid(db,product,p.maya.art,{listing:dest.listing}))return null;
 }

 let caption=current.caption, url=current.url;
 if(row.kind==='social_creative'){
  const social=await approvedCreative(db,id,LINK_GUARD_PREVIEW);
  if(!social||social.shareUrl!==url)return null;
  caption=social.caption;
 }else if(current.caption!==p.caption)return null;
 if(row.kind==='campaign_draft'){
  const site=await readSite(db),offer=(await verifiedReleaseOffers(db,site,now)).find(o=>o.product.id===p.productId);
  if(!offer||offer.amount!==p.amount||offer.product.link!==p.link||p.day!==today(new Date(now))||url!==p.link)return null;
 }
 if(channel&&channel!==current.channel&&(/\b(?:bio|stories?|reels?|instagram|facebook|whatsapp|tiktok|youtube)\b/iu.test(caption)||row.kind==='social_creative'))return null;
 if(!samePublicationReview(row,await latestPublicationReview(db,row)))return null;
 await ensure(db);
 if(record){
  await Promise.all([ensurePublicationTimeline(db),ensureSocialSendLock(db)]);
  const destination=MANUAL_CHANNELS.has(channel)?channel:current.channel;
  const receipt=requireHuman?await humanReceiptGuard('proposal',row):{sql:'',args:[]};
  await requirePublicationActionSchema(db);
  const dest=await releaseDestination(db,{productId:p.productId,id:campaign,now,includeListing:true});
  if(!dest||dest.url!==url)return null;
  const actionPacket={id,version,campaign,channel:destination,caption,url,listing:dest.listing||''};
  // An exact historical receipt is an idempotent read, not a new decision;
  // a different session or the same millisecond must not overwrite its actor.
  const exactExisting=async()=>{
   const existing=await db.prepare(`SELECT r.recorded_at FROM publication_review_receipts r
    JOIN publication_timeline_sent s ON s.proposal_id=r.proposal_id AND s.seat=r.fingerprint AND s.recorded_at=r.recorded_at
    WHERE r.proposal_id=? AND r.fingerprint=? AND r.campaign_id=? AND s.caption=? AND s.affiliate_url=? AND s.channel=?`)
    .bind(id,version,campaign,caption,url,destination).first();
   const audit=existing&&await exactPublicationAction(db,'manual_review',actionPacket);
   return Boolean(audit&&audit.recorded_at===existing.recorded_at);
  };
  if(await db.prepare('SELECT 1 FROM publication_review_receipts WHERE proposal_id=? AND fingerprint=?').bind(id,version).first())return await exactExisting()?{ok:true}:null;
  const auth={data,request,now};
  const operation=crypto.randomUUID(),changed=changedCountSQL(operation),materialized={sql:changed.sql+'=1',args:changed.args};
  const sentAudit=await publicationActionStatement(db,'manual_review',actionPacket,auth);
  const invariant=await publicationActionInvariant(db,'manual_review',actionPacket,auth,operation,
   materialized,
   {sql:'EXISTS(SELECT 1 FROM publication_review_receipts WHERE proposal_id=? AND fingerprint=? AND campaign_id=? AND recorded_at=?) AND EXISTS(SELECT 1 FROM publication_timeline_sent WHERE proposal_id=? AND seat=? AND recorded_at=? AND caption=? AND affiliate_url=? AND channel=?)',args:[id,version,campaign,now,id,version,now,caption,url,destination]});
  const proof=await db.prepare('SELECT * FROM affiliate_release_links WHERE scope=? AND key=?').bind(dest.partner==='shopee'?'shopee':'catalog',dest.partner==='shopee'?campaign:p.productId).first();
  const base=await db.prepare('SELECT revision,content FROM site_versions ORDER BY revision DESC LIMIT 1').first();
  if(!proof||proof.link!==url||proof.listing!==dest.listing)return null;
  const exactSite=base?hydrateSite(base.revision,JSON.parse(base.content)):initialSite;
  if(!exactSite.products.some(p0=>p0.visible&&p0.id===p.productId&&JSON.stringify([p0.name,p0.category,p0.description,p0.link])===proof.snapshot))return null;
  try{await db.batch([
   db.prepare(`INSERT OR IGNORE INTO publication_review_receipts(proposal_id,fingerprint,campaign_id,recorded_at)
    SELECT ?,?,?,? WHERE EXISTS(SELECT 1 FROM ai_proposals WHERE id=? AND status=? AND created_at=? AND payload_json=? AND title=?)
    AND NOT EXISTS(SELECT 1 FROM instagram_feed_attempts WHERE campaign_id=? AND state!='not-sent')
    AND NOT EXISTS(SELECT 1 FROM publication_timeline_sent WHERE proposal_id=? AND seat=?)
    AND EXISTS(SELECT 1 FROM marketing_campaigns WHERE id=? AND version=? AND status=? AND target=? AND channel=? AND caption=?)
    AND COALESCE((SELECT MAX(revision) FROM site_versions),0)=? AND (SELECT content FROM site_versions ORDER BY revision DESC LIMIT 1) IS ?
    AND EXISTS(SELECT 1 FROM affiliate_release_links WHERE scope=? AND key=? AND snapshot=? AND link=? AND listing=? AND verified_at=?)${receipt.sql}`)
    .bind(id,version,campaign,now,id,row.status,row.created_at,row.payload_json,row.title,campaign,id,version,campaign,current.version,current.status,current.target,current.channel,current.caption,base?.revision??0,base?.content??null,proof.scope,proof.key,proof.snapshot,proof.link,proof.listing,proof.verified_at,...receipt.args),
   captureMutationCount(db,operation),
   db.prepare(`INSERT INTO publication_timeline_sent(proposal_id,seat,recorded_at,caption,affiliate_url,channel)
    SELECT ?,?,?,?,?,? WHERE ${materialized.sql}`).bind(id,version,now,caption,url,destination,...materialized.args),sentAudit,invariant,clearMutationCount(db,operation),
  ]);}catch(error){if(await exactExisting())return {ok:true};throw error;}
  return await exactExisting()?{ok:true}:null;
 }
 return {caption,url,channel:current.channel};
}
