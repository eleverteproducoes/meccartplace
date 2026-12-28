import { productionWhatsappHandoff } from './traffic-production-handoff.js';
import { supportedAffiliateUrl, validTrafficProduct, validTrafficCampaign } from '../assets/traffic-source.js';

export const trafficProductionOrigin='https://meccartplace.pages.dev';
export const validTrafficRedirectOrigin=origin=>origin===trafficProductionOrigin;
export function validRedirectInput(kind,id,version){
 return kind==='creative'&&typeof id==='string'&&/^cr-[a-z0-9-]{1,100}$/.test(id)&&/^[1-9]\d{0,15}$/.test(String(version))&&Number.isSafeInteger(Number(version));
}
async function destinationHash(kind,id,version,packet){
 const bytes=new TextEncoder().encode(JSON.stringify([trafficProductionOrigin,kind,id,String(version),packet.productId,packet.campaignId||'',packet.url]));
 return [...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(x=>x.toString(16).padStart(2,'0')).join('');
}
function validPacket(packet){
 return Boolean(packet?.affiliateVerified&&validTrafficProduct(packet.productId)&&supportedAffiliateUrl(packet.url)&&
  (!packet.campaignId||validTrafficCampaign(packet.campaignId)));
}
export async function whatsappRedirectUrl(origin,kind,id,version,packet){
 if(!validTrafficRedirectOrigin(origin)||!validRedirectInput(kind,id,version)||!validPacket(packet))return null;
 const proof=await destinationHash(kind,id,version,packet);
 const query=new URLSearchParams({kind,id,version:String(version),src:'whatsapp',proof});
 return origin+'/ir?'+query;
}
export async function resolveWhatsappRedirect(db,{kind,id,version,proof},{origin=trafficProductionOrigin}={}){
 if(!validTrafficRedirectOrigin(origin)||!validRedirectInput(kind,id,version)||!(/^[a-f0-9]{64}$/.test(proof||'')))return null;
 const packet=await productionWhatsappHandoff(db,id,Number(version),origin);
 if(!validPacket(packet)||await destinationHash(kind,id,version,packet)!==proof)return null;
 return packet;
}
export function trackedWhatsappCaption(caption,affiliate,redirect){
 return typeof caption==='string'&&supportedAffiliateUrl(affiliate)&&redirect?caption.split(affiliate).join(redirect):caption;
}
