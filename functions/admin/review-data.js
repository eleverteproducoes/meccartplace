import { reviewAgentUpdate, teamStatus } from '../../lib/ai-team.js';

const headers={'Cache-Control':'no-store'};
const json=(data,status=200)=>Response.json(data,{status,headers});

export async function onRequestGet({env,request}){
 const db=env.TRAFFIC_DB;
 try{
  const {searchParams}=new URL(request.url);
  if(searchParams.has('alerts')){
    const {results:alerts}=await db.prepare("SELECT id,name,status FROM ai_agents WHERE enabled=1 AND status IN ('error','blocked') ORDER BY name").all();
    return json({alerts});
  }
  const id=searchParams.get('id');
  return json(await teamStatus(db,'reviews',{selected:id && id.length<=128?id:''}));
 }catch{return json({error:'Fila de revisão indisponível.'},503);}
}

export async function onRequestPost({request,env}){
 if(request.headers.get('Origin')!==new URL(request.url).origin||request.headers.get('Content-Type')!=='application/json')
  return json({error:'Origem ou formato inválido.'},403);
 const body=await request.json().catch(()=>null);
 if (body?.action === 'record_reply_sent') {
  if (typeof body.id !== 'string' || !/^ig-reply-\d{1,30}$/.test(body.id)) return json({error:'Resposta inválida.'},400);
  try {
   const result = await env.TRAFFIC_DB.prepare(`UPDATE ai_proposals SET status='sent',detail='Envio manual informado pela administração.'
    WHERE id=? AND kind='social_reply' AND status='reviewed'`).bind(body.id).run();
   if (!result.meta.changes) return json({error:'A resposta precisa estar aprovada e ainda sem registro de envio.'},409);
   return json({ok:true,status:'sent'});
  } catch { return json({error:'Não foi possível registrar o envio.'},503); }
 }
 if(typeof body?.id!=='string'||body.id.length>128||typeof body.approve!=='boolean'||(body.revision!==undefined&&(!Number.isSafeInteger(body.revision)||body.revision<0)))
  return json({error:'Decisão inválida.'},400);
 try{
  if(!await reviewAgentUpdate(env,body.id,body.approve,{expectedRevision:body.revision}))return json({error:'Item já revisado ou indisponível.'},409);
  const item=await env.TRAFFIC_DB.prepare('SELECT status, detail FROM ai_proposals WHERE id=?').bind(body.id).first();
  return json({ok:true,status:item?.status,detail:item?.detail});
 }catch(error){
  if(error?.message?.startsWith('A oferta mudou ou expirou.')||error?.message?.startsWith('A proposta ainda precisa')||error?.message?.startsWith('A vitrine mudou')||error?.message?.startsWith('A proposta contém'))return json({error:error.message},409);
  return json({error:'Não foi possível concluir a revisão.'},503);
 }
}

export async function onRequestDelete({request,env}){
 if(request.headers.get('Origin')!==new URL(request.url).origin||request.headers.get('Content-Type')!=='application/json')
  return json({error:'Origem ou formato inválido.'},403);
 const body=await request.json().catch(()=>null);
 if(typeof body?.id!=='string'||!body.id||body.id.length>128)return json({error:'Proposta inválida.'},400);
 try{
  const result=await env.TRAFFIC_DB.prepare('DELETE FROM ai_proposals WHERE id=?').bind(body.id).run();
  if(!result.meta?.changes)return json({error:'Proposta não encontrada.'},404);
  return json({ok:true,id:body.id});
 }catch{return json({error:'Não foi possível excluir a proposta.'},503);}
}
