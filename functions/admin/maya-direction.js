import { ORGANIC_PREVIEW } from '../../lib/organic-editorial.js';
import { directionPilot, directionReasons, readDirectionReview } from '../../lib/maya-direction.js';
import { readLimit } from './affiliate-reconciliation.js';

const res=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store'}});
const allowed=request=>new URL(request.url).origin===ORGANIC_PREVIEW;
async function open(db){
 await db.prepare(`CREATE TABLE IF NOT EXISTS maya_direction_reviews (
 pilot TEXT NOT NULL, revision INTEGER NOT NULL, direction TEXT NOT NULL, reason TEXT NOT NULL,
 decision TEXT NOT NULL, reviewed_at INTEGER NOT NULL, PRIMARY KEY (pilot, revision)
 )`).run();
}
async function reviews(db){
 const {results}=await db.prepare(`SELECT revision, direction, reason, decision FROM maya_direction_reviews
 WHERE pilot=? ORDER BY revision DESC LIMIT 12`).bind(directionPilot.version).all();
 return {pilot:directionPilot,reasons:directionReasons,reviews:results||[]};
}
export async function onRequestGet({request,env}){
 if(!allowed(request))return res({error:'Disponível apenas no Preview.'},404);
 try{await open(env.TRAFFIC_DB);return res(await reviews(env.TRAFFIC_DB));}
 catch{return res({error:'Não foi possível carregar o piloto.'},503);}
}
export async function onRequestPost({request,env}){
 if(!allowed(request))return res({error:'Disponível apenas no Preview.'},404);
 if(request.headers.get('Origin')!==ORGANIC_PREVIEW||!/^application\/json(?:\s*;|$)/i.test(request.headers.get('Content-Type')||''))
  return res({error:'Origem ou formato inválido.'},403);
 const parsed=readDirectionReview(await readLimit(request,1200));
 if(!parsed)return res({error:'Escolha uma direção e o motivo da revisão.'},400);
 const [version,direction,reason,decision,parent]=parsed,db=env.TRAFFIC_DB;
 try{
  await open(db);
  const out=await db.prepare(`INSERT INTO maya_direction_reviews (pilot, revision, direction, reason, decision, reviewed_at)
   SELECT ?, ?, ?, ?, ?, ? WHERE (SELECT COALESCE(MAX(revision),0) FROM maya_direction_reviews WHERE pilot=?)=?
   AND NOT EXISTS (SELECT 1 FROM maya_direction_reviews WHERE pilot=? AND revision=? AND direction=? AND reason=? AND decision=?)
   ON CONFLICT (pilot, revision) DO NOTHING`).bind(version,parent+1,direction,reason,decision,Date.now(),version,parent,version,parent,direction,reason,decision).run();
  return out.meta.changes?res(await reviews(db)):res({error:'Esta revisão já foi registrada ou mudou. Recarregue antes de repetir.'},409);
 }catch{return res({error:'Não foi possível salvar a revisão.'},503);}
}
