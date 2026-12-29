import { hasHumanProposalReceipt } from './publication-human.js';
const kinds=['organic_editorial','campaign_draft','social_creative'];
const safe="CASE WHEN json_valid(payload_json) THEN payload_json ELSE '{}' END";
const productSQL="json_extract("+safe+",'$.productId')";
const campaignSQL="json_extract("+safe+",'$.campaignId')";
const idRx=/^c-[a-f0-9]{24}$/;
const dayRx=/^\d{4}-\d\d-\d\d$/;
export function reviewPayload(row){
 try{const p=JSON.parse(row?.payload_json||'null');return p&&typeof p==='object'&&!Array.isArray(p)?p:null;}catch{return null;}
}
export function publicationLane(row){
 const p=reviewPayload(row);
 if(!p||typeof p.productId!=='string'||!p.productId)return '';
 if(row.kind==='organic_editorial')return 'editorial|'+p.productId;
 if(row.kind==='campaign_draft'&&dayRx.test(p.day||''))return 'oferta|'+p.productId+'|'+p.day;
 if(row.kind==='social_creative'&&idRx.test(p.campaignId||'')){
  const prefix='story-reel-'+p.campaignId;
  if(row.id===prefix)return 'criativo|'+p.campaignId;
  const suffix=row.id.startsWith(prefix+'-')?row.id.slice(prefix.length+1):'';
  if(/^[a-f0-9-]{36}$/.test(suffix))return 'criativo|'+p.campaignId+'|'+suffix;
 }
 return '';
}
export async function reviewCampaignId(row){
 if(row.kind==='organic_editorial'&&/^og-[a-f0-9]{32}$/.test(row.id))return 'c-'+row.id.slice(3,27);
 if(row.kind==='social_creative'&&publicationLane(row))return reviewPayload(row).campaignId;
 if(row.kind==='campaign_draft'&&publicationLane(row)){
  const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode('marketing-review:'+row.id));
  return 'c-'+[...new Uint8Array(digest).slice(0,12)].map(x=>x.toString(16).padStart(2,'0')).join('');
 }
 return '';
}
export function choosePublicationRows(rows){
 const ordered=[...rows].sort((a,b)=>b.created_at-a.created_at||
  (a.id===b.id?0:a.id<b.id?1:-1));
 const lane=new Map();
 for(const row of ordered){
  if(!kinds.includes(row.kind))continue;
  const key=publicationLane(row);
  if(!key)continue;
  const current=lane.get(key);
  // An exact duplicate awaiting review is not a new version of the material.
  if(!current || (current.exact_key&&row.exact_key===current.exact_key&&
   ['approved','awaiting_review'].includes(current.status)&&['applied','reviewed','rejected','archived','vetoed'].includes(row.status)))lane.set(key,row);
 }
 return [...lane.values()].sort((a,b)=>b.created_at-a.created_at||b.id.localeCompare(a.id));
}
export async function latestPublicationReview(db,row){
 const p=reviewPayload(row),lane=publicationLane(row);
 if(!lane)return null;
 const byCampaign=row.kind==='social_creative';
 const expr=byCampaign?campaignSQL:productSQL;
 const key=byCampaign?p.campaignId:p.productId;
 const table=await db.prepare("SELECT 1 AS present FROM sqlite_master WHERE type='table' AND name='review_exact_index'").first();
 const {results}=await db.prepare(`SELECT p.*${table?',i.exact_key':''} FROM ai_proposals p
 ${table?'LEFT JOIN review_exact_index i ON i.proposal_id=p.id':''} WHERE p.kind=? AND ${expr}=? ORDER BY p.created_at DESC,p.id DESC`)
 .bind(row.kind,key).all();
 return choosePublicationRows(results||[]).find(x=>publicationLane(x)===lane)||null;
}
export const samePublicationReview=(a,b)=>Boolean(a&&b&&a.id===b.id&&a.created_at===b.created_at&&
 a.status===b.status&&a.title===b.title&&a.payload_json===b.payload_json);

export async function campaignReviewPermits(db,id,productId,caption,{requireHuman=false}={}){
 // Existing campaigns that were created manually do not gain or lose an approval here.
 if(!idRx.test(id)||!productId)return true;
 const exists=await db.prepare("SELECT 1 AS present FROM sqlite_master WHERE type='table' AND name='ai_proposals'").first();
 if(!exists)return true;
 const {results}=await db.prepare(`SELECT * FROM ai_proposals WHERE kind IN ('organic_editorial','campaign_draft')
  AND ${productSQL}=? ORDER BY created_at DESC,id DESC`).bind(productId).all();
 for(const row of results||[]){
  if(await reviewCampaignId(row)!==id)continue;
  const latest=await latestPublicationReview(db,row);
  return latest?.status==='applied'&&samePublicationReview(latest,row)&&
   (caption===undefined||reviewPayload(row).caption===caption)&&(!requireHuman||await hasHumanProposalReceipt(db,row));
 }
 return true;
}

export async function campaignCreativeReviewPermits(db,id,productId,{requireHuman=false}={}){
 if(!idRx.test(id)||!productId)return true;
 const exists=await db.prepare("SELECT 1 AS present FROM sqlite_master WHERE type='table' AND name='ai_proposals'").first();
 if(!exists)return true;
 const baseline=await db.prepare("SELECT * FROM ai_proposals WHERE id=? AND kind='social_creative'").bind('story-reel-'+id).first();
 if(!baseline)return true;
 return baseline.status==='reviewed'&&reviewPayload(baseline)?.productId===productId&&
  samePublicationReview(baseline,await latestPublicationReview(db,baseline))&&(!requireHuman||await hasHumanProposalReceipt(db,baseline));
}
