import { PREVIEW } from './affiliate-reconciliation.js';

const send=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store'}});
export async function onRequestGet({env,request}){
 if(new URL(request.url).origin!==PREVIEW)return send({error:'Disponível somente no Preview.'},404);
 const db=env.TRAFFIC_DB;if(!db)return send({error:'Banco indisponível.'},503);
 const cutoff=Date.now()-7*86400000;
 const [versions,notes]=await Promise.all([
  db.prepare('SELECT revision,published_at AS time FROM publication_audit WHERE published_at>? ORDER BY published_at DESC LIMIT 5').bind(cutoff).all().catch(()=>null),
  db.prepare(`SELECT created_at AS time,title FROM ai_logs WHERE agent_id='priceintel' AND status='ok'
    AND detail LIKE '%preços coletados.%' AND detail NOT LIKE '% 0 preços coletados.%' AND created_at>? ORDER BY created_at DESC LIMIT 1`).bind(cutoff).all().catch(()=>null),
 ]);
 const entries=[
  ...(versions?.results||[]).map(x=>({kind:'revision',title:'Revisão '+x.revision+' da vitrine',time:x.time})),
  ...(notes?.results||[]).map(x=>({kind:'price_audit',title:x.title,time:x.time})),
 ].sort((a,b)=>b.time-a.time).slice(0,5);
 return send({entries,partial:!versions||!notes});
}
