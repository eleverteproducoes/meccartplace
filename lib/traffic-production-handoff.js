// Narrow production WhatsApp resolver. SQL reads only; no runtime schema or proposal writes.
import { releaseLinkDecision, compatibleReleaseText } from './affiliate-link-guard.js';
import { campaignReviewPermits, campaignCreativeReviewPermits } from './review-publication-choice.js';
import { selectionHolds } from './brand-selection.js';
import { mayaArtStillValid } from './maya-learning.js';
import { officialSnapshot } from './agent-policy.js';
import { releaseClaims, evaluateReleaseFacts, creativeFactSegments } from './release-facts.js';
import { MAX_CENTS } from '../assets/finance-model.js';
import { MEDIA_PATH } from './media.js';
import { hydrateSite } from './site.js';

const channels=new Set(['instagram','facebook','whatsapp']);
const catalogOrigin='https://meccartplace.pages.dev';
const validId=id=>typeof id==='string'&&/^cr-[a-z0-9-]{1,100}$/.test(id);
export async function productionWhatsappHandoff(db,id,version,origin,{now=Date.now()}={}){
 if(origin!==catalogOrigin||!validId(id)||!Number.isSafeInteger(version)||version<=0||!db)return null;
 // An entirely missing schema is not healed by a public click. Both the admin
 // copy action and redirect recheck the same version and exact catalog proof.
 const installed=await db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='affiliate_release_links'").first();
 if(!installed)return null;
 const current=await db.prepare('SELECT revision,content FROM site_versions ORDER BY revision DESC LIMIT 1').first();
 if(!current)return null;
 const site=hydrateSite(current.revision,JSON.parse(current.content));
 const row=await db.prepare("SELECT c.* FROM ai_creatives c JOIN ai_creative_approvals a ON a.creative_id=c.id AND a.version=c.updated_at WHERE c.id=? AND c.updated_at=? AND c.status IN ('approved','published')")
 .bind(id,version).first();
 if(!row?.price_label||!row.price_verified_at||row.price_verified_at>now)return null;
 row.reelScript=JSON.parse(row.reel_script_json||'{}');
 const product=site.products.find(p=>p.id===row.product_id&&p.visible&&p.link===row.reelScript.affiliateLink);
 if(!product||(await selectionHolds(db,[product])).has(product.id))return null;
 const proof=await db.prepare("SELECT * FROM affiliate_release_links WHERE scope='catalog' AND key=?").bind(product.id).first();
 const destination=releaseLinkDecision(product,null,proof,now);
 if(!destination.url||destination.url!==row.reelScript.affiliateLink||!compatibleReleaseText(row.caption,destination))return null;
 const campaign=row.campaign_id?await db.prepare("SELECT * FROM marketing_campaigns WHERE id=?").bind(row.campaign_id).first():null;
 if(row.campaign_id){
  if(!campaign||campaign.target!==product.id||!channels.has(campaign.channel)||!['planned','active'].includes(campaign.status))return null;
  if(!await campaignReviewPermits(db,campaign.id,product.id,campaign.caption)||!await campaignCreativeReviewPermits(db,campaign.id,product.id))return null;
  // Production migration does not promote the experimental Shopee release lane.
  const shopee=await db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='shopee_link_jobs'").first();
  if(shopee&&await db.prepare("SELECT 1 FROM shopee_link_jobs WHERE campaign_id=?").bind(campaign.id).first())return null;
 }
 const paths=[...new Set(row.reelScript.videoPlan?.scenes?.map(scene=>scene.image)||[row.image_url])];
 const images=[product.image,...(product.images||[])];
 if(!paths.length||paths.some(path=>!MEDIA_PATH.test(path)||!images.includes(path))||!/afiliad/i.test(row.caption))return null;
 const media=await db.prepare('SELECT COUNT(*) AS total FROM media_library WHERE id IN (SELECT value FROM json_each(?))')
 .bind(JSON.stringify(paths.map(path=>path.slice(7,-5)))).first();
 if(media?.total!==paths.length)return null;
 if(row.reelScript.mayaArt?.kind==='photo'&&!await mayaArtStillValid(db,product,row.reelScript.mayaArt,{listing:proof.listing}))return null;
 const monitor=await db.prepare("SELECT offers,finished,enabled,status FROM automation_state WHERE id=1").first();
 const listed=officialSnapshot(monitor,now)?.[product.id],amount=Math.round(Number(listed?.price)*100);
 if(listed?.link!==destination.url||!Number.isSafeInteger(amount)||amount<1||amount>MAX_CENTS||monitor.finished<row.price_verified_at)return null;
 const label=(amount/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
 if(row.price_label!==label)return null;
 const disputed=await db.prepare("SELECT 1 FROM offer_reference_checks WHERE product_id=? AND reference_url=? AND result IN ('changed','gone','unavailable') AND checked_at BETWEEN ? AND ? LIMIT 1")
 .bind(product.id,destination.url,monitor.finished,now).first();
 if(disputed)return null;
 const facts=evaluateReleaseFacts(releaseClaims(creativeFactSegments(row)),{source:'official',product,amount,checkedAt:monitor.finished},destination.url,now);
 if(!facts.ok)return null;
 return {id,version,channel:campaign?.channel||'instagram',shareUrl:destination.url,url:destination.url,caption:row.caption,status:row.status,affiliateVerified:true,productId:product.id,campaignId:campaign?.id||''};
}
