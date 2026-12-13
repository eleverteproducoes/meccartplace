import { readSite } from '../../lib/site.js';
import { storeVerdicts } from '../../lib/store-verdicts.js';
import {readRadarMap} from '../../lib/radar.js';
import { state } from '../../lib/automation.js';
import { officialSnapshot } from '../../lib/agent-policy.js';

const headers={'Cache-Control':'no-store'};

export async function onRequestGet({env}) {
 try {
  const monitor=await state(env.TRAFFIC_DB).catch(()=>null);
  const offers=Object.fromEntries(Object.entries(monitor?officialSnapshot(monitor):{})
   .map(([id,offer])=>[id,{...offer,checkedAt:monitor.finished}]));
  let verdicts={},radar=null;
  try {
    const site=await readSite(env.TRAFFIC_DB);
    radar=await readRadarMap(env.TRAFFIC_DB,site.products,Date.now()).catch(()=>null);
    verdicts=await storeVerdicts(env.TRAFFIC_DB,site.products,offers,Date.now());
  } catch { console.warn('STORE_VERDICTS_UNAVAILABLE'); }
  for(const [id,r] of Object.entries(radar||{})){
   const live=offers[id];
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
