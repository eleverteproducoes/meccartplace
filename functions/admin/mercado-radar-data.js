import { MARKET_PREVIEW, ensureMarketRadar, listMarketRadar, createMarketForecast, saveMarketEvidence,
 importMarketSeries, refreshMarketSignal } from '../../lib/market-radar.js';
import { readLimit } from './affiliate-reconciliation.js';

const out=(value,status=200)=>Response.json(value,{status,headers:{'Cache-Control':'no-store'}});
const allow=req=>new URL(req.url).origin===MARKET_PREVIEW;
export async function onRequestGet({request,env}){
 if(!allow(request))return out({error:'Disponível apenas no Preview.'},404);
 try{return out(await listMarketRadar(env.TRAFFIC_DB));}catch{return out({error:'Radar temporariamente indisponível.'},503);}
}
export async function onRequestPost({request,env}){
 if(!allow(request))return out({error:'Disponível apenas no Preview.'},404);
 if(request.headers.get('Origin')!==MARKET_PREVIEW||!/^application\/json(?:\s*;|$)/i.test(request.headers.get('Content-Type')||''))
  return out({error:'Origem ou formato inválido.'},403);
 const b=await readLimit(request,30000);
 if(!b||!['create','evidence','series','refresh'].includes(b.action))return out({error:'Ação inválida.'},400);
 const db=env.TRAFFIC_DB;
 try{
  await ensureMarketRadar(db);
  const handlers={create:()=>createMarketForecast(db,b),evidence:()=>saveMarketEvidence(db,b),
   series:()=>importMarketSeries(db,b.id,b.csv),refresh:()=>refreshMarketSignal(db,b.id)};
  const ok=await handlers[b.action]();
  if(!ok)return out({error:'Não foi possível salvar. Confira os campos, o histórico e os limites desta hipótese.'},409);
  return out(await listMarketRadar(db));
 }catch(error){
  const message=String(error?.message||'');
  if(b.action==='series'&&/^(?:Use um único CSV|Exporte frequência|O CSV deve|Arquivo inválido|O CSV contém|Nenhuma semana|O arquivo ainda)/.test(message))
   return out({error:message},422);
  return out({error:'Não foi possível concluir. Nenhum anúncio ou campanha foi alterado.'},503);
 }
}
