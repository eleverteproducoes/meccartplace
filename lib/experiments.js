import { ensureMarketing } from './marketing.js';
import { ensureFinance } from './finance.js';
import { campaignId, productId } from '../assets/marketing-model.js';
import { validDate } from '../assets/finance-model.js';

const decisions=new Set(['repeat','adjust','stop','inconclusive']);
const clean=(value,max)=>typeof value==='string'&&value.trim().length<=max?value.trim():'';

export async function ensureExperiments(db) {
 await db.prepare(`CREATE TABLE IF NOT EXISTS marketing_experiments (
   id TEXT PRIMARY KEY, campaign_id TEXT NOT NULL, name TEXT NOT NULL, hypothesis TEXT NOT NULL,
   starts TEXT NOT NULL, ends TEXT NOT NULL, decision TEXT, conclusion TEXT, closed_at INTEGER,
   created_at INTEGER NOT NULL
 )`).run();
}

export async function experiments(db,limit=100) {
 await Promise.all([ensureExperiments(db),ensureMarketing(db),ensureFinance(db)]);
 const {results}=await db.prepare(`SELECT e.*,c.name AS campaign_name,c.channel,c.target,
   COALESCE((SELECT SUM(m.total) FROM marketing_metrics m
    WHERE m.campaign=e.campaign_id AND m.day BETWEEN e.starts AND e.ends AND m.event=c.target),0) AS clicks,
   COALESCE((SELECT SUM(m.total) FROM marketing_metrics m
    WHERE m.campaign=e.campaign_id AND m.day BETWEEN e.starts AND e.ends AND m.event='view'),0) AS views,
   COALESCE((SELECT SUM(f.amount) FROM finance_commission_sources s JOIN finance_entries f ON f.id=s.entry_id
    WHERE s.campaign_id=e.campaign_id AND f.kind='commission' AND f.status IN ('approved','received')
      AND f.event_date BETWEEN e.starts AND e.ends),0) AS confirmed
   FROM marketing_experiments e JOIN marketing_campaigns c ON c.id=e.campaign_id
   ORDER BY (e.decision IS NOT NULL),e.created_at DESC,e.id LIMIT ?`).bind(limit).all();
 return results;
}

export async function saveExperiment(db,body,now=Date.now()) {
 await ensureExperiments(db);
 if(typeof body.id!=='string'||!/^[a-f0-9-]{36}$/.test(body.id))return false;
 if(body.action==='close'){
  const conclusion=clean(body.conclusion,500);
  if(!conclusion||!decisions.has(body.decision))return false;
  const day=new Date(now).toISOString().slice(0,10);
  const result=await db.prepare(`UPDATE marketing_experiments SET decision=?,conclusion=?,closed_at=?
   WHERE id=? AND decision IS NULL AND (ends<? OR ?='inconclusive')`)
   .bind(body.decision,conclusion,now,body.id,day,body.decision).run();
  return Boolean(result.meta.changes);
 }
 const name=clean(body.name,80),hypothesis=clean(body.hypothesis,300);
 if(body.action!=='create'||!name||!hypothesis||!campaignId(body.campaign)||
    !validDate(body.starts)||!validDate(body.ends)||body.starts>body.ends||
    Date.parse(body.ends)-Date.parse(body.starts)>89*86400000)return false;
 await ensureMarketing(db);
 const campaign=await db.prepare('SELECT id,target FROM marketing_campaigns WHERE id=?').bind(body.campaign).first();
 if(!productId(campaign?.target))return false;
 const result=await db.prepare(`INSERT OR IGNORE INTO marketing_experiments(id,campaign_id,name,hypothesis,starts,ends,created_at)
  SELECT ?,?,?,?,?,?,? WHERE (SELECT COUNT(*) FROM marketing_experiments)<100
  AND NOT EXISTS(SELECT 1 FROM marketing_experiments WHERE campaign_id=? AND starts<=? AND ends>=?)`)
  .bind(body.id,body.campaign,name,hypothesis,body.starts,body.ends,now,body.campaign,body.ends,body.starts).run();
 return Boolean(result.meta.changes);
}

export async function experimentEvidence(db) {
 const rows=await experiments(db);
 return rows.filter(row=>row.decision).slice(0,6).map(({name,hypothesis,decision,conclusion,starts,ends,clicks,views,confirmed})=>
  ({name,hypothesis,decision,conclusion,starts,ends,clicks,views,confirmedCents:confirmed}));
}
