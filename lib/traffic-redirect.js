import { LINK_GUARD_PREVIEW } from './affiliate-link-guard.js';
import { prepareReviewPublication } from './review-publication.js';
import { publicationHandoff } from './publication-handoff.js';
import { supportedAffiliateUrl, validTrafficProduct, validTrafficCampaign } from '../assets/traffic-source.js';

export const trafficRedirectOrigin=LINK_GUARD_PREVIEW;
export function validRedirectInput(kind,id,version){
 if(kind==='review')return typeof id==='string'&&/^[a-zA-Z0-9_-]{1,128}$/.test(id)&&/^[a-f0-9]{64}$/.test(version);
 if(kind==='creative')return typeof id==='string'&&/^cr-[a-z0-9-]{1,100}$/.test(id)&&/^[1-9]\d{0,15}$/.test(String(version))&&Number.isSafeInteger(Number(version));
 return false;
}
async function destinationHash(kind,id,version,packet){
 const bytes=new TextEncoder().encode(JSON.stringify([kind,id,String(version),packet.productId,packet.campaignId||'',packet.url]));
 return [...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(x=>x.toString(16).padStart(2,'0')).join('');
}
function validPacket(packet){
 return Boolean(packet&&validTrafficProduct(packet.productId)&&supportedAffiliateUrl(packet.url)&&
  (!packet.campaignId||validTrafficCampaign(packet.campaignId)));
}
export async function whatsappRedirectUrl(origin,kind,id,version,packet){
 if(origin!==trafficRedirectOrigin||!validRedirectInput(kind,id,version)||!validPacket(packet))return null;
 const proof=await destinationHash(kind,id,version,packet);
 const query=new URLSearchParams({kind,id,version:String(version),src:'whatsapp',proof});
 return origin+'/ir?'+query;
}
export async function resolveWhatsappRedirect(db,{kind,id,version,proof},{
 review=prepareReviewPublication,creative=publicationHandoff
}={}){
 if(!validRedirectInput(kind,id,version)||!(/^[a-f0-9]{64}$/.test(proof||'')))return null;
 let packet;
 if(kind==='review')packet=await review(db,id,version,{channel:'whatsapp',includeTraffic:true});
 else{
  const selected=await creative(db,id,Number(version),trafficRedirectOrigin,{includeTraffic:true});
  if(selected?.affiliateVerified)packet={...selected,url:selected.shareUrl};
 }
 if(!validPacket(packet)||await destinationHash(kind,id,version,packet)!==proof)return null;
 return packet;
}
export function trackedWhatsappCaption(caption,affiliate,redirect){
 return typeof caption==='string'&&supportedAffiliateUrl(affiliate)&&redirect?caption.split(affiliate).join(redirect):caption;
}
