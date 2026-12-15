import { campaignEnvironmentIssues, listPackageOffers } from '../../../lib/campaign-packages.js';
import { authorizedPackageSync, onPackagePreview, packageReply, packageSync } from '../../../lib/campaign-package-http.js';
import { campaignStorage } from '../../../lib/campaign-package-storage.js';

export const onRequestGet=async context=>{
 const {request,env}=context;
 const parameters=new URL(request.url).searchParams;
 if(parameters.get('storage')!=='check'){
  return packageSync(context,async env=>({offers:await listPackageOffers(env)}));
 }
 if(!onPackagePreview(request))return packageReply({error:'Disponível somente no Preview.'},404);
 if(!await authorizedPackageSync(env,request))return packageReply({error:'Não autorizado.'},401);
 const issues=campaignEnvironmentIssues(env);
 if(issues.length)return packageReply({enabled:false,issues},503);
 const expectedProject=parameters.get('project');
 if(expectedProject&&!/^[a-z0-9]{20}$/.test(expectedProject))return packageReply({error:'Referência de projeto inválida.'},400);
 if(expectedProject&&new URL(env.SUPABASE_URL.trim()).hostname!==expectedProject+'.supabase.co'){
  return packageReply({enabled:false,storage:'project_mismatch'},503);
 }
 try{
  const bucket=await campaignStorage(env).checkBucket();
  return packageReply({enabled:true,storage:'connected',bucket});
 }catch(error){
  const reason=error.code==='storage_bucket_policy'?'bucket_policy':
   error.code==='storage_network'?'network_or_timeout':
   error.code==='storage_bucket_unreachable'?'provider_response':'unavailable';
  const upstreamStatus=error.upstreamStatus;
  return packageReply({enabled:false,storage:reason,
   ...(Number.isSafeInteger(upstreamStatus)&&upstreamStatus>=300&&upstreamStatus<=599?{upstreamStatus}:{}),
   ...(['timeout','runtime_invocation','dns','tls','runtime_internal','request_failed'].includes(error.networkReason)?{networkReason:error.networkReason}:{})},503);
 }
};
