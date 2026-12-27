import { networks, definitions } from '../assets/social-metric-model.js';
const dateKey=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x+'T00:00:00Z'))&&new Date(x+'T00:00:00Z').toISOString().slice(0,10)===x;
export const todayBR=(now=Date.now())=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(now));
export function normalizeSnapshot(input,now=Date.now()){
 if(!input||typeof input!=='object'||Array.isArray(input)||!Object.hasOwn(networks,input.network)||!dateKey(input.start)||!dateKey(input.end)||!dateKey(input.captured)||input.start>input.end||input.end>input.captured||input.captured>todayBR(now))return null;
 if((Date.parse(input.end)-Date.parse(input.start))/86400000>366)return null;
 if(!input.metrics||Object.getPrototypeOf(input.metrics)!==Object.prototype)return null;
 const metrics={};
 for(const key of Object.keys(input.metrics)){
  if(!Object.hasOwn(definitions,key))return null;
  const n=input.metrics[key],type=definitions[key][1];
  if(typeof n!=='number'||!Number.isFinite(n)||(type!=='signedCount'&&n<0)||Math.abs(n)>1000000000||
    (['count','signedCount'].includes(type)&&!Number.isSafeInteger(n))||(type==='percentage'&&n>(key==='retained'?1000:100))||
    (type!=='count'&&Math.round(n*1000)!==n*1000&&Math.abs(Math.round(n*1000)-n*1000)>0.000001))return null;
  metrics[key]=n;
 }
 if(!Object.keys(metrics).length)return null;
 const ordered=Object.fromEntries(Object.keys(definitions).filter(k=>Object.hasOwn(metrics,k)).map(k=>[k,metrics[k]]));
 return {network:input.network,start:input.start,end:input.end,captured:input.captured,metrics:ordered,source:networks[input.network].source};
}
export async function ensureSocialMetrics(db){
 await db.prepare("CREATE TABLE IF NOT EXISTS social_metric_snapshots (fingerprint TEXT PRIMARY KEY, network TEXT NOT NULL, period_start TEXT NOT NULL, period_end TEXT NOT NULL, captured TEXT NOT NULL, recorded_at INTEGER NOT NULL, metrics_json TEXT NOT NULL, source TEXT NOT NULL)").run();
}
export async function saveSocialMetrics(db,rows,now=Date.now()){
 if(!Array.isArray(rows)||!rows.length||rows.length>20)return null;
 const normalized=rows.map(x=>normalizeSnapshot(x,now));
 if(normalized.some(x=>!x))return null;
 await ensureSocialMetrics(db);
 const statements=await Promise.all(normalized.map(async row=>{
  const fingerprint=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(row))))).map(x=>x.toString(16).padStart(2,'0')).join('');
  return db.prepare('INSERT OR IGNORE INTO social_metric_snapshots(fingerprint,network,period_start,period_end,captured,recorded_at,metrics_json,source) VALUES(?,?,?,?,?,?,?,?)').bind(fingerprint,row.network,row.start,row.end,row.captured,now,JSON.stringify(row.metrics),row.source);
 }));
 const results=await db.batch(statements);
 return {inserted:results.reduce((sum,x)=>sum+Number(x.meta?.changes||0),0),received:rows.length};
}
export async function readSocialMetrics(db){
 const tables=await db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name IN ('social_metric_snapshots','social_connections')").all();
 const names=new Set(tables.results.map(x=>x.name));
 const reports=names.has('social_metric_snapshots')?(await db.prepare('SELECT fingerprint,network,period_start,period_end,captured,recorded_at,metrics_json,source FROM social_metric_snapshots ORDER BY captured DESC,recorded_at DESC,period_end DESC LIMIT 150').all()).results:[];
 const connections=names.has('social_connections')?(await db.prepare("SELECT id,status,CASE WHEN access_token<>'' THEN 1 ELSE 0 END AS has_token FROM social_connections").all()).results:[];
 const snapshots=[];
 for(const row of reports){try{const parsed=normalizeSnapshot({network:row.network,start:row.period_start,end:row.period_end,captured:row.captured,metrics:JSON.parse(row.metrics_json)});if(parsed)snapshots.push({...parsed,fingerprint:row.fingerprint,recordedAt:row.recorded_at});}catch{}}
 return {snapshots,connections:connections.map(x=>({id:x.id,status:x.status,hasToken:Boolean(x.has_token)}))};
}
