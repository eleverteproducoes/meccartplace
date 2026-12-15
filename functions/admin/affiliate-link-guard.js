import { ensureBrandSelection } from '../../lib/brand-selection.js';
import { releaseFacts } from '../../lib/release-facts.js';
import { saveReleaseLinkProof, guardedCampaign, releaseDestination, releaseSettings, LINK_GUARD_PREVIEW, LINK_GATE_ERROR } from '../../lib/affiliate-link-guard.js';
import { readLimit } from './affiliate-reconciliation.js';
const reply=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'no-store'}});
const errors={
 attestation:'Marque a caixa confirmando destino, variante e vínculo com sua conta de afiliado.',
 select:'Selecione uma opção de produto ou campanha.',
 missing_product:'Este produto não está mais visível na vitrine. Atualize a lista.',
 campaign_changed:'A campanha mudou ou deixou de estar planejada ou ativa. Atualize a lista.',
 shopee_pending:'O link de afiliado ainda não foi registrado. Abra Links Shopee e escolha Registrar link já gerado.',
 link_changed:'O link de afiliado mudou. Atualize e confira o link atual.',
 wrong_product:'O anúncio da Shopee pertence a outro produto. O link está bloqueado para esta campanha.',
 listing_changed:'O anúncio não é o mesmo registrado na campanha. Abra Links Shopee e compare os anúncios.',
 wrong_partner:'O item selecionado é da vitrine Mercado Livre. Para conferir esta URL, selecione a campanha Shopee ou registre seu link em Links Shopee.',
 catalog_listing:'Cole o endereço do anúncio que abriu pelo seu link afiliado. Links /up/MLBU precisam conter o identificador do anúncio (wid=MLB…), não apenas o código do produto.',
};
export async function onRequestGet({env,request}){
 if(new URL(request.url).origin!==LINK_GUARD_PREVIEW)return reply({error:'Disponível apenas no Preview.'},404);
 try{return reply(await releaseSettings(env.TRAFFIC_DB));}catch{return reply({error:'Conferência de links indisponível.'},503);}
}
export async function onRequestPost({env,request}){
 if(new URL(request.url).origin!==LINK_GUARD_PREVIEW)return reply({error:'Disponível apenas no Preview.'},404);
 if(request.headers.get('Origin')!==LINK_GUARD_PREVIEW||!/^application\/json(?:\s*;|$)/i.test(request.headers.get('Content-Type')||''))
  return reply({error:'Origem ou formato inválido.'},403);
 const data=await readLimit(request,3500),db=env.TRAFFIC_DB;
 try{
  if(data?.action==='campaign'){
   await ensureBrandSelection(db);
   const c=await guardedCampaign(db,LINK_GUARD_PREVIEW,data.id);
   return c?reply({url:c.url,caption:c.caption}):reply({error:LINK_GATE_ERROR+' Confira também a versão revisada e a validade das informações.'},409);
  }
  if(data?.action==='product'){
   await ensureBrandSelection(db);
   const d=await releaseDestination(db,{productId:data.id});
   if(!d)return reply({error:LINK_GATE_ERROR},409);
   if(typeof data.caption!=='string'||!data.caption.trim())return reply({error:'Conferência obrigatória do texto da oferta.'},400);
   const facts=await releaseFacts(db,{productId:data.id,destination:d.url,segments:[data.caption]});
   return facts.ok?reply(d):reply({error:facts.error},409);
  }
  if(data?.action==='verify'){
   const result=await saveReleaseLinkProof(db,data);
   if(result==='saved')return reply(await releaseSettings(db));
   return reply({code:result,error:errors[result]||'Não foi possível confirmar. Atualize a lista.'},400);
  }
  return reply({error:'Confira o link, o anúncio direto e a correspondência da variante.'},400);
 }catch{return reply({error:'Não foi possível verificar o link.'},503);}
}
