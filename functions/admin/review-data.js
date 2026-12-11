import { ensureTeam, reviewAgentUpdate } from '../../lib/ai-team.js';

const headers={'Cache-Control':'no-store'};
const json=(data,status=200)=>Response.json(data,{status,headers});

export async function onRequestGet({env,request}){
 const db=env.TRAFFIC_DB;
 try{
  const onlyAlerts=new URL(request.url).searchParams.has('alerts');
  if(!onlyAlerts)await ensureTeam(db);
  const alerts=await db.prepare("SELECT id,name,status FROM ai_agents WHERE enabled=1 AND status IN ('error','blocked') ORDER BY name").all();
  if(onlyAlerts)return json({alerts:alerts.results});
  const {results}=await db.prepare(`SELECT id,kind,title,payload_json,detail,author_id FROM ai_proposals
   WHERE (status='awaiting_review' AND kind IN ('campaign_draft','social_reply'))
      OR (status IN ('awaiting_review','approved') AND kind IN ('update_image','add_gallery_images','create_product'))
      OR (status='reviewed' AND kind='social_reply')
   ORDER BY (status='reviewed'),created_at,id LIMIT 100`).all();
  return json({alerts:alerts.results,items:results.map(({payload_json,...row})=>({...row,payload:JSON.parse(payload_json)}))});
 }catch{return json({error:'Fila de revisão indisponível.'},503);}
}

export async function onRequestPost({request,env}){
 if(request.headers.get('Origin')!==new URL(request.url).origin||request.headers.get('Content-Type')!=='application/json')
  return json({error:'Origem ou formato inválido.'},403);
 const body=await request.json().catch(()=>null);
 if(typeof body?.id!=='string'||body.id.length>128||typeof body.approve!=='boolean')
  return json({error:'Decisão inválida.'},400);
 try{
  if(!await reviewAgentUpdate(env,body.id,body.approve))return json({error:'Item já revisado ou indisponível.'},409);
  return json({ok:true});
 }catch(error){
  if(error?.message?.startsWith('A oferta mudou ou expirou.'))return json({error:error.message},409);
  return json({error:'Não foi possível concluir a revisão.'},503);
 }
}
