import {ERP_REVIEW_PREVIEW} from '../../lib/erp-price-review.js';
import {browserManualList,saveBrowserManual} from '../../lib/browser-manual.js';
const json=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'no-store'}});
const preview=request=>new URL(request.url).origin===ERP_REVIEW_PREVIEW;
const actorOk=data=>/^admin-session:[a-f0-9]{64}$/.test(data?.erpApprovalActor||'');
export async function onRequestGet({request,env,data}){
 if(!preview(request))return json({error:'Disponível apenas no Preview.'},404);
 if(!actorOk(data))return json({error:'Sessão administrativa necessária.'},403);
 try{return json(await browserManualList(env.TRAFFIC_DB));}catch{return json({error:'Conferência indisponível.'},503);}
}
export async function onRequestPost({request,env,data}){
 if(!preview(request))return json({error:'Disponível apenas no Preview.'},404);
 if(!actorOk(data)||request.headers.get('Origin')!==ERP_REVIEW_PREVIEW||request.headers.get('Content-Type')?.split(';')[0]!=='application/json')return json({error:'Sessão ou origem inválida.'},403);
 try{
  const raw=await request.text();if(raw.length>4096)return json({error:'Registro muito longo.'},413);
  const {status,body}=await saveBrowserManual(env.TRAFFIC_DB,JSON.parse(raw),data.erpApprovalActor);
  return json(body,status);
 }catch(e){return json({error:'Não foi possível registrar a conferência.'},e instanceof SyntaxError?400:503);}
}
