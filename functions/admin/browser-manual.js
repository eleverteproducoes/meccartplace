import {browserManualList,saveBrowserManual,verifyBrowserManualLink} from '../../lib/browser-manual.js';
const json=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'no-store'}});
const allowed=request=>['https://meccartplace.pages.dev','https://feature-control-theme.meccartplace.pages.dev'].includes(new URL(request.url).origin);
const actorOk=data=>/^admin-session:[a-f0-9]{64}$/.test(data?.erpApprovalActor||'');
export async function onRequestGet({request,env,data}){
 if(!allowed(request))return json({error:'Ambiente não autorizado.'},404);
 if(!actorOk(data))return json({error:'Sessão administrativa necessária.'},403);
 try{return json(await browserManualList(env.TRAFFIC_DB));}catch{return json({error:'Conferência indisponível.'},503);}
}
export async function onRequestPost({request,env,data}){
 if(!allowed(request))return json({error:'Ambiente não autorizado.'},404);
 if(!actorOk(data)||request.headers.get('Origin')!==new URL(request.url).origin||request.headers.get('Content-Type')?.split(';')[0]!=='application/json')return json({error:'Sessão ou origem inválida.'},403);
 try{
  const raw=await request.text();if(raw.length>4096)return json({error:'Registro muito longo.'},413);
  const input=JSON.parse(raw);
  const {status,body}=await (input?.action==='verify_link'?verifyBrowserManualLink(env.TRAFFIC_DB,input,data.erpApprovalActor):saveBrowserManual(env.TRAFFIC_DB,input,data.erpApprovalActor));
  return json(body,status);
 }catch(e){return json({error:'Não foi possível registrar a conferência.'},e instanceof SyntaxError?400:503);}
}
