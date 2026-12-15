import { REVIEW_PREVIEW } from '../../lib/review-dedupe.js';
import { checkRedmiPilot, prepareRedmiPilot, redmiPilotStatus } from '../../lib/redmi-manual-pilot.js';
import { readLimit } from './affiliate-reconciliation.js';

const reply=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store'}});
const fail=(error,status)=>reply({error},status);
const preview=request=>new URL(request.url).origin===REVIEW_PREVIEW;

export async function onRequestGet({env,request}){
 if(!preview(request))return fail('Disponível apenas no Preview.',404);
 try{return reply(await redmiPilotStatus(env.TRAFFIC_DB));}
 catch{return fail('Não foi possível carregar a conferência. Tente novamente.',503);}
}
export async function onRequestPost({env,request}){
 if(!preview(request))return fail('Disponível apenas no Preview.',404);
 if(request.headers.get('Origin')!==REVIEW_PREVIEW||!/^application\/json(?:\s*;|$)/i.test(request.headers.get('Content-Type')||''))
  return fail('Origem ou formato inválido.',403);
 const input=await readLimit(request,1024);
 const action=input?.action==='check'?checkRedmiPilot:input?.action==='prepare'?prepareRedmiPilot:null;
 if(!action)return fail('Ação inválida.',400);
 try{
  const result=await action(env.TRAFFIC_DB,input);
  if(result.status===200)return reply(result.data);
  if(result.status===409)return fail('A conferência expirou ou o material mudou. Abra o anúncio e confira novamente.',409);
  return fail('Preencha o preço sem cupom e confirme os campos obrigatórios.',400);
 }catch{return fail('Não foi possível concluir a conferência. Nada foi publicado.',503);}
}
