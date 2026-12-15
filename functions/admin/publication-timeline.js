import { ensureTeam } from '../../lib/ai-team.js';
import { REVIEW_PREVIEW } from '../../lib/review-dedupe.js';
import { publicationTimelines, timelineId } from '../../lib/publication-timeline.js';

export async function onRequestGet({request,env}){
 const url=new URL(request.url),reply=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store'}});
 if(url.origin!==REVIEW_PREVIEW)return reply({error:'Disponível apenas no Preview.'},404);
 const id=url.searchParams.get('id')||'';
 if(id&&!timelineId(id))return reply({error:'Selecione um material.'},400);
 try{await ensureTeam(env.TRAFFIC_DB);return reply(await publicationTimelines(env.TRAFFIC_DB,id));}
 catch{return reply({error:'O histórico não pôde ser carregado. Tente novamente.'},503);}
}
