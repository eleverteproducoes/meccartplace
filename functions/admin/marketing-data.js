import { humanDecisionActorFor } from './_middleware.js';
import { ensureCampaignPace, paceError } from '../../lib/campaign-pace.js';
import { ensureBrandSelection, selectionKey } from '../../lib/brand-selection.js';
import { releaseFacts } from '../../lib/release-facts.js';
import { campaignReviewPermits } from '../../lib/review-publication-choice.js';
import { LINK_GUARD_PREVIEW, LINK_GATE_ERROR, releaseDestination, compatibleReleaseText } from '../../lib/affiliate-link-guard.js';
import { ensureMarketing,marketingData,saveCampaign,saveCampaignWithReceipt,finishCampaignDrafts } from '../../lib/marketing.js';
import { readSite, hydrateSite } from '../../lib/site.js';
import { campaignLink } from '../../assets/marketing-model.js';
import { exactPriceReceiptSql } from '../../lib/price-publication-receipts.js';
const fail=(error,status)=>Response.json({error},{status});
export async function onRequestGet({env,request}){
 const days=Number(new URL(request.url).searchParams.get('days')||30);
 if(![7,30,90].includes(days))return fail('Período inválido.',400);
 try{return Response.json(await marketingData(env.TRAFFIC_DB,days))}catch{return fail('Marketing indisponível.',503)}
}
export async function onRequestPost({env,request,data}){
 if(request.headers.get('Origin')!==new URL(request.url).origin||request.headers.get('Content-Type')!=='application/json')return fail('Origem inválida.',403);
 const size=Number(request.headers.get('Content-Length'));if(!size||size>10000)return fail('Solicitação inválida.',400);
 const body=await request.json().catch(()=>null);if(!body)return fail('Dados inválidos.',400);
 const preview=new URL(request.url).origin===LINK_GUARD_PREVIEW;
 const actor=preview?humanDecisionActorFor(data,request,env.TRAFFIC_DB):null;
 if(preview&&!actor)return fail('Entre no painel com sua sessão administrativa para registrar a decisão da campanha.',403);
 if(preview&&body.confirmed!==true)return fail('Confirme a alteração desta versão da campanha.',400);
 try{
  const db=env.TRAFFIC_DB;
  if(new URL(request.url).origin===LINK_GUARD_PREVIEW)await ensureCampaignPace(db);
  if(body.action==='finish_drafts'){
   if(new URL(request.url).origin!=='https://feature-control-theme.meccartplace.pages.dev')return fail('Disponível apenas no Preview.',404);
   await ensureMarketing(db);
   const finished=await finishCampaignDrafts(db,body.rows,{actor});
   if(finished===null)return fail('Selecione entre 1 e 30 rascunhos distintos.',400);
   if(!finished)return fail('A seleção mudou. Atualize a lista. Nenhuma campanha foi encerrada.',409);
   return onRequestGet({env,request});
  }
  await ensureMarketing(db);
  const c=body.campaign;
  let guard={sql:'',args:[]},evidence=null;
  if(preview&&c?.status==='active'){
   await ensureBrandSelection(db);
   const siteRow=await db.prepare('SELECT revision,content FROM site_versions ORDER BY revision DESC LIMIT 1').first();
   const site=siteRow?hydrateSite(siteRow.revision,JSON.parse(siteRow.content)):await readSite(db);
   if((siteRow?.revision??0)!==site.revision)return fail('A vitrine mudou. Atualize antes de confirmar.',409);
   guard={sql:" AND COALESCE((SELECT MAX(revision) FROM site_versions),0)=? AND (SELECT content FROM site_versions ORDER BY revision DESC LIMIT 1) IS ?",args:[site.revision,siteRow?.content??null]};
   const destination=c.target==='catalog'?{url:'',partner:'catalog',listing:''}:await releaseDestination(db,{productId:c.target,id:c.id,site,includeListing:true});
   if(!destination||!compatibleReleaseText(c.caption,destination))return fail(LINK_GATE_ERROR,409);
   if(destination.partner!=='catalog'){
    const scope=destination.partner==='shopee'?'shopee':'catalog',key=scope==='shopee'?c.id:c.target;
    const proof=await db.prepare('SELECT * FROM affiliate_release_links WHERE scope=? AND key=?').bind(scope,key).first();
    const product=site.products.find(p=>p.visible&&p.id===c.target);
    if(!product||!proof||proof.link!==destination.url||proof.listing!==destination.listing||proof.product_id!==c.target||proof.snapshot!==JSON.stringify([product.name,product.category,product.description,product.link])||proof.verified_at>Date.now()||proof.verified_at<=Date.now()-2592000000)return fail(LINK_GATE_ERROR,409);
    const fields=['scope','key','product_id','snapshot','link','listing','verified_at'];
    guard.sql+=' AND EXISTS(SELECT 1 FROM affiliate_release_links WHERE '+fields.map(k=>k+' IS ?').join(' AND ')+' AND verified_at>unixepoch()*1000-2592000000 AND verified_at<=unixepoch()*1000+999)';
    guard.args.push(...fields.map(k=>proof[k]));
    if(scope==='shopee'){
     const job=await db.prepare('SELECT * FROM shopee_link_jobs WHERE campaign_id=?').bind(c.id).first();
     if(!job||job.short_url!==proof.link||job.origin_url!==proof.listing||job.product_id!==c.target||!['manual','generated'].includes(job.state))return fail(LINK_GATE_ERROR,409);
     const jobFields=['campaign_id','product_id','origin_url','short_url','state','updated_at','created_at'];
     guard.sql+=' AND EXISTS(SELECT 1 FROM shopee_link_jobs WHERE '+jobFields.map(k=>k+' IS ?').join(' AND ')+')';
     guard.args.push(...jobFields.map(k=>job[k]));
    }else{guard.sql+=' AND NOT EXISTS(SELECT 1 FROM shopee_link_jobs WHERE campaign_id=?)';guard.args.push(c.id);}
    const selection=selectionKey(product);
    if(selection){
     guard.sql+=" AND EXISTS(SELECT 1 FROM catalog_product_selection p JOIN catalog_brand_selection b ON b.id=p.brand_id WHERE p.id=? AND p.status='approved' AND b.status='approved' AND p.brand_version=b.version)";
     guard.args.push(selection);
    }
    evidence={destination,proof};
   }
   const facts=await releaseFacts(db,{productId:c.target,destination:destination.url,segments:[c.name,c.caption]});
   if(!facts.ok)return fail(facts.error,409);
   if(facts.kind==='price'){
    guard.sql+=` AND EXISTS(SELECT 1 FROM offer_price_history h JOIN offer_price_sources s USING(observation_id)
     WHERE h.product_id=? AND h.affiliate_link=? AND h.amount=? AND h.checked_at=? AND s.source='official'
     AND h.checked_at>unixepoch()*1000-3600000 AND ${exactPriceReceiptSql}
     AND NOT EXISTS(SELECT 1 FROM offer_price_history newer JOIN offer_price_sources ns USING(observation_id)
      WHERE newer.product_id=h.product_id AND newer.affiliate_link=h.affiliate_link AND ns.source='official' AND newer.checked_at>h.checked_at AND newer.amount<>h.amount))`;
    guard.args.push(c.target,destination.url,facts.amount,facts.checkedAt);
   }
   // Snapshot the relevant proposal rows before the same exact-review policy.
   // A concurrent new version/rejection cannot be lost between check and CAS.
   const exists=await db.prepare("SELECT 1 AS present FROM sqlite_master WHERE type='table' AND name='ai_proposals'").first();
   if(exists){
    const where="kind IN ('organic_editorial','campaign_draft') AND json_extract(CASE WHEN json_valid(payload_json) THEN payload_json ELSE '{}' END,'$.productId')=?";
    const fields=['id','created_at','kind','title','payload_json','status','votes_json','author_id'];
    const rows=(await db.prepare('SELECT '+fields.join(',')+' FROM ai_proposals WHERE '+where+' LIMIT 501').bind(c.target).all()).results;
    if(rows.length>500)return fail('Fila de versões muito grande. Revise antes de ativar.',409);
    guard.sql+=' AND (SELECT count(*) FROM ai_proposals WHERE '+where+')=? AND NOT EXISTS(SELECT 1 FROM json_each(?) j WHERE NOT EXISTS(SELECT 1 FROM ai_proposals p WHERE '+fields.map(k=>"p."+k+" IS json_extract(j.value,'$."+k+"')").join(' AND ')+'))';
    guard.args.push(c.target,rows.length,JSON.stringify(rows));
   }
   if(!await campaignReviewPermits(db,c.id,c.target,c.caption,{requireHuman:true}))return fail('A versão mais recente precisa de aprovação humana registrada em Revisões.',409);
   evidence={...evidence,destination:destination.partner==='catalog'?{...destination,url:campaignLink(LINK_GUARD_PREVIEW,c)}:destination,siteRevision:site.revision,facts};
  }
  if(!(preview?await saveCampaignWithReceipt(db,c,body.version,{actor,evidence,guard}):await saveCampaign(db,c,body.version)))return fail('Confira os campos, o produto e a versão da campanha.',409);
  return onRequestGet({env,request});
 }catch(error){const blocked=paceError(error);return fail(blocked||'Não foi possível salvar.',blocked?409:503)}
}