import {captureMutationCount,changedCountSQL,clearMutationCount} from './transaction-invariants.js';
import { humanDecisionActorFor } from '../functions/admin/_middleware.js';
import { humanPublicationRequired } from './human-publication-policy.js';
import { hasHumanCreativeReceipt,humanReceiptGuard } from './publication-human.js';
import {publicationActionStatement,exactPublicationAction,requirePublicationActionSchema,publicationActionInvariant} from './publication-action-receipts.js';
import {ensureCreativePublications} from './creative-fatigue.js';
import { ensurePublicationTimeline } from './publication-timeline.js';
import { guardedCreative, LINK_GUARD_PREVIEW } from './affiliate-link-guard.js';
import { approvedCreative, updateCreativeStatus } from './ai-team.js';
import { campaignLink } from '../assets/marketing-model.js';
import { MEDIA_PATH, ensureMedia } from './media.js';
import { ensureMarketing } from './marketing.js';
import { readSite,hydrateSite } from './site.js';
import {initialSite} from './defaults.js';

const destinations = {
  instagram: 'https://www.instagram.com/',
  facebook: 'https://business.facebook.com/',
  whatsapp: 'https://web.whatsapp.com/',
};

export async function publicationHandoff(db, id, version, origin) {
  const row = await approvedCreative(db, id, version);
  if (!row?.price_label || !row.price_verified_at || humanPublicationRequired({},origin)&&!await hasHumanCreativeReceipt(db,row)) return null;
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
    ...(origin===LINK_GUARD_PREVIEW?{listing:guarded?.listing||''}:{}),
    destination:destinations[channel], videoEditor:Boolean(row.reelScript.videoPlan), tracked:!guarded && campaign?.status === 'active',
  };
}

export async function recordManualPublication(db, id, version, origin,{data,request,human=humanPublicationRequired({},origin)}={}) {
  if(human&&(!humanDecisionActorFor(data,request,db)||request.method!=='POST'||new URL(request.url).pathname!=='/admin/publication-handoff'))return false;
  const packet = await publicationHandoff(db,id,version,origin);
  if (!packet) return false;
  if(origin!==LINK_GUARD_PREVIEW){
    if(packet.status==='published')return true;
    return updateCreativeStatus(db,id,'published',version,{human,data,request});
  }
  await requirePublicationActionSchema(db);
  await Promise.all([ensurePublicationTimeline(db),ensureCreativePublications(db)]);
  const row=await approvedCreative(db,id,version);
  if(!row||row.caption!==packet.caption||!await hasHumanCreativeReceipt(db,row))return false;
  const campaign=await db.prepare('SELECT * FROM marketing_campaigns WHERE id=?').bind(row.campaign_id).first();
  const guard=await guardedCreative(db,row);
  if(!guard||guard.url!==packet.shareUrl||guard.listing!==packet.listing||packet.channel!==(campaign?.channel||'instagram'))return false;
  const scope=guard.partner==='shopee'?'shopee':'catalog',key=scope==='shopee'?row.campaign_id:row.product_id;
  const proof=await db.prepare('SELECT * FROM affiliate_release_links WHERE scope=? AND key=?').bind(scope,key).first();
  if(!proof||proof.link!==packet.shareUrl||proof.listing!==packet.listing)return false;
  const base=await db.prepare('SELECT revision,content FROM site_versions ORDER BY revision DESC LIMIT 1').first();
  const site=base?hydrateSite(base.revision,JSON.parse(base.content)):initialSite;
  if(!site.products.some(p=>p.id===row.product_id&&p.visible&&JSON.stringify([p.name,p.category,p.description,p.link])===proof.snapshot))return false;
  const now=Date.now(),actionPacket={id,version,campaign:row.campaign_id||'',channel:packet.channel,caption:packet.caption,url:packet.shareUrl,listing:packet.listing};
  const exactReceipt=async()=>{
    const sent=await db.prepare(`SELECT p.published_at FROM creative_publications p
      JOIN publication_timeline_sent s ON s.proposal_id=p.creative_id AND s.seat=CAST(p.version AS TEXT) AND s.recorded_at=p.published_at
      WHERE p.creative_id=? AND p.version=? AND s.caption=? AND s.affiliate_url=? AND s.channel=?`)
      .bind(id,version,packet.caption,packet.shareUrl,packet.channel).first();
    const audit=sent&&await exactPublicationAction(db,'manual_studio',actionPacket);
    return Boolean(audit&&audit.recorded_at===sent.published_at);
  };
  if(row.status==='published')return exactReceipt();
  const receipt=await humanReceiptGuard('creative',row);
  const campaignGuard=campaign?'EXISTS(SELECT 1 FROM marketing_campaigns WHERE id=? AND version=? AND status=? AND channel=? AND target=? AND caption=?)':'NOT EXISTS(SELECT 1 FROM marketing_campaigns WHERE id=?)';
  const campaignArgs=campaign?[campaign.id,campaign.version,campaign.status,campaign.channel,campaign.target,campaign.caption]:[row.campaign_id];
  const auth={data,request,now};
  const operation=crypto.randomUUID(),changed=changedCountSQL(operation),materialized={sql:changed.sql+'=1',args:changed.args};
  const audit=await publicationActionStatement(db,'manual_studio',actionPacket,auth);
  const invariant=await publicationActionInvariant(db,'manual_studio',actionPacket,auth,operation,
    materialized,
    {sql:`EXISTS(SELECT 1 FROM ai_creatives WHERE id=? AND updated_at=? AND status='published') AND EXISTS(SELECT 1 FROM creative_publications p JOIN publication_timeline_sent s ON s.proposal_id=p.creative_id AND s.seat=CAST(p.version AS TEXT) AND s.recorded_at=p.published_at
     WHERE p.creative_id=? AND p.version=? AND p.published_at=? AND s.caption=? AND s.affiliate_url=? AND s.channel=?)`,args:[id,version,id,version,now,packet.caption,packet.shareUrl,packet.channel]});
  // The status transition, legacy publication record, timeline and immutable
  // person/version/channel receipt either ALL commit or ALL roll back.
  try{await db.batch([
    db.prepare(`UPDATE ai_creatives SET status='published' WHERE id=? AND updated_at=? AND status='approved'
      AND EXISTS(SELECT 1 FROM ai_creative_approvals WHERE creative_id=ai_creatives.id AND version=ai_creatives.updated_at)
      AND NOT EXISTS(SELECT 1 FROM publication_timeline_sent WHERE proposal_id=? AND seat=?)
      AND ${campaignGuard}
      AND COALESCE((SELECT MAX(revision) FROM site_versions),0)=? AND (SELECT content FROM site_versions ORDER BY revision DESC LIMIT 1) IS ?
      AND EXISTS(SELECT 1 FROM affiliate_release_links WHERE scope=? AND key=? AND snapshot=? AND link=? AND listing=? AND verified_at=?)${receipt.sql}`)
      .bind(id,version,id,String(version),...campaignArgs,base?.revision??0,base?.content??null,proof.scope,proof.key,proof.snapshot,proof.link,proof.listing,proof.verified_at,...receipt.args),
    captureMutationCount(db,operation),
    db.prepare(`INSERT INTO creative_publications(creative_id,version,published_at) SELECT ?,?,? WHERE ${materialized.sql}
      ON CONFLICT(creative_id) DO UPDATE SET version=excluded.version,published_at=excluded.published_at`).bind(id,version,now,...materialized.args),
    db.prepare(`INSERT INTO publication_timeline_sent(proposal_id,seat,recorded_at,caption,affiliate_url,channel)
      SELECT ?,?,?,?,?,? WHERE changes()=1`).bind(id,String(version),now,packet.caption,packet.shareUrl,packet.channel),
    audit,invariant,clearMutationCount(db,operation)
  ]);}catch(error){if(await exactReceipt())return true;throw error;}
  return exactReceipt();
}
