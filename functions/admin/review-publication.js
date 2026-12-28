import { whatsappRedirectUrl, trackedWhatsappCaption } from '../../lib/traffic-redirect.js';
import { MANUAL_CHANNELS } from '../../lib/social-send-lock.js';
import { approveExistingVitrine, automaticPublicationSummary } from '../../lib/automatic-publication.js';
import { ensureBrandSelection } from '../../lib/brand-selection.js';
import { LINK_GUARD_PREVIEW } from '../../lib/affiliate-link-guard.js';
import { prepareReviewPublication, readReviewPublications } from '../../lib/review-publication.js';
import { ensureTeam } from '../../lib/ai-team.js';
import { readLimit } from './affiliate-reconciliation.js';
const reply=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store'}});
export async function onRequestGet({env,request}){
 if(new URL(request.url).origin!==LINK_GUARD_PREVIEW)return reply({error:'Disponível apenas no Preview.'},404);
 try{
  await ensureBrandSelection(env.TRAFFIC_DB);
  await ensureTeam(env.TRAFFIC_DB);
  const [decisions,automatic]=await Promise.all([readReviewPublications(env.TRAFFIC_DB),automaticPublicationSummary(env.TRAFFIC_DB)]);
  return reply({...decisions,automatic});
 }catch{return reply({error:'As decisões não puderam ser carregadas. Atualize para tentar de novo.'},503);}
}
export async function onRequestPost({env,request}){
 if(new URL(request.url).origin!==LINK_GUARD_PREVIEW)return reply({error:'Disponível apenas no Preview.'},404);
 if(request.headers.get('Origin')!==LINK_GUARD_PREVIEW||!/^application\/json(?:\s*;|$)/i.test(request.headers.get('Content-Type')||''))
  return reply({error:'Origem ou formato inválido.'},403);
 const body=await readLimit(request,1000);
 if(!['prepare','record','approve_vitrine'].includes(body?.action)||!/^[a-zA-Z0-9_-]{1,128}$/.test(body.id||'')||
  !/^[a-f0-9]{64}$/.test(body.version||'')||(body.action==='record'&&body.confirmed!==true)||(body.channel!==undefined&&!MANUAL_CHANNELS.has(body.channel)))return reply({error:'Confira a decisão e a versão atuais.'},400);
 try{
  await ensureBrandSelection(env.TRAFFIC_DB);
  await ensureTeam(env.TRAFFIC_DB);
  if(body.action==='approve_vitrine'){
   if(body.confirmed!==true||typeof body.url!=='string'||body.url.length>650)return reply({error:'Confirme o destino exato antes de aprovar.'},400);
   const result=await approveExistingVitrine(env.TRAFFIC_DB,{id:body.id,version:body.version,url:body.url});
   return result?reply(result):reply({error:'A revisão ou o link mudou, ou esta versão já foi publicada na vitrine.'},409);
  }
  const track=body.action==='prepare'&&body.channel==='whatsapp';
  const packet=await prepareReviewPublication(env.TRAFFIC_DB,body.id,body.version,{record:body.action==='record',channel:body.channel,includeTraffic:track});
  if(track&&packet){
   const tracked=await whatsappRedirectUrl(LINK_GUARD_PREVIEW,'review',body.id,body.version,packet);
   if(!tracked)return reply({error:'Não foi possível validar o link rastreado.'},409);
   return reply({...packet,caption:trackedWhatsappCaption(packet.caption,packet.url,tracked),url:tracked});
  }
  return packet?reply(packet):reply({error:'Confira se a versão está liberada para este canal e se já existe um envio.'},409);
 }catch{return reply({error:'Não foi possível verificar a publicação.'},503);}
}
