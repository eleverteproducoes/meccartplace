import { campaignEnvironmentIssues, listPackageOffers } from '../../../lib/campaign-packages.js';
import { authorizedPackageSync, onPackagePreview, packageReply, packageSync } from '../../../lib/campaign-package-http.js';
import { campaignStorage } from '../../../lib/campaign-package-storage.js';

export const onRequestGet=async context=>{
 const {request,env}=context;
 if(new URL(request.url).searchParams.get('storage')!=='check'){
  return packageSync(context,async env=>({offers:await listPackageOffers(env)}));
 }
 if(!onPackagePreview(request))return packageReply({error:'Disponível somente no Preview.'},404);
 if(!await authorizedPackageSync(env,request))return packageReply({error:'Não autorizado.'},401);
 const issues=campaignEnvironmentIssues(env);
 if(issues.length)return packageReply({enabled:false,issues},503);
 try{
  const bucket=await campaignStorage(env).checkBucket();
  return packageReply({enabled:true,storage:'connected',bucket});
 }catch(error){
  return packageReply({enabled:false,storage:error.code==='storage_bucket_policy'?'bucket_policy':'unavailable'},503);
 }
};
