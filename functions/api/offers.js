import { readSite } from '../../lib/site.js';
import { storeVerdicts } from '../../lib/store-verdicts.js';
import { state } from '../../lib/automation.js';
import { officialSnapshot } from '../../lib/agent-policy.js';

const headers={'Cache-Control':'no-store'};

export async function onRequestGet({env}) {
 try {
  const monitor=await state(env.TRAFFIC_DB);
  const offers=Object.fromEntries(Object.entries(officialSnapshot(monitor))
   .map(([id,offer])=>[id,{...offer,checkedAt:monitor.finished}]));
  let verdicts={};
  try {
    const site=await readSite(env.TRAFFIC_DB);
    verdicts=await storeVerdicts(env.TRAFFIC_DB,site.products,offers,Date.now());
  } catch { console.warn('STORE_VERDICTS_UNAVAILABLE'); }
  return Response.json({offers,verdicts},{headers});
 } catch {
  return Response.json({offers:{}},{headers});
 }
}
