import { validDate,validMonth,csvCell } from './finance-model.js';
export { validDate,validMonth,csvCell };
export const channels={instagram:'Instagram',whatsapp:'WhatsApp',tiktok:'TikTok',facebook:'Facebook',youtube:'YouTube',email:'E-mail',other:'Outro'};
export const mediums={social:'Social orgânico',paid_social:'Social pago',message:'Mensagem',email:'E-mail',referral:'Indicação'};
export const campaignStates={planned:'Planejada',active:'Ativa',paused:'Pausada',finished:'Encerrada'};
export const campaignId=id=>typeof id==='string'&&/^c-[a-f0-9]{24}$/.test(id);
export const productId=id=>typeof id==='string'&&/^(lattafa-yara|lattafa-asad|redmi-buds-6-play|apple-usb-c-20w|p-[a-f0-9]{20})$/.test(id);
export function validCampaign(c){
 return !!c&&campaignId(c.id)&&typeof c.name==='string'&&c.name.trim().length>0&&c.name.length<=100&&Object.hasOwn(channels,c.channel)&&Object.hasOwn(mediums,c.medium)&&Object.hasOwn(campaignStates,c.status)&&validDate(c.date)&&typeof c.caption==='string'&&c.caption.length<=1500&&(c.target==='catalog'||productId(c.target));
}
export function campaignLink(origin,c){
 if(!validCampaign(c))throw Error('Campanha inválida');
 const query=new URLSearchParams({mc_campaign:c.id,utm_source:c.channel,utm_medium:c.medium,utm_campaign:c.id});
 return origin+'/?'+query.toString()+'#'+(c.target==='catalog'?'novidades':c.target);
}
export function aggregate(campaigns,metrics){
 const byId=new Map(campaigns.map(c=>[c.id,{...c,views:0,clicks:0}]));
 for(const m of metrics){const c=byId.get(m.campaign);if(!c)continue;if(m.event==='view')c.views+=m.total;else if(productId(m.event))c.clicks+=m.total}
 const items=[...byId.values()],channels={};
 for(const c of items){const g=channels[c.channel]??={views:0,clicks:0};g.views+=c.views;g.clicks+=c.clicks}
 return {items,channels,views:items.reduce((a,c)=>a+c.views,0),clicks:items.reduce((a,c)=>a+c.clicks,0)};
}
