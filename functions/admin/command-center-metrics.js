// The existing functions/admin/_middleware.js authenticates all /admin routes.
// This endpoint is an additional Preview-only, read-only entry point.
import { PANEL_PREVIEW } from '../../assets/panel-navigation-model.js';
import { readCommandCenterMetrics } from '../../lib/command-center-metrics.js';
const json=(body,status=200,extra={})=>Response.json(body,{status,headers:{'Cache-Control':'no-store','X-Robots-Tag':'noindex, nofollow',...extra}});
export async function onRequest({request,env}){
 if(new URL(request.url).origin!==PANEL_PREVIEW)return json({error:'Disponível apenas no Preview.'},404);
 if(request.method!=='GET')return json({error:'Método não permitido.'},405,{Allow:'GET'});
 const origin=request.headers.get('Origin');
 if(origin&&origin!==PANEL_PREVIEW||request.headers.get('Sec-Fetch-Site')==='cross-site')return json({error:'Origem inválida.'},403);
 if(!env?.TRAFFIC_DB)return json({error:'Banco indisponível.'},503);
 try{return json(await readCommandCenterMetrics(env.TRAFFIC_DB));}catch{return json({error:'Métricas indisponíveis.'},503);}
}
