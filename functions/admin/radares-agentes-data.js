import { MARKET_PREVIEW, radarAgent, roleRadarData, ensureAgentRadars, openRoleForecast,
 noteRoleForecast, measureRoleForecast } from '../../lib/agent-radars.js';
import {readLimit} from './affiliate-reconciliation.js';
const output=(value,status=200)=>Response.json(value,{status,headers:{'Cache-Control':'no-store'}});
const allowed=req=>new URL(req.url).origin===MARKET_PREVIEW;
export async function onRequestGet({request,env}){
 if(!allowed(request))return output({error:'Disponível apenas no Preview.'},404);
 const id=new URL(request.url).searchParams.get('agente')||'';
 if(id&&!radarAgent(id))return output({error:'Agente não reconhecido.'},400);
 try{return output(await roleRadarData(env.TRAFFIC_DB,id));}
 catch{return output({error:'Não foi possível carregar os radares.'},503);}
}
export async function onRequestPost({request,env}){
 if(!allowed(request))return output({error:'Disponível apenas no Preview.'},404);
 if(request.headers.get('Origin')!==MARKET_PREVIEW||!/^application\/json(?:\s*;|$)/i.test(request.headers.get('Content-Type')||''))
  return output({error:'Origem ou formato inválido.'},403);
 const b=await readLimit(request,6500),db=env.TRAFFIC_DB;
 const ops={create:openRoleForecast,evidence:noteRoleForecast,measure:measureRoleForecast};
 if(!b||!radarAgent(b.agent)||!Object.hasOwn(ops,b.action))return output({error:'Agente ou ação inválida.'},400);
 try{
  await ensureAgentRadars(db);
  const ok=await ops[b.action](db,b.agent,b);
  if(!ok)return output({error:'Não foi possível salvar. Confira agente, medida, prazo, comprovante ou duplicidade.'},409);
  return output(await roleRadarData(db,b.agent));
 }catch{return output({error:'Não foi possível salvar. Nenhuma campanha ou publicação foi alterada.'},503);}
}
