import {hydrateSite} from './site.js';
import {initialSite} from './defaults.js';
export const visibleQueueScopes=new Set(['active','outside','all']);
export const visibleQueueScope=value=>visibleQueueScopes.has(value)?value:'active';
export const visibleProductIds=site=>JSON.stringify((site?.products||[]).filter(p=>p?.visible===true&&typeof p.id==='string').map(p=>p.id));

// Only proven product-scoped commercial/reference work leaves the primary queue.
// New products, activation candidates, independent text, SEO and unknown/global targets stay in focus.
export const proposalOutsideSQL=(alias='ai_proposals')=>{
 const payload="CASE WHEN json_valid("+alias+".payload_json) THEN "+alias+".payload_json ELSE '{}' END";
 const j=key=>"json_extract("+payload+",'"+key+"')";
 const candidate="("+j('$.changes.visible')+"=1 OR "+j('$.product.visible')+"=1)";
 const kind=alias+'.kind',product=j('$.productId');
 const scoped="("+kind+" IN ('campaign_draft','social_creative','organic_editorial','add_gallery_images') OR ("+kind+"='update_image' AND COALESCE("+j('$.target')+",'') NOT IN ('banner','featuredImage')) OR ("+kind+"='update_product' AND ("+j('$.changes.price')+" IS NOT NULL OR "+j('$.product.price')+" IS NOT NULL)))";
 return "CASE WHEN ("+scoped+") AND NOT COALESCE("+candidate+",0) AND typeof("+product+")='text' AND length("+product+")>0 AND "+product+" NOT IN (SELECT value FROM json_each(?)) THEN 1 ELSE 0 END";
};
export const priceOutsideSQL=(alias='decision_logs')=>"CASE WHEN "+alias+".department='pricing' AND typeof("+alias+".reference_id)='text' AND length("+alias+".reference_id)>0 AND "+alias+".reference_id NOT IN (SELECT value FROM json_each(?)) THEN 1 ELSE 0 END";
export const scopeWhere=(expression,scope)=>scope==='outside'?expression+'=1':scope==='active'?expression+'=0':'1=1';

export async function readPublishedQueueSite(db,{allowRevisionZero=false}={}){
 const row=await db.prepare('SELECT revision, content FROM site_versions ORDER BY revision DESC LIMIT 1').first();
 // A successful empty-table read is the canonical revision-zero site used by the existing ERP.
 // Only the authenticated ERP enables this; Home must not infer default products on a missing snapshot.
 if(!row&&allowRevisionZero)return {revision:0,...initialSite};
 if(!row||!Number.isSafeInteger(row.revision)||row.revision<0||typeof row.content!=='string'||row.content.length>400000)throw Error('Vitrine vigente indisponível.');
 const data=JSON.parse(row.content),seen=new Set();
 if(!Array.isArray(data?.products)||data.products.length>100||!data.fields||typeof data.fields!=='object')throw Error('Vitrine vigente indisponível.');
 for(const p of data.products){if(typeof p?.id!=='string'||!p.id||seen.has(p.id)||typeof p.visible!=='boolean'||typeof p.name!=='string'||typeof p.link!=='string')throw Error('Vitrine vigente indisponível.');seen.add(p.id);}
 return hydrateSite(row.revision,data);
}
