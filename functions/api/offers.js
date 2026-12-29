import { readSite } from '../../lib/site.js';
import { storeVerdicts } from '../../lib/store-verdicts.js';
import {readRadarMap} from '../../lib/radar.js';
import { state } from '../../lib/automation.js';
import { humanPublicationRequired } from '../../lib/human-publication-policy.js';
import { receiptBoundOfficialOffers,currentOfficialIdentityOffers } from '../../lib/price-publication-receipts.js';
import { officialSnapshot } from '../../lib/agent-policy.js';

const headers={'Cache-Control':'no-store'};

export async function onRequestGet({env,request}) {
 try {
  const monitor=await state(env.TRAFFIC_DB).catch(()=>null);
  const observed=Object.fromEntries(Object.entries(monitor?officialSnapshot(monitor):{})
   .map(([id,offer])=>[id,{...offer,checkedAt:monitor.finished}]));
  const protectedPreview=humanPublicationRequired(env,request);
  let offers=protectedPreview?{}:observed,verdicts={},radar=null,observedForComparison=protectedPreview?{}:observed;
  try {
    const site=await readSite(env.TRAFFIC_DB);
    const now=Date.now();
    if(protectedPreview){
      offers=await receiptBoundOfficialOffers(env.TRAFFIC_DB,observed,site.products,now).catch(()=>({}));
      observedForComparison=await currentOfficialIdentityOffers(env.TRAFFIC_DB,observed,site.products,now).catch(()=>({}));
    }
    radar=await readRadarMap(env.TRAFFIC_DB,site.products,now,{receiptRequired:protectedPreview}).catch(()=>null);
    // Fresh monitor changes invalidate a prior approved manual recommendation,
    // even if the new observation is still pending.
    verdicts=await storeVerdicts(env.TRAFFIC_DB,site.products,observedForComparison,now,{receiptRequired:protectedPreview});
  } catch { console.warn('STORE_VERDICTS_UNAVAILABLE'); }
  for(const [id,r] of Object.entries(radar||{})){
   const live=observedForComparison[id];
   if(live&&live.link===r.link&&Math.round(live.price*100)!==r.amount)r.changed=true;
   if(r.available===false||r.changed){
    if(r.available===false)delete offers[id];
    verdicts[id]={kind:'pending',link:r.link,reason:r.changed?'Preço alterado. Aguarde nova avaliação.':'Disponibilidade em revisão.'};
   }
  }
  return Response.json({offers,verdicts,radar},{headers});
 } catch {
  return Response.json({offers:{}},{headers});
 }
}
