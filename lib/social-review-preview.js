import { MEDIA_PATH } from './media.js';
import { readSite } from './site.js';
import { mayaArtStillValid } from './maya-learning.js';
import { latestPublicationReview,reviewPayload,samePublicationReview } from './review-publication-choice.js';
import { prepareReviewPublication,publicationFingerprint } from './review-publication.js';

const str=(v,max)=>typeof v==='string'?v.slice(0,max):'';
const kinds="('organic_editorial','campaign_draft','social_creative')";
export function previewFormats(row,p,photo){
 const caption=str(p.caption,4000);
 if(!caption)return {};
 if(row.kind==='social_creative'){
  const name=str(p.name,120);
  const disclosure=str(p.disclosure,250);
  const scenes=Array.isArray(p.scenes)?p.scenes.slice(0,6).map(s=>({time:str(s?.time,48),text:str(s?.text,350),visual:str(s?.visual,400)})).filter(s=>s.text):[];
  const story=name&&disclosure?{kind:'story',caption,name,disclosure,photo}:null;
  return {instagram:{...(story?{story}:{}),...(scenes.length?{reel:{kind:'script',caption,scenes,photo}}:{})}};
 }
 // Feed copy must not masquerade as a Story or promise an in-caption clickable link.
 if(/\b(?:link (?:do|no|deste) story|arraste para cima)\b/iu.test(caption))return {};
 const name=str(p.maya?.headline,120)||str(p.name,120)||str(p.variant,120)||str(row.title,120);
 return {instagram:{feed:{kind:'editorial',caption,name,photo}}};
}

export async function socialReviewPreview(db,id,version=''){
 const row=await db.prepare(`SELECT * FROM ai_proposals WHERE id=? AND kind IN ${kinds}`).bind(id).first();
 if(!row)return {state:'missing'};
 const fingerprint=await publicationFingerprint(row);
 if((version&&version!==fingerprint)||!samePublicationReview(row,await latestPublicationReview(db,row)))return {state:'changed'};
 if(['archived','rejected','vetoed'].includes(row.status))return {state:'closed'};
 const p=reviewPayload(row);
 if(!p)return {state:'missing'};
 const packet=await prepareReviewPublication(db,id,fingerprint);
 let photo='', photoPending=false;
 if(p.maya?.art?.kind==='photo'||p.imagePath){
  const site=await readSite(db);
  const product=site.products.find(x=>x.visible&&x.id===p.productId);
  if(p.maya?.art?.kind==='photo'&&MEDIA_PATH.test(p.maya.art.image)&&await mayaArtStillValid(db,product,p.maya.art))photo=p.maya.art.image;
  else if(row.kind==='social_creative'&&packet&&MEDIA_PATH.test(p.imagePath)&&[product?.image,...(product?.images||[])].includes(p.imagePath)){
   if(await db.prepare('SELECT 1 FROM media_library WHERE id=?').bind(p.imagePath.slice(7,-5)).first())photo=p.imagePath;
  }
  photoPending=!photo;
 }
 // A race changing the source proposal during validation must not return the old copy.
 const ending=await db.prepare(`SELECT * FROM ai_proposals WHERE id=? AND kind IN ${kinds}`).bind(id).first();
 if(!samePublicationReview(row,ending)||!samePublicationReview(row,await latestPublicationReview(db,row)))return {state:'changed'};
 const channel=packet?.channel||'instagram';
 return {state:'current',title:str(row.title,120),version:fingerprint,photoPending,
  formats:previewFormats(row,p,photo),affiliate:channel==='instagram'&&packet?.url&&packet.caption===p.caption?packet.url:''};
}
