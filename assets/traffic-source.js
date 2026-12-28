// Shared by the public tracker and Pages Functions. Source is a channel hint,
// not proof of a unique person, sale, or the identity of a visitor.
export const trafficSources=Object.freeze(['whatsapp','ig_reels','ig_stories','bio','guia','vitrine','direto']);
export const trafficLabels=Object.freeze({whatsapp:'WhatsApp',ig_reels:'Instagram Reels',ig_stories:'Instagram Stories',bio:'Bio',guia:'Guia',vitrine:'Vitrine',direto:'Direto / sem indicação'});
export const validSource=value=>typeof value==='string'&&trafficSources.includes(value);
export const validTrafficProduct=value=>typeof value==='string'&&/^[a-z0-9][a-z0-9_-]{0,79}$/.test(value)&&value!=='view';
export const validTrafficCampaign=value=>typeof value==='string'&&/^c-[a-f0-9]{24}$/.test(value);
export const cleanUtm=value=>typeof value==='string'&&/^[a-z0-9_-]{1,24}$/i.test(value)?value.toLowerCase():'';
export const previewQA=value=>/^(qa|teste|smoke)$/.test(cleanUtm(value));
const aliases={whatsapp:'whatsapp',ig_reels:'ig_reels',instagram_reels:'ig_reels',ig_stories:'ig_stories',instagram_stories:'ig_stories',bio:'bio',guia:'guia',vitrine:'vitrine',direto:'direto',direct:'direto'};
export function trafficContext(raw){
 const url=new URL(raw),q=url.searchParams,utm=cleanUtm(q.get('utm_source')),medium=cleanUtm(q.get('utm_medium'));
 const src=q.get('src'),campaign=q.get('mc_campaign');
 let source=validSource(src)?src:aliases[utm];
 if(!source&&['instagram','ig'].includes(utm))source=/^(reel|reels)$/.test(medium)?'ig_reels':/^(story|stories)$/.test(medium)?'ig_stories':medium==='bio'?'bio':null;
 // A generic network/invalid tag is not silently reported as a different channel.
 if(!source&&url.pathname==='/links'&&!q.has('src')&&(!utm||['instagram','ig'].includes(utm)))source='bio';
 if(!source&&!utm&&!q.has('src'))source=url.pathname==='/guia'?'guia':url.pathname==='/'||url.pathname==='/index.html'?'vitrine':'direto';
 return {src:validSource(source)?source:null,campaign:validTrafficCampaign(campaign)?campaign:null,utm,medium};
}
export function internalTrafficHref(raw,base,context=trafficContext(base)){
 let url;try{url=new URL(raw,base)}catch{return raw;}
 const origin=new URL(base).origin;
 if(url.origin!==origin||!(/^(?:\/|\/index\.html|\/links|\/guia|\/produto\/[a-z0-9-]+(?:\.html)?\/?$)$/.test(url.pathname)))return raw;
 if(context.src)url.searchParams.set('src',context.src);
 if(context.campaign&&!validTrafficCampaign(url.searchParams.get('mc_campaign')))url.searchParams.set('mc_campaign',context.campaign);
 if(context.utm&&!url.searchParams.has('utm_source'))url.searchParams.set('utm_source',context.utm);
 if(context.medium&&!url.searchParams.has('utm_medium'))url.searchParams.set('utm_medium',context.medium);
 return url.pathname+url.search+url.hash;
}
export function trafficPayload(event,{campaign=null,utm='',src=null}={}){
 const tag=validTrafficCampaign(campaign)?campaign:cleanUtm(utm)?'utm_'+cleanUtm(utm):'';
 return src&&validSource(src)?[event,tag,'src_'+src].join('|'):tag?event+'|'+tag:event;
}
export function parseTraffic(raw){
 if(typeof raw!=='string'||raw.length>160)return null;
 const [event,tag,source,...extra]=raw.split('|');
 if(extra.length||event!=='view'&&!validTrafficProduct(event))return null;
 const campaign=validTrafficCampaign(tag)?tag:null;
 const utm=typeof tag==='string'&&/^utm_[a-z0-9_-]{1,24}$/.test(tag)?tag.slice(4):'';
 if(tag!==undefined&&!campaign&&!utm&&!(tag===''&&source!==undefined))return null;
 const src=source===undefined?aliases[utm]||null:source.startsWith('src_')?source.slice(4):null;
 if(source!==undefined&&!validSource(src))return null;
 if(source===undefined&&tag===undefined)return {event,campaign,utm,src:null}; // historical clients: origin unknown
 return {event,campaign,utm,src:validSource(src)?src:null};
}
export function supportedAffiliateUrl(raw){
 try{
  const u=new URL(raw);
  if(u.protocol!=='https:'||u.username||u.password||u.port)return false;
  return /^(?:meli\.la|(?:www\.|produto\.)?mercadolivre\.com\.br|(?:www\.)?(?:magazineluiza\.com\.br|magazinevoce\.com\.br|magalu\.com)|s\.shopee\.com\.br|shopee\.com\.br)$/.test(u.hostname);
 }catch{return false;}
}
