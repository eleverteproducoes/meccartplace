import { motionPilot } from '../../lib/maya-motion.js';
import { ORGANIC_PREVIEW } from '../../lib/organic-editorial.js';
import { readLimit } from './affiliate-reconciliation.js';
const reply=(msg,status)=>Response.json({error:msg},{status,headers:{'Cache-Control':'no-store'}});
export async function onRequestGet({request,env}){
 const url=new URL(request.url);
 if(url.origin!==ORGANIC_PREVIEW)return reply('Disponível apenas no Preview.',404);
 try{return await motionPilot(env,{media:url.searchParams.get('media')==='1'});}
 catch{return reply('O provedor está indisponível. Nenhum novo pedido foi feito.',503);}
}
export async function onRequestPost({request,env}){
 if(new URL(request.url).origin!==ORGANIC_PREVIEW)return reply('Disponível apenas no Preview.',404);
 if(request.headers.get('Origin')!==ORGANIC_PREVIEW||!/^application\/json(?:\s*;|$)/i.test(request.headers.get('Content-Type')||''))return reply('Origem ou formato inválido.',403);
 const data=await readLimit(request,180);
 if(data?.action!=='generate'||data.confirmed!==true)return reply('Confirme o render único do fundo.',400);
 try{return await motionPilot(env,{start:true});}
 catch{return reply('A geração não pôde ser confirmada. Não repita o pedido no provedor sem verificar.',503);}
}
