import {humanDecisionActorFor} from './_middleware.js';
import {productCleanupPlan} from '../../lib/product-cleanup-plan.js';
import {PREVIEW_ORIGIN} from '../../lib/human-publication-policy.js';
const headers={'Cache-Control':'no-store','X-Robots-Tag':'noindex, nofollow'};
const reply=(body,status)=>Response.json(body,{status,headers});
export async function onRequest({request,env,data}){
 const url=new URL(request.url),caller=request.headers.get('Origin');
 if(url.origin!==PREVIEW_ORIGIN||url.pathname!=='/admin/product-cleanup-plan')return reply({error:'Não disponível.'},404);
 if((caller&&caller!==url.origin)||request.headers.get('Sec-Fetch-Site')==='cross-site')return reply({error:'Origem inválida.'},403);
 if(request.method!=='GET')return Response.json({error:'Método não permitido.'},{status:405,headers:{...headers,Allow:'GET'}});
 if(!env.TRAFFIC_DB)return reply({error:'Banco indisponível.'},503);
 if(!humanDecisionActorFor(data,request,env.TRAFFIC_DB))return reply({error:'Entre no painel com sua sessão administrativa.'},403);
 if(url.searchParams.getAll('id').length!==1||[...url.searchParams.keys()].some(k=>k!=='id'))return reply({error:'Informe um único produto.'},400);
 try{
  const plan=await productCleanupPlan(env.TRAFFIC_DB,url.searchParams.get('id'));
  return reply(plan.body||{error:plan.error},plan.status);
 }catch{return reply({error:'Não foi possível confirmar o catálogo vigente. Nenhum dado alterado.'},503);}
}