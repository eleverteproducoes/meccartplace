import { today } from '../assets/finance-model.js';
import { aggregate } from '../assets/marketing-model.js';
import { verifiedOffers } from './agent-policy.js';
import { ensureFinance } from './finance.js';
import { ensureMarketing } from './marketing.js';

const startOfPeriod = day => new Date(Date.parse(day+'T00:00:00Z')-6*86400000).toISOString().slice(0,10);

export async function weeklyOperation(db,site,now=Date.now()) {
 const date=new Date(now), day=today(date), utc=date.toISOString().slice(0,10);
 const start=startOfPeriod(day), utcStart=startOfPeriod(utc);
 const result={start,day,utcStart,utc,finance:null,campaigns:null,offers:null};
 async function load(key,fn){try{result[key]=await fn()}catch{/* Leave unavailable modules distinguishable from zero. */}}
 await Promise.all([
  load('finance',async()=>{
   await ensureFinance(db);
   const {results}=await db.prepare(`SELECT s.campaign_id, e.status,
     SUM(CASE WHEN e.event_date BETWEEN ? AND ? THEN e.amount ELSE 0 END) AS originated,
     SUM(CASE WHEN e.status='received' AND e.cash_date BETWEEN ? AND ? THEN e.amount ELSE 0 END) AS received
    FROM finance_entries e JOIN finance_commission_sources s ON s.entry_id=e.id
    WHERE e.kind='commission' AND e.status IN ('estimated','approved','received')
      AND (e.event_date BETWEEN ? AND ? OR (e.status='received' AND e.cash_date BETWEEN ? AND ?))
    GROUP BY s.campaign_id,e.status`).bind(start,day,start,day,start,day,start,day).all();
   const totals={estimated:0,approved:0,received:0,unattributed:0};
   const byCampaign={};
   for(const row of results){
    if(row.status==='estimated')totals.estimated+=row.originated;
    if(row.status==='approved'||row.status==='received')totals.approved+=row.originated;
    totals.received+=row.received;
    if(row.campaign_id)byCampaign[row.campaign_id]=(byCampaign[row.campaign_id]||0)+row.received;
    else totals.unattributed+=row.received;
   }
   return {...totals,byCampaign};
  }),
  load('campaigns',async()=>{
   await ensureMarketing(db);
   const [campaigns,metrics]=await Promise.all([
    db.prepare('SELECT id,name,channel FROM marketing_campaigns').all(),
    db.prepare(`SELECT m.campaign,m.event,SUM(m.total) AS total FROM marketing_metrics m JOIN marketing_campaigns c ON c.id=m.campaign WHERE m.day BETWEEN ? AND ? AND (m.event='view' OR c.target IN ('catalog',m.event)) GROUP BY m.campaign,m.event`).bind(utcStart,utc).all(),
   ]);
   return aggregate(campaigns.results,metrics.results).items;
  }),
  load('offers',async()=>{
   if(!site)throw Error('Catálogo indisponível');
   const checks=new Map((await verifiedOffers(db,site,now)).map(item=>[item.product.id,item.source]));
   return site.products.filter(p=>p.visible&&checks.get(p.id)!=='official').map(p=>({
    id:p.id,name:p.name,manual:checks.get(p.id)==='manual',
   }));
  }),
 ]);
 return result;
}
