import { hasHumanProposalReceipt } from '../../lib/publication-human.js';
import { LINK_GUARD_PREVIEW } from '../../lib/affiliate-link-guard.js';
import { oneClick } from '../../lib/instagram-one-click.js';
import { readLimit } from './affiliate-reconciliation.js';
import { humanDecisionActorFor } from './_middleware.js';
import { publicationFingerprint } from '../../lib/review-publication.js';
const valid=id=>typeof id==='string'&&/^[a-zA-Z0-9_-]{1,128}$/.test(id);
const hash=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const json=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store'}});
async function run(env,options){
 if(!['instagram','facebook'].includes(options.channel)||!valid(options.id)||!hash(options.version)||(options.send&&!hash(options.seen)))return json({status:'blocked',message:'Versão inválida.'},400);
 if(options.channel==='facebook')return json({status:'blocked',message:'Publicação direta no Facebook desativada. Use a Meta Business Suite manualmente.'},409);
 try{
  const result=await oneClick(env,options);
  return json(result,options.send&&result.status==='changed'?409:200);
 }
 catch{return json({status:'uncertain',message:'Não foi possível confirmar o resultado. Confira o histórico e o perfil antes de repetir.'},503);}
}
export async function onRequestGet({env,request}){
 const u=new URL(request.url);
 if(u.origin!==LINK_GUARD_PREVIEW)return json({status:'blocked'},404);
 return run(env,{id:u.searchParams.get('id'),version:u.searchParams.get('versao'),channel:u.searchParams.get('canal')||'instagram'});
}
export async function onRequestPost({env,request,data}){
 if(new URL(request.url).origin!==LINK_GUARD_PREVIEW)return json({status:'blocked'},404);
 if(request.headers.get('Origin')!==LINK_GUARD_PREVIEW||!/^application\/json(?:\s*;|$)/i.test(request.headers.get('Content-Type')||''))
  return json({status:'blocked',message:'Origem inválida.'},403);
 const p=await readLimit(request,900);
 if(p?.action!=='publish')return json({status:'blocked'},400);
 // Facebook is unconditionally disabled (even before auth, no data access).
 if(p.channel==='facebook')return json({status:'blocked',message:'Publicação direta no Facebook desativada. Use a Meta Business Suite manualmente.'},409);
 if(!humanDecisionActorFor(data,request,env?.TRAFFIC_DB))return json({status:'blocked',message:'Sessão administrativa obrigatória.'},403);
 if(p.confirmed!==true)return json({status:'blocked',message:'Confirme o envio manual da versão exata.'},400);
 if(!valid(p.id)||!hash(p.version)||!hash(p.seen)||!['instagram',undefined].includes(p.channel))
  return json({status:'blocked',message:'Versão inválida.'},400);
 try{
  const row=await env.TRAFFIC_DB.prepare(`SELECT * FROM ai_proposals
   WHERE id=? AND status='applied' AND kind IN ('organic_editorial','campaign_draft')`).bind(p.id).first();
  if(!row||await publicationFingerprint(row)!==p.version||!await hasHumanProposalReceipt(env.TRAFFIC_DB,row))
   return json({status:'changed',message:'A versão solicitada mudou. Reabra a prévia.'},409);
 }catch{return json({status:'blocked',message:'Não foi possível conferir a versão. Nenhum pedido de envio foi feito.'},503);}
 return run(env,{id:p.id,version:p.version,seen:p.seen,send:true,channel:p.channel||'instagram',data,request});
}
