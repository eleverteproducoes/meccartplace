import { runInstagramAssist } from '../lib/instagram-inbox.js';
import {scheduledErp} from '../lib/erp-orchestrator.js';
import { tick } from '../lib/jobs.js';
import { tickTeam } from '../lib/ai-team.js';

export default {
 async scheduled(event, env, ctx) {
  ctx.waitUntil(tick(env));
  if(env.ERP_SCHEDULED==="1")ctx.waitUntil(scheduledErp(env));
  if (env.AI_TEAM_SCHEDULED === '1') {
   ctx.waitUntil(tickTeam(env));
   ctx.waitUntil(runInstagramAssist(env));
  }
 },
};
