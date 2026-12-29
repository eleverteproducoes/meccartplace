import {manualCommercialGuard} from './manual-price-identity.js';
import {exactPriceReceiptSql} from './price-publication-receipts.js';
const day=86400000;
export function radarFor(product,rows,audit,now){
 const list=rows.filter(r=>r.product_id===product.id&&r.affiliate_link===product.link&&r.checked_at<=now&&r.checked_at>now-90*day&&Number.isSafeInteger(r.amount)&&r.amount>0);
 const last=list[0];if(!last)return null;
 const series=list.filter(r=>r.source===last.source);
 const current=now-last.checked_at<day;
 const matched=current&&audit?.store_url===product.link&&audit.partner===last.source&&audit.checked_at===last.checked_at&&audit.observation===last.observation_id;
 const available=matched&&audit.trust_label==='Indisponível'?false:null;
 const trust=matched?{label:audit.trust_label,level:audit.trust_level,store:audit.store_name,score:audit.trust_level==='pendente'?null:audit.trust_score}:null;
 const prior=series.slice(1);
 const mean=prior.length>=7?Math.round(prior.reduce((s,v)=>s+v.amount,0)/prior.length):null;
 return {link:product.link,source:last.source,amount:last.amount,checked:last.checked_at,trust,available,mean,
 points:series.map(r=>[r.checked_at,r.amount])};
}
export async function readRadarMap(db,products,now,{receiptRequired=false}={}){
 const {results}=await db.prepare(`WITH daily AS (
 SELECT h.*,s.source,row_number() OVER(PARTITION BY h.product_id,h.affiliate_link,s.source,CAST((h.checked_at-10800000)/86400000 AS INTEGER) ORDER BY h.checked_at DESC,h.observation_id DESC) pos
 FROM offer_price_history h JOIN offer_price_sources s USING(observation_id)

 WHERE h.checked_at BETWEEN ? AND ? AND s.reference_url=h.affiliate_link AND h.amount BETWEEN 1 AND 100000000
 AND s.source IN ('mercadolivre','magalu','facebook','manual') ${receiptRequired?'AND '+exactPriceReceiptSql+' AND '+await manualCommercialGuard(db):''})
 SELECT * FROM daily WHERE pos=1 ORDER BY checked_at DESC,observation_id DESC`).bind(Math.floor((now-10800000)/day)*day+10800000-89*day,now).all();
 const audits=await db.prepare("SELECT product_id,store_name,partner,store_url,trust_score,trust_label,trust_level,checked_at,CASE WHEN json_valid(signals_json) THEN json_extract(signals_json,'$.observation') END observation FROM store_trust_audits").all().catch(()=>({results:[]}));
 const out={};
 for(const p of products.filter(p=>p.visible)){
 const item=radarFor(p,results,audits.results.find(a=>a.product_id===p.id),now);
 if(item)out[p.id]=item;
 }
 return out;
}
