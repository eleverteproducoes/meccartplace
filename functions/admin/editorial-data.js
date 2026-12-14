import { ensureBrandSelection, selectionHolds, SELECTION_REVIEW } from '../../lib/brand-selection.js';
import { ensureTeam } from '../../lib/ai-team.js';
import { readSite } from '../../lib/site.js';
import { ORGANIC_PREVIEW, organicState, queueOrganicEditorial, saveOrganicBrief, publicBeautyCandidate, validEditorialBarcode } from '../../lib/organic-editorial.js';
import { readLimit } from './affiliate-reconciliation.js';
const json=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store'}});
const fail=(error,status)=>json({error},status);
const preview=request=>new URL(request.url).origin===ORGANIC_PREVIEW;
export async function onRequestGet({request,env}){
 if(!preview(request))return fail('Disponível apenas no Preview.',404);
 try{
  const db=env.TRAFFIC_DB;await ensureTeam(db);
  return json({products:await organicState(db,await readSite(db))});
 }catch{return fail('Editorial indisponível.',503);}
}
export async function onRequestPost({request,env}){
 if(!preview(request))return fail('Disponível apenas no Preview.',404);
 if(request.headers.get('Origin')!==ORGANIC_PREVIEW||!/^application\/json(?:\s*;|$)/i.test(request.headers.get('Content-Type')||''))
  return fail('Origem ou formato inválido.',403);
 const payload=await readLimit(request,7200);
 if(!payload||!['queue','register','lookup'].includes(payload.action))return fail('Confira os dados.',400);
 const db=env.TRAFFIC_DB;
 try{
  if(payload.action==='lookup'){
   if(!validEditorialBarcode(payload.code))return fail('Informe o código de barras de 13 dígitos da embalagem.',400);
   await db.prepare('CREATE TABLE IF NOT EXISTS organic_lookup_slot (id INTEGER PRIMARY KEY, requested_at INTEGER NOT NULL)').run();
   const now=Date.now(), lock=await db.prepare("INSERT INTO organic_lookup_slot(id,requested_at) VALUES(1,?) ON CONFLICT(id) DO UPDATE SET requested_at=excluded.requested_at WHERE organic_lookup_slot.requested_at<?")
   .bind(now,now-5000).run();
   if(!lock.meta.changes)return fail('Aguarde cinco segundos antes de consultar novamente.',429);
   return json(await publicBeautyCandidate(payload.code));
  }
  if(typeof payload.productId!=='string'||!/^[a-z0-9][a-z0-9_-]{0,79}$/.test(payload.productId))return fail('Selecione o produto.',400);
  await ensureTeam(db);
  const site=await readSite(db);
  await ensureBrandSelection(db);
  if((await selectionHolds(db,site.products.filter(p=>p.id===payload.productId))).has(payload.productId))
   return fail(SELECTION_REVIEW,409);
  if(payload.action==='register'&&!await saveOrganicBrief(db,site,payload))
   return fail('Confira variante, fonte e indicação. Não inclua preço, desconto ou estoque no texto.',400);
  const result=await queueOrganicEditorial(db,site,{productId:payload.productId});
  return result?json(result):fail('O produto precisa estar visível, com link de afiliado e evidência editorial confirmada.',409);
 }catch{return fail('Não foi possível preparar a recomendação.',503);}
}
