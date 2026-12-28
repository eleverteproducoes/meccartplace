import { ensurePublicationTimeline } from './publication-timeline.js';
import { guardedCreative, LINK_GUARD_PREVIEW } from './affiliate-link-guard.js';
import { approvedCreative, updateCreativeStatus } from './ai-team.js';
import { campaignLink } from '../assets/marketing-model.js';
import { MEDIA_PATH, ensureMedia } from './media.js';
import { ensureMarketing } from './marketing.js';
import { readSite } from './site.js';

const destinations = {
  instagram: 'https://www.instagram.com/',
  facebook: 'https://business.facebook.com/',
  whatsapp: 'https://web.whatsapp.com/',
};

export async function publicationHandoff(db, id, version, origin,{includeTraffic=false}={}) {
  const row = await approvedCreative(db, id, version);
  if (!row?.price_label || !row.price_verified_at) return null;
  const [site] = await Promise.all([readSite(db), ensureMedia(db), ensureMarketing(db)]);
  const product = site.products.find(p => p.id === row.product_id && p.visible && p.link === row.reelScript.affiliateLink);
  if (!product) return null;
  const pictures = row.reelScript.videoPlan?.scenes?.map(scene => scene.image) || [row.image_url];
  const paths = [...new Set(pictures)];
  const catalogImages = [product.image, ...(product.images || [])];
  if (!paths.length || paths.some(path => !MEDIA_PATH.test(path) || !catalogImages.includes(path))) return null;
  const media = await db.prepare('SELECT COUNT(*) AS total FROM media_library WHERE id IN (SELECT value FROM json_each(?))')
    .bind(JSON.stringify(paths.map(path => path.slice(7,-5)))).first();
  if (media.total !== paths.length || !/afiliad/i.test(row.caption)) return null;
  const campaign = await db.prepare('SELECT * FROM marketing_campaigns WHERE id=?').bind(row.campaign_id).first();
  if (campaign && (campaign.target !== product.id || !Object.hasOwn(destinations,campaign.channel) ||
    !['planned','active'].includes(campaign.status))) return null;
  const channel = campaign?.channel || 'instagram';
  const guarded = origin===LINK_GUARD_PREVIEW?await guardedCreative(db,row):null;
  if(origin===LINK_GUARD_PREVIEW&&!guarded)return null;
  const shareUrl = guarded?.url || (campaign?.status === 'active' ? campaignLink(origin, campaign) : origin + '/#' + encodeURIComponent(product.id));
  return {
    id,version,channel,shareUrl,caption:row.caption,status:row.status,affiliateVerified:Boolean(guarded),
    ...(includeTraffic?{productId:product.id,campaignId:campaign?.id||''}:{}),
    destination:destinations[channel], videoEditor:Boolean(row.reelScript.videoPlan), tracked:!guarded && campaign?.status === 'active',
  };
}

export async function recordManualPublication(db, id, version, origin) {
  const packet = await publicationHandoff(db,id,version,origin);
  if (!packet) return false;
  if (packet.status === 'published') return true;
  if(origin===LINK_GUARD_PREVIEW)await ensurePublicationTimeline(db);
  const changed=await updateCreativeStatus(db,id,'published',version);
  if(changed&&origin===LINK_GUARD_PREVIEW){
   // Use the actual receipt time, and never overwrite prior material on an idempotent retry.
   await db.prepare(`INSERT OR IGNORE INTO publication_timeline_sent(proposal_id,seat,recorded_at,caption,affiliate_url,channel)
    SELECT creative_id,CAST(version AS TEXT),published_at,?,?,? FROM creative_publications WHERE creative_id=? AND version=?`)
   .bind(packet.caption,packet.shareUrl,packet.channel,id,version).run().catch(()=>{});
  }
  return changed;
}
