import { LINK_GUARD_PREVIEW } from '../../lib/affiliate-link-guard.js';
import { oneClick } from '../../lib/instagram-one-click.js';
import { readLimit } from './affiliate-reconciliation.js';
const valid=id=>typeof id==='string'&&/^[a-zA-Z0-9_-]{1,128}$/.test(id);
const hash=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const json=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store'}});
async function run(env,options){
 if(!['instagram','facebook'].includes(options.channel)||!valid(options.id)||!hash(options.version)||(options.send&&!hash(options.seen)))return json({status:'blocked',message:'Versão inválida.'},400);
 if(options.channel==='facebook')return json({status:'blocked',message:'Publicação direta no Facebook desativada. Use a Meta Business Suite manualmente.'},409);
 try{return json(await oneClick(env,options));}
 catch{return json({status:'uncertain',message:'Não foi possível confirmar o resultado. Confira o histórico e o perfil antes de repetir.'},503);}
}
export async function onRequestGet({env,request}){
 const u=new URL(request.url);
 if(u.origin!==LINK_GUARD_PREVIEW)return json({status:'blocked'},404);
 return run(env,{id:u.searchParams.get('id'),version:u.searchParams.get('versao'),channel:u.searchParams.get('canal')||'instagram'});
}
export async function onRequestPost({env,request}){
 if(new URL(request.url).origin!==LINK_GUARD_PREVIEW)return json({status:'blocked'},404);
 if(request.headers.get('Origin')!==LINK_GUARD_PREVIEW||!/^application\/json(?:\s*;|$)/i.test(request.headers.get('Content-Type')||''))
  return json({status:'blocked',message:'Origem inválida.'},403);
 const p=await readLimit(request,900);
 if(p?.action!=='publish')return json({status:'blocked'},400);
 return run(env,{id:p.id,version:p.version,seen:p.seen,send:true,channel:p.channel||'instagram'});
}
