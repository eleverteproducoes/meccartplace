import { isPilotKit, pilotCaption, pilotReel } from '../../assets/maya-pilot-kit.js';
import { productReference } from '../../lib/reference-pilot.js';
import { ensureTeam } from '../../lib/ai-team.js';
import { ensureBrandSelection, SELECTION_REVIEW, selectionHolds } from '../../lib/brand-selection.js';
import { buildOrganicEditorial, editorialBriefs, ORGANIC_PREVIEW, queueOrganicEditorial, redmiEditorial, saveOrganicBrief } from '../../lib/organic-editorial.js';
import { isMayaAngle, mayaAngles, mayaArt, mayaDecisions, mayaOutcomes, mayaPreference } from '../../lib/maya-learning.js';
import { releaseFacts } from '../../lib/release-facts.js';
import { readSite } from '../../lib/site.js';
import { readLimit } from './affiliate-reconciliation.js';

const res=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'no-store'}});
const preview=req=>new URL(req.url).origin===ORGANIC_PREVIEW;
const productKey=id=>typeof id==='string'&&/^[a-z0-9][a-z0-9_-]{0,79}$/.test(id);
async function view(db,id){
 await ensureTeam(db);
 const site=await readSite(db);
 const products=site.products.filter(p=>p.visible).map(({id,name})=>({id,name}));
 const product=site.products.find(p=>p.visible&&p.id===(id||redmiEditorial.productId))||site.products.find(p=>p.visible);
 if(!product)return {products};
 const [briefs,art,decisions]=await Promise.all([editorialBriefs(db,{maya:true}),mayaArt(db,product),mayaDecisions(db,product.id)]);
 const brief=briefs.get(product.id)||null;
 const drafts=brief?Object.keys(mayaAngles).flatMap(angle=>{
  const piece=buildOrganicEditorial(product,brief,{angle,art});
  return piece?[{angle,label:mayaAngles[angle],caption:piece.caption}]:[];
 }):[];
 const pack=brief&&buildOrganicEditorial(product,brief,{angle:'escolha',kit:pilotReel.version});
 return {products,pack:pack?{version:pilotReel.version,caption:pack.caption}:null,product:{id:product.id,name:product.name,category:product.category},brief,art,drafts,reference:productReference(product),
  learning:mayaPreference(decisions),recent:decisions.slice(0,6).map(({id,angle,outcome,reason,reviewedAt})=>({id,angle,outcome,reason,reviewedAt})),
  outcomes:await mayaOutcomes(db,decisions),mode:'preview'};
}

export async function onRequestGet({env,request}){
 if(!preview(request))return res({error:'Disponível apenas no Preview.'},404);
 const id=new URL(request.url).searchParams.get('produto')||'';
 if(id&&!productKey(id))return res({error:'Produto inválido.'},400);
 try{return res(await view(env.TRAFFIC_DB,id));}catch{return res({error:'Ficha criativa indisponível.'},503);}
}

export async function onRequestPost({env,request}){
 if(!preview(request))return res({error:'Disponível apenas no Preview.'},404);
 if(request.headers.get('Origin')!==ORGANIC_PREVIEW||!/^application\/json(?:\s*;|$)/i.test(request.headers.get('Content-Type')||''))
  return res({error:'Origem ou formato inválido.'},403);
 const body=await readLimit(request,7000);
 if(!body||!productKey(body.productId)||!['save','queue','queue-kit'].includes(body.action)||
  (body.action==='queue'&&!isMayaAngle(body.angle))||(body.action==='queue-kit'&&!isPilotKit(body.productId,body.version)))return res({error:'Confira produto, fonte e ângulo.'},400);
 const db=env.TRAFFIC_DB;
 try{
  const site=await readSite(db),product=site.products.find(p=>p.visible&&p.id===body.productId);
  if(!product)return res({error:'Produto não está visível.'},409);
  if(body.action==='save'){
   if(!await saveOrganicBrief(db,site,body))return res({error:'Confira os fatos, a variante e uma fonte HTTPS. Não use alegações comerciais.'},400);
   return res(await view(db,product.id));
  }
  await ensureTeam(db);
  await ensureBrandSelection(db);
  if((await selectionHolds(db,[product])).has(product.id))return res({error:SELECTION_REVIEW},409);
  const brief=(await editorialBriefs(db,{maya:true})).get(product.id);
  const kit=body.action==='queue-kit'?body.version:'';
  const angle=kit?'escolha':body.angle;
  const draft=buildOrganicEditorial(product,brief||{},{angle,kit});
  if(!draft||!(await releaseFacts(db,{productId:product.id,segments:kit?[pilotCaption,pilotReel.hook,...pilotReel.scenes.map(s=>s.text)]:[draft.caption]})).ok)
   return res({error:'A ficha ainda tem fatos ausentes ou uma alegação que precisa ser corrigida.'},409);
  const result=await queueOrganicEditorial(db,site,{productId:product.id,angle,maya:true,kit});
  return result?res(result):res({error:'Não há material verificado para revisar.'},409);
 }catch{return res({error:'Não foi possível concluir a ação.'},503);}
}
