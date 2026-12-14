import { LINK_GATE_ERROR, LINK_GUARD_PREVIEW } from '../../lib/affiliate-link-guard.js';
import { ensureTeam } from '../../lib/ai-team.js';
import { approvedCreative,requestCreative } from '../../lib/social-creative.js';

const json=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store'}});

export async function onRequestGet({env,request}){
 const url=new URL(request.url);
 const id=url.searchParams.get('id')||'';
 if(!/^story-reel-c-[a-f0-9]{24}(?:-[a-f0-9-]{36})?$/.test(id))return json({error:'Material inválido.'},400);
 try{
  const material=await approvedCreative(env.TRAFFIC_DB,id,url.origin);
  return material?json({material}):json({error:url.origin===LINK_GUARD_PREVIEW?LINK_GATE_ERROR+' Use a versão aprovada para a mesma loja.':'Aprove o material e confira se a campanha e o produto continuam válidos.'},409);
 }catch{return json({error:'Material indisponível.'},503);}
}

export async function onRequestPost({env,request}){
 if(request.headers.get('Origin')!==new URL(request.url).origin||request.headers.get('Content-Type')!=='application/json')
  return json({error:'Origem ou formato inválido.'},403);
 const size=Number(request.headers.get('Content-Length'));
 if(!Number.isInteger(size)||size<1||size>800)return json({error:'Solicitação inválida.'},400);
 const data=await request.json().catch(()=>null);
 if(!data)return json({error:'Solicitação inválida.'},400);
 try{
  await ensureTeam(env.TRAFFIC_DB);
  const result=await requestCreative(env.TRAFFIC_DB,{campaignId:data.campaign});
  if(result.status==='paused')return json({error:'Ative a Maya na aba Agentes de IA.'},409);
  if(result.status==='unavailable')return json({error:'Selecione uma campanha de Instagram planejada ou ativa e vinculada a um produto visível.'},409);
  return json(result);
 }catch{return json({error:'Não foi possível preparar os criativos.'},503);}
}
