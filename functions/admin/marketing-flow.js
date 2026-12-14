import { ensureTeam } from '../../lib/ai-team.js';
import { LINK_GUARD_PREVIEW } from '../../lib/affiliate-link-guard.js';
import { readMarketingFlow } from '../../lib/marketing-flow.js';
export async function onRequestGet({env,request}){
 const url=new URL(request.url);
 const json=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store'}});
 if(url.origin!==LINK_GUARD_PREVIEW)return json({error:'Disponível apenas no Preview.'},404);
 try{
  const db=env.TRAFFIC_DB;await ensureTeam(db);
  return json(await readMarketingFlow(db,url.searchParams.get('campanha')||''));
 }catch{return json({error:'Não foi possível conferir o fluxo. As campanhas continuam disponíveis.'},503);}
}
