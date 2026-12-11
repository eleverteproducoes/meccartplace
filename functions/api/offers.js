import { state } from '../../lib/automation.js';
import { officialSnapshot } from '../../lib/agent-policy.js';

const headers={'Cache-Control':'no-store'};

export async function onRequestGet({env}) {
 try {
  const monitor=await state(env.TRAFFIC_DB);
  const offers=Object.fromEntries(Object.entries(officialSnapshot(monitor))
   .map(([id,offer])=>[id,{...offer,checkedAt:monitor.finished}]));
  return Response.json({offers},{headers});
 } catch {
  return Response.json({offers:{}},{headers});
 }
}
