import { administrativeReceipt, administrativeReceiptBatch, requireAdministrativeReceipts } from './administrative-receipts.js';
import { validCampaign, campaignId, aggregate } from '../assets/marketing-model.js';
import { readSite } from './site.js';
export async function ensureMarketing(db){
 if(!db)throw Error('Banco indisponível');
 await db.batch([
 db.prepare("CREATE TABLE IF NOT EXISTS marketing_campaigns (id TEXT PRIMARY KEY, name TEXT NOT NULL, channel TEXT NOT NULL, medium TEXT NOT NULL, status TEXT NOT NULL, date TEXT NOT NULL, caption TEXT NOT NULL, target TEXT NOT NULL, created INTEGER NOT NULL, updated INTEGER NOT NULL, version INTEGER NOT NULL DEFAULT 1)"),
 db.prepare("CREATE TABLE IF NOT EXISTS marketing_metrics (day TEXT NOT NULL, campaign TEXT NOT NULL, event TEXT NOT NULL, total INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(day,campaign,event))")
 ]);
}
export async function saveCampaign(db,c,version){
 if(!validCampaign(c))return false;
 if(version===0&&c.target!=='catalog'&&!(await readSite(db)).products.some(p=>p.id===c.target&&p.visible))return false;
 const now=Date.now();
 if(version===0){const r=await db.prepare('INSERT OR IGNORE INTO marketing_campaigns(id,name,channel,medium,status,date,caption,target,created,updated) SELECT ?,?,?,?,?,?,?,?,?,? WHERE (SELECT COUNT(*) FROM marketing_campaigns)<200').bind(c.id,c.name.trim(),c.channel,c.medium,c.status,c.date,c.caption,c.target,now,now).run();return !!r.meta.changes}
 // Preserve channel, medium and target once created: historical links retain their attribution.
 if(!Number.isSafeInteger(version)||version<1)return false;
 const r=await db.prepare('UPDATE marketing_campaigns SET name=?,status=?,date=?,caption=?,updated=?,version=version+1 WHERE id=? AND version=? AND channel=? AND medium=? AND target=?').bind(c.name.trim(),c.status,c.date,c.caption,now,c.id,version,c.channel,c.medium,c.target).run();return !!r.meta.changes;
}
// Preview manual changes use exact prior row + immutable receipt in the same transaction.
// Legacy low-level saveCampaign remains available to create non-public automatic drafts.
const campaignCols=['id','name','channel','medium','status','date','caption','target','created','updated','version'];
const campaignCAS=campaignCols.map(k=>k+' IS ?').join(' AND ');
const campaignValues=c=>campaignCols.map(k=>c[k]??null);
export async function saveCampaignWithReceipt(db,c,version,{actor,evidence=null,guard={sql:'',args:[]},now=Date.now()}={}){
 if(!validCampaign(c)||!Number.isSafeInteger(version)||version<0)return false;
 await requireAdministrativeReceipts(db);
 const current=await db.prepare('SELECT * FROM marketing_campaigns WHERE id=?').bind(c.id).first();
 if(version===0?current:!current||current.version!==version||['channel','medium','target'].some(k=>current[k]!==c[k]))return false;
 if(version===0&&c.target!=='catalog'&&!(await readSite(db)).products.some(p=>p.id===c.target&&p.visible))return false;
 const next={id:c.id,name:c.name.trim(),channel:c.channel,medium:c.medium,status:c.status,date:c.date,caption:c.caption,target:c.target,created:current?.created??now,updated:now,version:version+1};
 const receipt=await administrativeReceipt({kind:'campaign',subjectId:c.id,baseVersion:version,action:version===0?'create':current.status===next.status?'edit':next.status,actor,now,before:current??null,after:next,evidence});
 const update=version===0
  ?db.prepare(`INSERT OR IGNORE INTO marketing_campaigns(${campaignCols.join(',')})
   SELECT ${campaignCols.map(()=>'?').join(',')} WHERE (SELECT COUNT(*) FROM marketing_campaigns)<200${guard.sql}`)
   .bind(...campaignValues(next),...guard.args)
  :db.prepare(`UPDATE marketing_campaigns SET name=?,status=?,date=?,caption=?,updated=?,version=version+1
   WHERE ${campaignCAS}${guard.sql}`).bind(next.name,next.status,next.date,next.caption,now,...campaignValues(current),...guard.args);
 const [result,,audit]=await db.batch([update,...administrativeReceiptBatch(db,[receipt])]);
 return result.meta.changes===1&&audit.meta.changes===1;
}
// A stale selection must never close a subset of a batch.
export async function finishCampaignDrafts(db,rows,{actor=null,now=Date.now()}={}){
 if(!Array.isArray(rows)||!rows.length||rows.length>30||
  rows.some(r=>!campaignId(r?.id)||!Number.isSafeInteger(r.version)||r.version<1)||
  new Set(rows.map(r=>r.id)).size!==rows.length)return null;
 const safe=rows.map(({id,version})=>({id,version}));
 if(actor){
  await requireAdministrativeReceipts(db);
  const current=(await db.prepare(`SELECT c.* FROM marketing_campaigns c JOIN json_each(?) j
   ON c.id=json_extract(j.value,'$.id') AND c.version=json_extract(j.value,'$.version') WHERE c.status='planned'`).bind(JSON.stringify(safe)).all()).results;
  if(current.length!==safe.length)return 0;
  const batchId=crypto.randomUUID();
  const receipts=await Promise.all(current.map(c=>administrativeReceipt({kind:'campaign',subjectId:c.id,baseVersion:c.version,action:'finished',actor,now,batchId,before:c,after:{...c,status:'finished',updated:now,version:c.version+1}})));
  const allMatch=campaignCols.map(k=>`c.${k} IS json_extract(j.value,'$.${k}')`).join(' AND ');
  const update=db.prepare(`WITH matched AS MATERIALIZED (SELECT c.id FROM marketing_campaigns c JOIN json_each(?) j ON ${allMatch})
   UPDATE marketing_campaigns SET status='finished',updated=?,version=version+1
   WHERE id IN (SELECT id FROM matched) AND (SELECT COUNT(*) FROM matched)=?`).bind(JSON.stringify(current),now,safe.length);
  const [result,,audit]=await db.batch([update,...administrativeReceiptBatch(db,receipts)]);
  return result.meta.changes===safe.length&&audit.meta.changes===safe.length?safe.length:0;
 }
 const result=await db.prepare(`WITH selected AS (
   SELECT json_extract(value,'$.id') AS id,json_extract(value,'$.version') AS version FROM json_each(?)
  ), matched AS MATERIALIZED (
   SELECT c.id FROM marketing_campaigns c JOIN selected s ON c.id=s.id AND c.version=s.version
   WHERE c.status='planned'
  )
  UPDATE marketing_campaigns SET status='finished',updated=?,version=version+1
  WHERE id IN (SELECT id FROM matched) AND (SELECT COUNT(*) FROM matched)=?`)
  .bind(JSON.stringify(safe),now,safe.length).run();
 return Number(result.meta?.changes||0);
}
export async function marketingData(db,days){
 await ensureMarketing(db);
 const now=Date.now(),start=new Date(now-(days-1)*86400000).toISOString().slice(0,10);
 const [campaigns,metrics,site]=await Promise.all([db.prepare('SELECT * FROM marketing_campaigns ORDER BY date DESC,created DESC').all(),db.prepare(`SELECT m.campaign,m.event,SUM(m.total) AS total FROM marketing_metrics m JOIN marketing_campaigns c ON c.id=m.campaign WHERE m.day>=? AND (m.event='view' OR c.target IN ('catalog',m.event)) GROUP BY m.campaign,m.event`).bind(start).all(),readSite(db)]);
 const summary=aggregate(campaigns.results,metrics.results);
 const products=new Map();
 for(const m of metrics.results)if(m.event!=='view')products.set(m.event,(products.get(m.event)||0)+m.total);
 return {...summary,products:site.products.filter(p=>p.visible).map(({id,name,category})=>({id,name,category})),ranking:[...products].map(([id,clicks])=>({id,name:site.products.find(p=>p.id===id)?.name||'Produto removido',clicks})).sort((a,b)=>b.clicks-a.clicks).slice(0,20),days,start};
}
export async function recordCampaign(db,id,event){
 if(!campaignId(id))return;
 const day=new Date().toISOString().slice(0,10);
 // Unknown, paused, or finished campaigns cannot create metric rows.
 await db.prepare("INSERT INTO marketing_metrics(day,campaign,event,total) SELECT ?,id,?,1 FROM marketing_campaigns WHERE id=? AND status='active' AND (?='view' OR target IN ('catalog',?)) ON CONFLICT(day,campaign,event) DO UPDATE SET total=total+1").bind(day,event,id,event,event).run();
}
