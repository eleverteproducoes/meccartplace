import { PREVIEW_ORIGIN, PRODUCTION_ORIGIN } from './human-publication-policy.js';
export const jarvisApiPaths = new Set(['/api/jarvis/enqueue','/api/jarvis/status','/api/jarvis/next','/api/jarvis/complete']);
export const jarvisAdminPaths = new Set(['/admin/jarvis/enqueue','/admin/jarvis/status']);
export const jarvisRoutePath=path=>jarvisApiPaths.has(path)||jarvisAdminPaths.has(path);
export const jarvisPilotWindowMs=15*60000;
const pilotUUID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const canonicalPilotId=id=>typeof id==='string'&&id.length===36&&pilotUUID.test(id);
const legacyUnrestricted=env=>(env?.JARVIS_PILOT_RESTRICTED===undefined||env.JARVIS_PILOT_RESTRICTED==='0')&&(env?.JARVIS_PILOT_TASK_ID===undefined||env.JARVIS_PILOT_TASK_ID==='');
const encoder=new TextEncoder();
function validSecret(token){return typeof token==='string'&&token.length>=32&&token.length<=256&&!/[^A-Za-z0-9_-]/.test(token)&&new Set(token).size>=12;}
function distinctPilotSecret(env){
 const token=env?.JARVIS_TOKEN;
 return validSecret(token)&&token!==env.JARVIS_PILOT_TASK_ID&&typeof env?.ADMIN_PASSWORD==='string'&&env.ADMIN_PASSWORD.length>=32&&
  !['ADMIN_PASSWORD','MECCARTPLACE_PREFLIGHT_TOKEN','CLOUDFLARE_API_TOKEN','OPENAI_API_KEY','ANTHROPIC_API_KEY','SYNC_KEY','PRICE_SYNC_KEY','SYNC_PRICE_KEY'].some(key=>typeof env[key]==='string'&&env[key]===token);
}
export function validPilotScope(scope,now=Date.now()){
 return scope?.mode==='pilot'&&canonicalPilotId(scope.id)&&Number.isSafeInteger(scope.expiresAt)&&Number.isSafeInteger(now)&&now>0&&scope.expiresAt>now&&scope.expiresAt-now<=jarvisPilotWindowMs;
}
// Per-request access mode, not a global ON switch. An expired or malformed
// narrow pilot never falls through to legacy. A pilot cannot run on aliases,
// local dev, production or an unreviewed route.
export function jarvisAccess(env,request,now=Date.now()){
 try{
  const uri=new URL(typeof request==='string'?request:request.url);
  if(!jarvisRoutePath(uri.pathname)||uri.origin===PRODUCTION_ORIGIN||env?.MELI_OAUTH_ORIGIN===PRODUCTION_ORIGIN)return null;
  const master=env?.JARVIS_ENABLED;
  if(master==='1'){
   // Existing ON-without-deadline /next restriction remains compatible;
   // never open other worker/admin routes under that restricted setup.
   if(env.JARVIS_PILOT_EXPIRES_AT!==undefined||!legacyUnrestricted(env)&&uri.pathname!=='/api/jarvis/next')return null;
   const allowed=uri.origin===PREVIEW_ORIGIN?(!env.MELI_OAUTH_ORIGIN||env.MELI_OAUTH_ORIGIN===PREVIEW_ORIGIN):
    env.JARVIS_LOCAL_DEV==='1'&&['http:','https:'].includes(uri.protocol)&&['localhost','127.0.0.1','[::1]'].includes(uri.hostname);
   return allowed?{mode:'legacy'}:null;
  }
  if(master!==undefined&&master!=='0'||uri.origin!==PREVIEW_ORIGIN||
     env?.MELI_OAUTH_ORIGIN!==undefined&&env.MELI_OAUTH_ORIGIN!==''&&env.MELI_OAUTH_ORIGIN!==PREVIEW_ORIGIN||
     env?.JARVIS_LOCAL_DEV!==undefined&&env.JARVIS_LOCAL_DEV!=='0'||env?.JARVIS_PILOT_RESTRICTED!=='1'||
     !distinctPilotSecret(env))return null;
  const raw=env.JARVIS_PILOT_EXPIRES_AT;
  if(typeof raw!=='string'||raw.length!==13||!/^[1-9][0-9]{12}$/.test(raw))return null;
  const scope={mode:'pilot',id:env.JARVIS_PILOT_TASK_ID,expiresAt:Number(raw)};
  return String(scope.expiresAt)===raw&&validPilotScope(scope,now)?scope:null;
 }catch{return null;}
}
export function jarvisEnabled(env,request){return jarvisAccess(env,request)!==null;}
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
