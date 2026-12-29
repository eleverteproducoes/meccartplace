import { tickKnowledge } from '../lib/agent-knowledge.js';
import { tickRoleRadar } from '../lib/agent-radars.js';
import { enabled as marketRadarEnabled, tickMarketRadar } from '../lib/market-radar.js';
import { flushEditorialWaitlist } from '../lib/organic-editorial.js';
import { tickAutomaticVitrine } from '../lib/automatic-publication.js';
import { ensureCampaignPace } from '../lib/campaign-pace.js';
import { ensureBrandSelection } from '../lib/brand-selection.js';
import { ensurePublicationTimeline } from '../lib/publication-timeline.js';
import { REVIEW_PREVIEW } from '../lib/review-dedupe.js';
import { tickShopeeLinks } from '../lib/shopee-links.js';
import { runInstagramAssist } from '../lib/instagram-inbox.js';
import {scheduledErp} from '../lib/erp-orchestrator.js';
import { tick } from '../lib/jobs.js';
import { ensureTeam, stageOrganicEditorial } from '../lib/ai-team.js';
import { tickTeam } from '../lib/ai-team.js';
import { drainSiteReleaseOutbox } from '../lib/post-publication-executor.js';

export default {
 async scheduled(event, env, ctx) {
  ctx.waitUntil(tick(env));
  if(env.MELI_OAUTH_ORIGIN===REVIEW_PREVIEW&&env.REVIEW_DEDUP_PREVIEW==='1')
   ctx.waitUntil(drainSiteReleaseOutbox(env).catch(()=>console.warn('SITE_RELEASE_OUTBOX_UNAVAILABLE')));
  if(marketRadarEnabled(env)){
   ctx.waitUntil(tickMarketRadar(env).catch(()=>console.warn('MARKET_RADAR_UNAVAILABLE')));
   ctx.waitUntil(tickRoleRadar(env).catch(()=>console.warn('ROLE_RADARS_UNAVAILABLE')));
   ctx.waitUntil(tickKnowledge(env).catch(()=>console.warn('AGENT_KNOWLEDGE_UNAVAILABLE')));
  }
  if(env.SHOPEE_LINKS_PREVIEW==="1")ctx.waitUntil(tickShopeeLinks(env));
  if(env.ERP_SCHEDULED==="1")ctx.waitUntil(scheduledErp(env));
  if (env.AI_TEAM_SCHEDULED === '1') {
   const preview=env.REVIEW_DEDUP_PREVIEW==='1'&&env.MELI_OAUTH_ORIGIN===REVIEW_PREVIEW;
   const limits=preview?ensureCampaignPace(env.TRAFFIC_DB):Promise.resolve();
   const history=preview
    ?ensureTeam(env.TRAFFIC_DB).then(()=>Promise.all([ensurePublicationTimeline(env.TRAFFIC_DB),ensureBrandSelection(env.TRAFFIC_DB)])).catch(()=>console.warn('PUBLICATION_TIMELINE_INIT_UNAVAILABLE'))
    :Promise.resolve();
   if(env.ORGANIC_EDITORIAL_PREVIEW==='1')ctx.waitUntil(Promise.all([history,limits]).then(()=>stageOrganicEditorial(env)));
   ctx.waitUntil(Promise.all([history,limits]).then(()=>tickTeam(env)));
   if(preview&&env.ORGANIC_EDITORIAL_PREVIEW==='1')ctx.waitUntil(Promise.all([history,limits]).then(()=>flushEditorialWaitlist(env.TRAFFIC_DB)));
   if(preview&&env.AUTOMATIC_VITRINE_PREVIEW==='1')ctx.waitUntil(Promise.all([history,limits]).then(()=>tickAutomaticVitrine(env.TRAFFIC_DB)));
   ctx.waitUntil(runInstagramAssist(env));
  }
 },
};
