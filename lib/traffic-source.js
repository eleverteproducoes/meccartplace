import { trafficSources, validSource } from '../assets/traffic-source.js';
import { recordCampaign } from './marketing.js';
import { readSite } from './site.js';
import { publishedProducts } from '../assets/published-catalog.js';
const baselineSql='INSERT INTO traffic (minute,event,total) VALUES(?,?,1) ON CONFLICT(minute,event) DO UPDATE SET total=total+1';
const sourceSql='INSERT INTO traffic_by_source (minute,event,src,total) VALUES(?,?,?,1) ON CONFLICT(minute,event,src) DO UPDATE SET total=total+1';
export function missingSourceStorage(error){
 return /(?:no such table:\s*(?:main\.)?traffic_by_source\b|table traffic_by_source has no column named src\b|no such column:\s*(?:traffic_by_source\.)?src\b)/i.test(String(error));
}
export async function trafficProduct(db,id){
 const site=await readSite(db);
 const exact=site.products.find(p=>p.id===id&&p.visible);
 if(exact)return exact.id;
 // A detail page may retain its canonical ID after a catalog import assigns another ID.
 const canonical=publishedProducts.find(p=>p.id===id);
 return canonical?site.products.find(p=>p.visible&&p.link===canonical.link)?.id||null:null;
}
export async function writeTraffic(db,event,{src=null,campaign=null,now=Date.now()}={}){
 const minute=Math.floor(now/60000);
 const baseline=()=>db.prepare(baselineSql).bind(minute,event);
 if(validSource(src)){
  try{await db.batch([baseline(),db.prepare(sourceSql).bind(minute,event,src)]);}
  catch(error){
   // D1 batches are atomic; retry the old insert ONLY for missing attribution schema.
   if(!missingSourceStorage(error))throw error;
   await baseline().run();
  }
 }else await baseline().run();
 if(campaign){try{await recordCampaign(db,campaign,event)}catch{/* Baseline remains recorded. */}}
}
export async function sourceSummary(db,now=Date.now(),days=7){
 if(![7,30].includes(days))throw new RangeError('Período inválido');
 const end=Math.floor(now/60000),start=end-days*1440+1;
 const legacy=()=>db.prepare("SELECT COALESCE(SUM(total),0) AS total FROM traffic WHERE minute BETWEEN ? AND ? AND event<>'view'").bind(start,end);
 try{
  const [total,{results}]=await db.batch([legacy(),db.prepare("SELECT src,event,SUM(total) AS total FROM traffic_by_source WHERE minute BETWEEN ? AND ? AND event<>'view' GROUP BY src,event").bind(start,end)]);
  const baseline=Number(total.results?.[0]?.total||0);
  const channels=trafficSources.map(src=>{
   const products=results.filter(r=>r.src===src).map(r=>({id:r.event,clicks:Number(r.total)})).sort((a,b)=>b.clicks-a.clicks||a.id.localeCompare(b.id));
   return {src,clicks:products.reduce((n,p)=>n+p.clicks,0),topProducts:products.slice(0,3)};
  });
  const attributed=channels.reduce((n,c)=>n+c.clicks,0);
  if(attributed>baseline)return {status:'inconsistent',start,end,total:baseline,attributed:null,unattributed:null,channels:[]};
  return {status:'available',start,end,total:baseline,attributed,unattributed:baseline-attributed,channels};
 }catch(error){
  const total=await legacy().first();
  return {status:missingSourceStorage(error)?'migration_pending':'unavailable',start,end,total:Number(total?.total||0),attributed:null,unattributed:null,channels:[]};
 }
}

// Read-only reporting for the same rolling window as sourceSummary.
// Calendar buckets use São Paulo time and include the partial first and last days.
export async function sourceCharts(db,now=Date.now(),days=7){
 if(![7,30].includes(days))throw new RangeError('Período inválido');
 const end=Math.floor(now/60000),start=end-days*1440+1;
 const day="date(minute*60-10800,'unixepoch')";
 const [baseline,attributed,products]=await db.batch([
  db.prepare("SELECT "+day+" AS day,SUM(total) AS clicks FROM traffic WHERE minute BETWEEN ? AND ? AND event<>'view' GROUP BY day ORDER BY day").bind(start,end),
  db.prepare("SELECT "+day+" AS day,SUM(total) AS clicks FROM traffic_by_source WHERE minute BETWEEN ? AND ? AND event<>'view' AND src IN ("+trafficSources.map(()=>'?').join(',')+") GROUP BY day ORDER BY day").bind(start,end,...trafficSources),
  db.prepare("SELECT event AS id,SUM(total) AS clicks FROM traffic WHERE minute BETWEEN ? AND ? AND event<>'view' GROUP BY event ORDER BY clicks DESC,event LIMIT 50").bind(start,end)
 ]);
 const byDay=new Map((attributed.results||[]).map(x=>[x.day,Number(x.clicks)]));
 const daily=(baseline.results||[]).map(x=>({day:x.day,clicks:Number(x.clicks),attributed:byDay.get(x.day)||0}));
 if(daily.some(x=>x.attributed>x.clicks)||[...byDay.keys()].some(day=>!daily.some(x=>x.day===day)))
  return {status:'inconsistent',daily:[],products:[]};
 return {status:'available',daily:daily.map(x=>({...x,unattributed:x.clicks-x.attributed})),
  products:(products.results||[]).map(x=>({id:x.id,clicks:Number(x.clicks)}))};
}
