import { packageAdmin, onPackagePreview, packageReply } from '../../../lib/campaign-package-http.js';
import { PackageError, ensureCampaignPackages, campaignEnvironmentIssues } from '../../../lib/campaign-packages.js';

// Same admin authentication, only the Preview and no asset or credential details.
export const onRequestGet=context=>{
 if(!onPackagePreview(context.request))return packageReply({error:'Disponível somente no Preview.'},404);
 const issues=campaignEnvironmentIssues(context.env);
 if(issues.length)return packageReply({enabled:false,issues},503);
 return packageAdmin(context, async(env,_id,_body,{storage})=>{
 await ensureCampaignPackages(env.TRAFFIC_DB);
 let bucket;
 try{bucket=await storage.checkBucket();}
 catch(error){
  throw new PackageError(error.code==='storage_bucket_policy'?
   'O bucket não atende às regras de privacidade, formatos e limite.':
   'Não foi possível autenticar o Preview no bucket configurado.',503);
 }
 return {enabled:true,storage:'connected',bucket,checkedAt:Date.now()};
 },{storage:true});
};
