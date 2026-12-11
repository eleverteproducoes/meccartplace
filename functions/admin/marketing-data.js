import { ensureMarketing,marketingData,saveCampaign } from '../../lib/marketing.js';
const fail=(error,status)=>Response.json({error},{status});
export async function onRequestGet({env,request}){
 const days=Number(new URL(request.url).searchParams.get('days')||30);
 if(![7,30,90].includes(days))return fail('Período inválido.',400);
 try{return Response.json(await marketingData(env.TRAFFIC_DB,days))}catch{return fail('Marketing indisponível.',503)}
}
export async function onRequestPost({env,request}){
 if(request.headers.get('Origin')!==new URL(request.url).origin||request.headers.get('Content-Type')!=='application/json')return fail('Origem inválida.',403);
 const size=Number(request.headers.get('Content-Length'));if(!size||size>10000)return fail('Solicitação inválida.',400);
 const body=await request.json().catch(()=>null);if(!body)return fail('Dados inválidos.',400);
 try{await ensureMarketing(env.TRAFFIC_DB);if(!await saveCampaign(env.TRAFFIC_DB,body.campaign,body.version))return fail('Confira os campos, o produto e a versão da campanha.',409);return onRequestGet({env,request})}catch{return fail('Não foi possível salvar.',503)}
}