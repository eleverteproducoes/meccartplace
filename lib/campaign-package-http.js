import { PACKAGE_PREVIEW, packageEnabled, PackageError } from './campaign-packages.js';
import { campaignStorage } from './campaign-package-storage.js';
export const packageReply=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'no-store'}});
export const onPackagePreview=r=>new URL(r.url).origin===PACKAGE_PREVIEW;
export function packageFailure(error){
 return error instanceof PackageError?packageReply({error:error.message},error.status):
  packageReply({error:'A fila temporária está indisponível. Os arquivos locais foram preservados.'},503);
}
export async function authorizedPackageSync(env,req){
 const key=env.WAN_CAMPAIGN_SYNC_KEY,provided=req.headers.get('x-sync-key')||'';
 if(typeof key!=='string'||key.length<24||key.length>256||provided.length>256)return false;
 const text=new TextEncoder();
 const [a,b]=await Promise.all([key,provided].map(x=>crypto.subtle.digest('SHA-256',text.encode(x)).then(v=>new Uint8Array(v))));
 let diff=0;
 for(let i=0;i<a.length;i++)diff|=a[i]^b[i];
 return diff===0;
}
export async function packageBody(request,limit=12000){
 if(!/^application\/json(?:\s*;|$)/i.test(request.headers.get('Content-Type')||''))throw new PackageError('Use JSON.',415);
 const reader=request.body?.getReader();if(!reader)throw new PackageError('Corpo inválido.',400);
 const decoder=new TextDecoder('utf-8',{fatal:true});let length=0,raw='';
 try{
  while(true){
   const {done,value}=await reader.read();if(done)break;
   length+=value.byteLength;if(length>limit){await reader.cancel();throw new PackageError('Envio grande demais.',413);}
   raw+=decoder.decode(value,{stream:true});
  }
  const value=JSON.parse(raw+decoder.decode());
  if(!value||typeof value!=='object'||Array.isArray(value))throw Error();
  return value;
 }catch(e){
  if(e instanceof PackageError)throw e;
  throw new PackageError('Corpo inválido.',400);
 }finally{reader.releaseLock();}
}
export async function packageSync(context,fn,{storage=false,post=false}={}){
 const {env,request}=context;
 if(!onPackagePreview(request))return packageReply({error:'Disponível somente no Preview.'},404);
 if(!await authorizedPackageSync(env,request))return packageReply({error:'Não autorizado.'},401);
 if(!packageEnabled(env))return packageReply({error:'Supabase Free não configurado. Preserve o pacote no Windows.'},503);
 try{return packageReply(await fn(env,post?await packageBody(request):null,storage?{storage:campaignStorage(env)}:{}));}
 catch(error){return packageFailure(error);}
}
export async function packageAdmin(context,fn,{write=false,storage=false,raw=false}={}){
 const {env,request,params}=context;
 if(!onPackagePreview(request))return packageReply({error:'Disponível somente no Preview.'},404);
 if(write&&request.headers.get('Origin')!==PACKAGE_PREVIEW)return packageReply({error:'Origem inválida.'},403);
 if(!packageEnabled(env))return write||raw?packageReply({error:'Fila ainda não configurada.'},503):packageReply({enabled:false,items:[]});
 try{
  const data=await fn(env,params?.id,write?await packageBody(request):null,storage?{storage:campaignStorage(env)}:{});
  return raw?data:packageReply(data);
 }catch(error){return packageFailure(error);}
}
