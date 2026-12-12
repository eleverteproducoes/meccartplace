import { catalogDecisionKinds, executiveApproved, executiveSchema } from './executive.js';
import { readSite } from './site.js';
import { officialSnapshot, recentProductDemand, verifiedOffers } from './agent-policy.js';
import { state } from './automation.js';

export const requiresReview = `(
 (status='awaiting_review' AND kind IN ('campaign_draft','social_reply','social_creative'))
 OR (status IN ('awaiting_review','approved') AND kind IN ${catalogDecisionKinds} AND ${executiveApproved})
)`;

export async function inspectVisibleOffers(db,site,now,monitor) {
 const checks=await verifiedOffers(db,site,now,monitor);
 const verified=new Map(checks.map(check=>[check.product.id,check]));
 const official=officialSnapshot(monitor,now);
 return site.products.filter(product=>product.visible).map(product=>{
  const check=verified.get(product.id);
  let reason='';
  if(check?.source==='manual')reason='Preço registrado manualmente. Confirmação pelo monitor pendente.';
  else if(!check){
   if(!monitor.enabled)reason='Monitor desativado.';
   else if(monitor.status==='error')reason='A última consulta do monitor falhou.';
   else if(official[product.id]?.link && official[product.id].link!==product.link)reason='O link verificado difere do link da vitrine.';
   else if(!Object.keys(official).length && monitor.finished && now-monitor.finished>=3600000)reason='Verificação expirada.';
   else reason='Sem confirmação recente para este anúncio.';
  }
  return {
   id:product.id,name:product.name,link:product.link,reason,
   amount:check?.amount??null,checkedAt:check?.checkedAt??null,source:check?.source??null,
   availability:check?.source==='official'?'Disponível na última consulta':'Disponibilidade a confirmar',
  };
 });
}

function group(items,sort) {
 return {total:items.length,items:items.sort(sort).slice(0,10)};
}

export async function dailyQueue(db,now=Date.now(),currentSite) {
 const result={now,offers:null,reviews:null,agents:null};
 async function read(key,get) { try{ result[key]=await get(); }catch{/* Each module reports its own availability. */} }
 await Promise.all([
  read('offers',async()=>{
   const [site,monitor]=await Promise.all([currentSite ?? readSite(db),state(db)]);
   const [offers,counts]=await Promise.all([inspectVisibleOffers(db,site,now,monitor),recentProductDemand(db,now)]);
   return group(offers.filter(item=>item.source!=='official').map(({id,name,reason,source})=>({
    id,name,reason,source,clicks:counts?(counts.get(id)||0):null,
   })),(a,b)=>(b.clicks??0)-(a.clicks??0)||Number(!!a.source)-Number(!!b.source)||a.name.localeCompare(b.name,'pt-BR'));
  }),
  read('reviews',async()=>{
   await db.prepare(executiveSchema).run();
   const {results}=await db.prepare(`SELECT id,title,kind,author_id,created_at FROM ai_proposals
     WHERE ${requiresReview} ORDER BY created_at,id`).all();
   return group(results,(a,b)=>a.created_at-b.created_at||a.id.localeCompare(b.id));
  }),
  read('agents',async()=>{
   const {results}=await db.prepare(`SELECT id,name,status,last_run,last_summary FROM ai_agents
     WHERE enabled=1 AND status IN ('error','blocked')`).all();
   return group(results,(a,b)=>Number(b.status==='blocked')-Number(a.status==='blocked')||a.last_run-b.last_run||a.id.localeCompare(b.id));
  }),
 ]);
 return result;
}
