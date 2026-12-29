import { PREVIEW_ORIGIN, PRODUCTION_ORIGIN } from './human-publication-policy.js';
export const jarvisApiPaths = new Set(['/api/jarvis/enqueue','/api/jarvis/status','/api/jarvis/next','/api/jarvis/complete']);
export const jarvisAdminPaths = new Set(['/admin/jarvis/enqueue','/admin/jarvis/status']);
export const jarvisRoutePath=path=>jarvisApiPaths.has(path)||jarvisAdminPaths.has(path);
export function jarvisEnabled(env,request){
 if(env?.JARVIS_ENABLED!=='1'||env.MELI_OAUTH_ORIGIN===PRODUCTION_ORIGIN)return false;
 try{
  const uri=new URL(typeof request==='string'?request:request.url);
  if(uri.origin===PRODUCTION_ORIGIN)return false;
  if(uri.origin===PREVIEW_ORIGIN)return !env.MELI_OAUTH_ORIGIN||env.MELI_OAUTH_ORIGIN===PREVIEW_ORIGIN;
  return env.JARVIS_LOCAL_DEV==='1'&&['http:','https:'].includes(uri.protocol)&&['localhost','127.0.0.1','[::1]'].includes(uri.hostname);
 }catch{return false;}
}
const encoder=new TextEncoder();
function validSecret(token){return typeof token==='string'&&/^[A-Za-z0-9_-]{32,256}$/.test(token)&&new Set(token).size>=12;}
export async function jarvisWorkerAuthorized(env,request){
 const secret=env?.JARVIS_TOKEN,header=request.headers.get('Authorization')||'';
 if(!validSecret(secret)||header.length>263||!header.startsWith('Bearer '))return false;
 const presented=header.slice(7);if(!validSecret(presented))return false;
 // Compare fixed-size SHA-256 digests without a content-dependent early exit.
 const [expected,actual]=await Promise.all([secret,presented].map(v=>crypto.subtle.digest('SHA-256',encoder.encode(v))));
 const a=new Uint8Array(expected),b=new Uint8Array(actual);let mismatch=0;
 for(let i=0;i<a.length;i++)mismatch|=a[i]^b[i];
 return mismatch===0;
}
