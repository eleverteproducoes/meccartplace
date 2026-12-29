import { hasHumanProposalReceipt } from './publication-human.js';
import { humanPublicationRequired } from './human-publication-policy.js';
import { creativeFactSegments, releaseFacts } from './release-facts.js';
import { campaignReviewPermits, latestPublicationReview, samePublicationReview } from './review-publication-choice.js';
import { releaseDestination, compatibleReleaseText, LINK_GUARD_PREVIEW } from './affiliate-link-guard.js';
import { campaignId, campaignLink } from '../assets/marketing-model.js';
import { MEDIA_PATH } from './media.js';
import { readSite } from './site.js';
import { ensureMarketing } from './marketing.js';

const sources={
 admin:'Pedido da administração',
 researcher:'Lívia · interesse observado na vitrine',
 priceintel:'Lucas · oferta conferida',
 campaign:'Campanha da Maya aprovada com preço conferido',
 producthunter:'Caio · foto aprovada para a vitrine',
 experiment:'Caderno · experimento recomendado para repetir ou ajustar',
};
const disclosure='Publicidade · link de afiliado. Podemos receber comissão.';

async function readCreativeContext(db,id,site) {
 if(!campaignId(id))return null;
 await ensureMarketing(db);
 const campaign=await db.prepare(`SELECT * FROM marketing_campaigns WHERE id=? AND channel='instagram'
  AND status IN ('planned','active')`).bind(id).first();
 if(!campaign)return null;
 site ??= await readSite(db);
 const product=site.products.find(item=>item.id===campaign.target&&item.visible);
 if(!product)return null;
 return {campaign,product};
}

async function approvedPhoto(db,product) {
 const localImages=[product.image,...(product.images||[])].filter(path=>MEDIA_PATH.test(path));
 if(!localImages.length)return '';
 const {results}=await db.prepare(`SELECT json_extract(p.payload_json,'$.imageUrl') AS main,
   json_extract(p.payload_json,'$.imageUrls') AS gallery
  FROM ai_proposals p WHERE p.author_id='producthunter' AND p.status='applied'
   AND p.kind IN ('update_image','add_gallery_images') AND json_valid(p.payload_json)
   AND json_extract(p.payload_json,'$.productId')=? AND json_extract(p.payload_json,'$.sourceLink')=?
  ORDER BY p.created_at DESC LIMIT 20`).bind(product.id,product.link).all();
 const reviewed=new Set();
 for(const row of results){
  if(row.main)reviewed.add(row.main);
  const gallery=JSON.parse(row.gallery||'[]');
  if(Array.isArray(gallery))for(const path of gallery)reviewed.add(path);
 }
 return localImages.find(path=>reviewed.has(path))||'';
}

function buildCreative(product,requester,reference,campaign,imagePath) {
 return {
  campaignId:campaign.id,productId:product.id,name:product.name,link:product.link,
  source:sources[requester],reference,disclosure,imagePath,
  caption:`${disclosure}\n\nConheça ${product.name} na seleção da MECCARTPLACE.\n\nToque no link do Story para abrir a vitrine e confira preço, frete e disponibilidade no Mercado Livre.`,
  scenes:[
   {time:'0 a 3 s',visual:'Abra com o nome do produto em tela. Use uma foto do mesmo anúncio somente se tiver autorização.',text:product.name},
   {time:'3 a 10 s',visual:'Mostre o cartão da oferta na vitrine ou a foto aprovada.',text:'Confira a oferta no Mercado Livre'},
   {time:'10 a 15 s',visual:'Termine com a chamada e o aviso de afiliação visível.',text:'Link no Story · Publicidade'},
  ],
 };
}

export async function requestCreative(db,{campaignId:id,requester='admin',reference='',site},now=Date.now()) {
 if(!Object.hasOwn(sources,requester))return {status:'unavailable'};
 const maya=await db.prepare("SELECT enabled FROM ai_agents WHERE id='copywriter'").first();
 if(!maya?.enabled)return {status:'paused'};
 const context=await readCreativeContext(db,id,site);
 if(!context)return {status:'unavailable'};
 const {campaign,product}=context;
 const imagePath=await approvedPhoto(db,product);
 const referenceText=String(reference).slice(0,150);
 const payload=buildCreative(product,requester,referenceText,campaign,imagePath);
 // A refused draft can be reworked. A pending or approved draft is reused.
 const suffix=requester==='experiment'&&/^[a-f0-9-]{36}$/.test(referenceText)?'-'+referenceText:'';
 const draftId='story-reel-'+campaign.id+suffix;
 const [result]=await db.batch([db.prepare(`INSERT INTO ai_proposals(id,created_at,author_id,kind,title,payload_json,status,detail)
  VALUES(?,?,'copywriter','social_creative',?,?,'awaiting_review','Story e roteiro de Reel aguardam revisão.')
  ON CONFLICT(id) DO UPDATE SET created_at=excluded.created_at,title=excluded.title,payload_json=excluded.payload_json,
   status='awaiting_review',detail=excluded.detail
   WHERE ai_proposals.kind='social_creative' AND (ai_proposals.status='rejected' OR
    (json_valid(ai_proposals.payload_json) AND (
     json_extract(ai_proposals.payload_json,'$.link')<>json_extract(excluded.payload_json,'$.link') OR
     json_extract(ai_proposals.payload_json,'$.name')<>json_extract(excluded.payload_json,'$.name') OR
     json_extract(ai_proposals.payload_json,'$.imagePath') IS NOT json_extract(excluded.payload_json,'$.imagePath'))))`)
  .bind(draftId,now,('Story e Reel · '+product.name).slice(0,120),JSON.stringify(payload)),
  db.prepare(`INSERT INTO ai_logs(id,agent_id,created_at,status,title,detail,duration_ms)
   SELECT ?,'copywriter',?,'ok','Story e Reel preparados',?,0 WHERE changes()=1`).bind(crypto.randomUUID(),now,product.name+' · '+sources[requester]),
 ]);
 return {status:result.meta.changes?'created':'existing',id:draftId};
}

export async function campaignCreativeForProduct(db,productId,requester,reference,{site} = {}) {
 await ensureMarketing(db);
 const {results}=await db.prepare(`SELECT id FROM marketing_campaigns WHERE target=? AND channel='instagram'
  AND status IN ('active','planned') ORDER BY (status='active') DESC,updated DESC,id LIMIT 1`).bind(productId).all();
 if(!results.length)return {status:'unavailable'};
 return requestCreative(db,{campaignId:results[0].id,requester,reference,site});
}

export async function creativeContext(db,payload) {
 const context=await readCreativeContext(db,payload.campaignId);
 if(!context||payload.productId!==context.product.id||payload.link!==context.product.link||payload.name!==context.product.name)return null;
 if(payload.imagePath&&![context.product.image,...(context.product.images||[])].includes(payload.imagePath))return null;
 return context;
}

export async function approvedCreative(db,id,origin,{requireHuman=humanPublicationRequired({},origin)}={}) {
 const row=await db.prepare("SELECT * FROM ai_proposals WHERE id=? AND kind='social_creative' AND status='reviewed'").bind(id).first();
 if(!row||requireHuman&&!await hasHumanProposalReceipt(db,row))return null;
 const payload=JSON.parse(row.payload_json);
 const context=await creativeContext(db,payload);
 if(!context)return null;
 if(requireHuman){
  if(!samePublicationReview(row,await latestPublicationReview(db,row))||
   !await campaignReviewPermits(db,context.campaign.id,context.product.id,context.campaign.caption,{requireHuman:true}))return null;
  const d=await releaseDestination(db,{productId:context.product.id,id:context.campaign.id});
  if(!d||d.url!==payload.link||!compatibleReleaseText(payload.caption,d))return null;
  if(!(await releaseFacts(db,{productId:context.product.id,destination:d.url,segments:creativeFactSegments(payload)})).ok)return null;
  return {...payload,shareUrl:d.url};
 }
 return {...payload,shareUrl:campaignLink(origin,context.campaign)};
}
