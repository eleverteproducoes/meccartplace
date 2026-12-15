// Only internal destinations; never take a return URL or partner from arbitrary text.
export const editorialKinds=['organic_editorial','campaign_draft','social_creative'];
export const reviewKey=(value)=>typeof value==='string'&&/^[a-z0-9_-]{1,128}$/i.test(value)?value:'';
const key=(raw)=>typeof raw==='string'&&/^[a-z0-9_-]{1,100}$/i.test(raw)?raw:'';
const parts=(path,values,section)=>{const p=new URLSearchParams(Object.entries(values).filter(([,v])=>v));return path+(p.size?'?'+p:'')+'#'+section;};
export const reviewQueue='/admin/revisoes?area=marketing#propostas';
export const studioHref='/admin/criativos#direcao-maya';
export function reviewHref(id,{fromPublication=false}={}){
 return parts('/admin/revisoes',{id:reviewKey(id),origem:fromPublication?'publicacao':''},'propostas');
}
export function publicationHref(id='',history=false){
 return parts('/admin/publicacao',{revisao:reviewKey(id)},history?'historico-publicacao':'decisoes-publicacao');
}
export function channelHref(id='',channel=''){
 return parts('/admin/publicacao',{revisao:reviewKey(id),canal:channel==='facebook'?'facebook':''},'canais-publicacao');
}
export function linkHref({campaign='',product='',review='',partner='',register=false}={}){
 return parts('/admin/marketing',{campanha:key(campaign),produto:key(product),revisao:reviewKey(review),
  parceiro:register||partner==='shopee'?'shopee':partner==='mercadolivre'?'mercadolivre':''},register?'links-shopee':'links-afiliado');
}
export function linkContext(search){
 const q=new URLSearchParams(search),partner=q.get('parceiro');
 return {campaign:key(q.get('campanha')),product:key(q.get('produto')),review:reviewKey(q.get('revisao')),
  partner:partner==='shopee'||partner==='mercadolivre'?partner:''};
}
export function preferredLinkSelection(ctx,available){
 const campaign=ctx.campaign?'shopee:'+ctx.campaign:'';
 const product=ctx.product?'catalog:'+ctx.product:'';
 if(ctx.partner==='shopee')return available.has(campaign)?campaign:'';
 if(ctx.partner==='mercadolivre')return available.has(product)?product:'';
 return (available.has(campaign)&&campaign)||(available.has(product)&&product)||'';
}
export function fixLabel(path,base){
 const prefix={'/admin/marketing#links-shopee':'Registrar link na Shopee','/admin/marketing#links-afiliado':'Conferir link de afiliado',
  '/admin/marketing#fluxo':'Ver fila de campanhas','/admin/ofertas':'Conferir cotação','/admin/parceiros#selecao':'Conferir marca e produto'};
 if(typeof path!=='string'||!path.startsWith('/admin/'))return '';
 const url=new URL(path,base);
 return url.origin===base?prefix[url.pathname+url.hash]||'':'';
}
