import { LINK_GUARD_PREVIEW } from '../../lib/affiliate-link-guard.js';
import { reviewKey } from '../../assets/editorial-paths.js';
import { socialReviewPreview } from '../../lib/social-review-preview.js';
const json=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store'}});
export async function onRequestGet({request,env}){
 const u=new URL(request.url);
 if(u.origin!==LINK_GUARD_PREVIEW)return json({state:'missing'},404);
 const id=reviewKey(u.searchParams.get('revisao')),version=u.searchParams.get('versao')||'';
 if(!id||(version&&!/^[a-f0-9]{64}$/.test(version)))return json({state:'missing'},400);
 try{
  const result=await socialReviewPreview(env.TRAFFIC_DB,id,version);
  return json(result,result.state==='current'?200:result.state==='missing'?404:409);
 }catch{return json({state:'unavailable'},503);}
}
