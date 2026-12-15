import { productTitleKey } from './product-identity.js';
import { today } from '../assets/finance-model.js';
import { selectionHolds, SELECTION_REVIEW } from './brand-selection.js';
import { evaluateReleaseFacts, releaseClaims, verifiedReleaseOffers } from './release-facts.js';
import { choosePublicationRows, publicationLane, reviewCampaignId, reviewPayload, samePublicationReview } from './review-publication-choice.js';
import { campaignId } from '../assets/marketing-model.js';
import { compatibleReleaseText, ensureAffiliateReleaseLinks, releaseLinkDecision } from './affiliate-link-guard.js';
import { ensureMarketing } from './marketing.js';
import { readSite } from './site.js';

const allowedKinds=['organic_editorial','social_creative','campaign_draft'];
const stageKeys=['review','blocked','ready','active'];
const link=(c,hash,extra='')=>'/admin/marketing?campanha='+encodeURIComponent(c.id)+extra+'#'+hash;
const flowReasons={
 missing_product:['Produto indisponível','O produto foi ocultado ou removido. Confira o catálogo antes de divulgar.','Abrir catálogo'],
 changed_listing:['Produto e anúncio não coincidem','A oferta da Shopee está vinculada a outro produto. Confira os dados da campanha.','Conferir Shopee'],
 shopee_uncertain:['Geração não confirmada','Confira o link no portal da Shopee ou registre o link oficial que já foi gerado.','Conferir Shopee'],
 shopee_waiting:['Link Shopee ainda na fila','Se a API ainda não estiver liberada, registre o link oficial gerado pelo portal.','Abrir Links Shopee'],
 shopee_wrong_product:['Anúncio de outro produto','O link da Shopee está bloqueado porque o anúncio não corresponde ao produto da campanha.','Conferir vínculo'],
 shopee_unchecked:['Falta conferir o link Shopee','Abra o link e confirme que ele vai para o anúncio e a variante certos.','Conferir link'],
 catalog_unchecked:['Falta conferir o link de afiliado','Confirme o anúncio e a variante. Se o link mudou ou a conferência venceu, faça de novo.','Conferir link'],
 caption:['Legenda e destino precisam combinar','Retire um link ou referência a outra loja antes de liberar a divulgação.','Abrir campanha'],
};
const shopee=reason=>['shopee_waiting','shopee_uncertain','changed_listing'].includes(reason);
const reviewHref=id=>'/admin/revisoes?id='+encodeURIComponent(id)+'#propostas';

export function flowBoard({campaigns,proposals,products,jobs,proofs,sourceBlocks=new Map(),selectionBlocks=new Map(),quotes=[],now=Date.now(),focus='',groupRepeat=false}){
 const byProduct=new Map(products.map(p=>[p.id,p])),byJob=new Map(jobs.map(j=>[j.campaign_id,j]));
 const byProof=new Map(proofs.map(p=>[p.scope+'|'+p.key,p]));
 const byQuote=new Map(quotes.map(o=>[o.product.id,o]));
 const audit={checked:0,editorial:0,price:0,hold:0};
 const stages=Object.fromEntries(stageKeys.map(k=>[k,[]]));
 const currentCampaigns=new Set(campaigns.map(c=>c.id)), linkedReview=new Map(), reviewedMaterial=new Map();
 const key=id=>productTitleKey(byProduct.get(id)?.name)||id;
 const open=new Set(campaigns.filter(c=>c.channel==='instagram'&&(!c.medium||c.medium==='social')&&['planned','active','paused'].includes(c.status)).map(c=>key(c.target)));
 const seenDrafts=new Set();
 const day=today(new Date(now));
 for(const p of proposals){
  if(!allowedKinds.includes(p.kind))continue;
  if(p.status==='reviewed'&&p.kind==='social_creative'&&p.campaign&&!reviewedMaterial.has(p.campaign))reviewedMaterial.set(p.campaign,p);
  if(p.status!=='awaiting_review'&&p.status!=='approved')continue;
  if(p.kind==='social_creative'&&currentCampaigns.has(p.campaign)){
   if(!linkedReview.has(p.campaign))linkedReview.set(p.campaign,p);
   continue;
  }
  if(groupRepeat&&p.kind==='campaign_draft'&&p.id.startsWith('ig-draft-')){
   const packet=reviewPayload(p),identity=packet?.productId&&key(packet.productId);
   const reason=identity&&open.has(identity)?'Este produto já tem uma campanha ativa ou planejada no Instagram.':
     identity&&seenDrafts.has(identity)?'Já existe outra proposta de oferta atual para este produto.':
     packet?.day&&packet.day!==day?'A cotação é de outro dia. Esta proposta não deve voltar como novidade.':'';
   if(reason){
    stages.blocked.push({id:p.id,name:p.title,label:'Oferta repetida ou vencida',note:reason,action:'Ver proposta',href:reviewHref(p.id)});
    continue;
   }
   if(identity)seenDrafts.add(identity);
  }
  const note=p.kind==='organic_editorial'?'Aprovar cria um rascunho de campanha. Nada vai ao ar.':
   p.kind==='social_creative'?'Revise a legenda e a peça. A publicação continua manual.':'Aprove a ideia antes de criar o rascunho.';
  stages.review.push({id:p.id,note,name:p.title,label:'Aguardando revisão',action:'Abrir revisão',href:reviewHref(p.id)});
 }
 for(const c of campaigns){
  if(!['planned','active'].includes(c.status))continue;
  const product=byProduct.get(c.target),job=byJob.get(c.id);
  const proof=byProof.get(job?'shopee|'+c.id:'catalog|'+c.target);
  const d=c.target==='catalog'?{url:'',partner:'catalog'}:releaseLinkDecision(product,job,proof,now);
  const reason=d.reason||(!compatibleReleaseText(c.caption,d)?'caption':'');
  const fact=evaluateReleaseFacts(releaseClaims(c.name,c.caption),byQuote.get(c.target),d.url,now);
  audit.checked++;audit[fact.ok?fact.kind:'hold']++;
  const review=linkedReview.get(c.id);
  const material=reviewedMaterial.get(c.id);
  const base={id:c.id,name:c.name,channel:c.channel};
  const source=sourceBlocks.get(c.id);
  if(selectionBlocks.has(c.target)){
   stages.blocked.push({...base,label:'Seleção pendente',note:SELECTION_REVIEW,action:'Revisar seleção',href:'/admin/parceiros#selecao'});
  }else if(source){
   stages.blocked.push({...base,label:'A decisão mudou',note:'A divulgação aguarda a aprovação da versão atual da campanha.',
    action:'Ver decisão atual',href:reviewHref(source)});
  }else if(review){
   stages.review.push({...base,label:'Criativo aguardando revisão',note:'Confira a peça e a legenda. Isso não publica nas redes.',
    action:'Revisar criativo',href:reviewHref(review.id)});
  }else if(!fact.ok){
   stages.blocked.push({...base,label:'Informações para reconferir',note:fact.error,
    action:'Revisar campanha',href:link(c,'campanhas')});
  }else if(reason){
   const [label,note,action]=flowReasons[reason];
   const href=reason==='missing_product'?'/admin/editor#catalogo':link(c,shopee(reason)?'links-shopee':reason==='caption'?'campanhas':'links-afiliado',
    ['shopee_unchecked','catalog_unchecked'].includes(reason)?'&produto='+encodeURIComponent(c.target):'');
   stages.blocked.push({...base,label,note,action,href});
  }else if(c.status==='active'){
   stages.active.push({...base,label:'Campanha ativa',note:'Ativa no painel para acompanhamento. Isso não confirma postagem nas redes.',action:'Ver campanha',href:link(c,'campanhas')});
  }else{
   stages.ready.push({...base,label:'Link conferido',note:material?'Já existe material revisado. Confira a versão antes do envio manual.':
    'O destino está pronto. Abra a campanha para preparar a peça ou ativar o acompanhamento, sem postar.',action:material?'Ver material revisado':'Abrir campanha',
    href:material?'/admin/publicacao?revisao='+encodeURIComponent(material.id)+'#decisoes-publicacao':link(c,'campanhas')});
  }
 }
 return {...Object.fromEntries(stageKeys.map(k=>{
  const full=stages[k], pinned=full.find(r=>r.id===focus);
  return [k,{count:full.length,items:(pinned?[pinned,...full.filter(x=>x!==pinned)]:full).slice(0,10)}];
 })),audit};
}

export async function readMarketingFlow(db,focus=''){
 await ensureMarketing(db);
 await ensureAffiliateReleaseLinks(db);
 const [site,data]=await Promise.all([readSite(db),db.batch([
  db.prepare("SELECT id,name,target,caption,channel,status FROM marketing_campaigns WHERE status IN ('planned','active') ORDER BY updated DESC,id LIMIT 200"),
  db.prepare(`SELECT id,title,kind,status,created_at,payload_json,CASE WHEN json_valid(payload_json) THEN json_extract(payload_json,'$.campaignId') END AS campaign
   FROM ai_proposals WHERE kind IN ('organic_editorial','social_creative','campaign_draft')
   ORDER BY created_at DESC,id LIMIT 250`),
  db.prepare('SELECT campaign_id,product_id,origin_url,short_url,state FROM shopee_link_jobs'),
  db.prepare('SELECT * FROM affiliate_release_links'),
 ])]);
 const [campaigns,proposals,jobs,proofs]=data.map(result=>result.results||[]);
 const now=Date.now();
 const selectionBlocks=await selectionHolds(db,site.products);
 const quotes=campaigns.some(c=>releaseClaims(c.name,c.caption).amounts.length)?
  await verifiedReleaseOffers(db,site,now).catch(()=>[]):[];
 const latest=choosePublicationRows(proposals);
 const byLane=new Map(latest.map(p=>[publicationLane(p),p]));
 const campaignsById=new Map(campaigns.map(c=>[c.id,c]));
 const checks=await Promise.all(proposals.filter(r=>r.kind!=='social_creative').map(async r=>{
  const id=await reviewCampaignId(r),c=campaignsById.get(id),current=byLane.get(publicationLane(r));
  return c&&current&&(!samePublicationReview(r,current)||r.status!=='applied'||reviewPayload(r)?.caption!==c.caption)?[id,current.id]:null;
 }));
 return flowBoard({campaigns,proposals:latest,products:site.products,jobs,proofs,quotes,now,selectionBlocks,sourceBlocks:new Map(checks.filter(Boolean)),groupRepeat:true,focus:campaignId(focus)?focus:''});
}
