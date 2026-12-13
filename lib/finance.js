import { campaignId } from '../assets/marketing-model.js';
import { ensureMarketing } from './marketing.js';
import { readSite } from './site.js';
import { categories, validEntry, validMonth, transitions, MAX_CENTS, today } from '../assets/finance-model.js';
export async function ensureFinance(db){
 if(!db)throw Error('Banco indisponível');
 await db.batch([
 db.prepare("CREATE TABLE IF NOT EXISTS finance_entries (id TEXT PRIMARY KEY, kind TEXT NOT NULL, category TEXT NOT NULL, description TEXT NOT NULL, amount INTEGER NOT NULL CHECK(amount>0), status TEXT NOT NULL, event_date TEXT NOT NULL, cash_date TEXT, created INTEGER NOT NULL, updated INTEGER NOT NULL, version INTEGER NOT NULL DEFAULT 1)"),
 db.prepare("CREATE TABLE IF NOT EXISTS finance_commission_sources (entry_id TEXT PRIMARY KEY, partner TEXT NOT NULL, reference TEXT NOT NULL, campaign_id TEXT, version INTEGER NOT NULL DEFAULT 1, UNIQUE(partner,reference))"),
 db.prepare("CREATE TABLE IF NOT EXISTS finance_expense_sources (entry_id TEXT PRIMARY KEY, campaign_id TEXT, partner TEXT, version INTEGER NOT NULL DEFAULT 1)"),
 db.prepare("CREATE TABLE IF NOT EXISTS finance_goals (month TEXT PRIMARY KEY, amount INTEGER NOT NULL CHECK(amount>0))"),
 db.prepare("CREATE TABLE IF NOT EXISTS finance_events (id INTEGER PRIMARY KEY AUTOINCREMENT, entry_id TEXT NOT NULL, action TEXT NOT NULL, changed INTEGER NOT NULL, snapshot TEXT NOT NULL)"),
 db.prepare("CREATE TRIGGER IF NOT EXISTS finance_insert_audit AFTER INSERT ON finance_entries BEGIN INSERT INTO finance_events(entry_id,action,changed,snapshot) VALUES(NEW.id,'create',NEW.created,json_object('kind',NEW.kind,'category',NEW.category,'description',NEW.description,'amount',NEW.amount,'status',NEW.status,'event_date',NEW.event_date,'cash_date',NEW.cash_date,'version',NEW.version)); END"),
 db.prepare("CREATE TRIGGER IF NOT EXISTS finance_update_audit AFTER UPDATE ON finance_entries BEGIN INSERT INTO finance_events(entry_id,action,changed,snapshot) VALUES(NEW.id,'update',NEW.updated,json_object('kind',NEW.kind,'category',NEW.category,'description',NEW.description,'amount',NEW.amount,'status',NEW.status,'event_date',NEW.event_date,'cash_date',NEW.cash_date,'version',NEW.version)); END")
 ]);
}
export async function financeData(db,month){
 await ensureFinance(db);
 await ensureMarketing(db);
 const [entries,goal,history,campaigns,metrics,site]=await Promise.all([db.prepare(`SELECT e.*,s.reference,COALESCE(s.campaign_id,x.campaign_id) AS campaign_id,COALESCE(s.version,x.version) AS source_version,x.partner AS expense_partner FROM finance_entries e
  LEFT JOIN finance_commission_sources s ON s.entry_id=e.id LEFT JOIN finance_expense_sources x ON x.entry_id=e.id ORDER BY e.event_date DESC,e.created DESC LIMIT 5000`).all(),db.prepare('SELECT amount FROM finance_goals WHERE month=?').bind(month).first(),db.prepare('SELECT entry_id,action,changed,snapshot FROM finance_events ORDER BY id DESC LIMIT 30').all(),db.prepare('SELECT id,name,channel,target FROM marketing_campaigns ORDER BY name,id').all(),
 db.prepare(`SELECT campaign,event,SUM(total) AS clicks FROM marketing_metrics
   WHERE day BETWEEN ? AND ? AND event!='view' GROUP BY campaign,event`).bind(month+'-01',month+'-31').all().catch(()=>null),
 readSite(db).catch(()=>null)]);
 const products=site?.products.map(({id,name})=>({id,name}))||[];
 return {products,metrics:metrics?.results??null,entries:entries.results,campaigns:campaigns.results,goal:goal?.amount??0,history:history.results.map(r=>({...r,snapshot:JSON.parse(r.snapshot)}))};
}
export async function createEntry(db,e,id){
 if(!validEntry(e)||typeof id!=='string'||!/^[a-f0-9-]{36}$/.test(id))return false;
 const now=Date.now();
 const r=await db.prepare('INSERT OR IGNORE INTO finance_entries(id,kind,category,description,amount,status,event_date,cash_date,created,updated) SELECT ?,?,?,?,?,?,?,?,?,? WHERE (SELECT COUNT(*) FROM finance_entries)<5000').bind(id,e.kind,e.category,e.description.trim(),e.amount,e.status,e.event_date,e.cash_date??null,now,now).run();
 return !!r.meta.changes;
}
export async function transitionEntry(db,id,version,status,date){
 const current=await db.prepare('SELECT * FROM finance_entries WHERE id=?').bind(id).first();
 if(!current||current.version!==version||!transitions[current.status]?.includes(status))return false;
 const next={...current,status,cash_date:['received','paid'].includes(status)?date:null};
 if(!validEntry(next))return false;
 const result=await db.prepare('UPDATE finance_entries SET status=?,cash_date=?,updated=?,version=version+1 WHERE id=? AND version=?').bind(next.status,next.cash_date,Date.now(),id,version).run();
 return !!result.meta.changes;
}
export async function setGoal(db,month,amount){
 if(!validMonth(month)||!Number.isSafeInteger(amount)||amount<1||amount>MAX_CENTS)return false;
 await db.prepare('INSERT INTO finance_goals(month,amount) VALUES(?,?) ON CONFLICT(month) DO UPDATE SET amount=excluded.amount').bind(month,amount).run();return true;
}

export async function reconcileCommission(db,id,version,reference,campaign,sourceVersion=0) {
 const ref=typeof reference==='string'?reference.trim():'';
 if(typeof id!=='string'||!/^[a-f0-9-]{36}$/.test(id)||!Number.isSafeInteger(version)||
    !ref||!/^[\p{L}\p{N}_.:# /-]{1,80}$/u.test(ref)||
    (campaign!==null&&!campaignId(campaign))||!Number.isSafeInteger(sourceVersion)||sourceVersion<0)return false;
 const now=Date.now();
 const [linked]=await db.batch([
  db.prepare(`INSERT INTO finance_commission_sources(entry_id,partner,reference,campaign_id)
   SELECT e.id,e.category,?,? FROM finance_entries e
   WHERE e.id=? AND e.version=? AND e.kind='commission' AND e.status<>'cancelled'
    AND (? IS NULL OR EXISTS(SELECT 1 FROM marketing_campaigns WHERE id=?))
    AND COALESCE((SELECT s.version FROM finance_commission_sources s WHERE s.entry_id=e.id),0)=?
    AND NOT EXISTS(SELECT 1 FROM finance_commission_sources s WHERE s.partner=e.category AND s.reference=? AND s.entry_id<>e.id)
   ON CONFLICT(entry_id) DO UPDATE SET reference=excluded.reference,campaign_id=excluded.campaign_id,version=version+1`)
   .bind(ref,campaign,id,version,campaign,campaign,sourceVersion,ref),
  db.prepare(`INSERT INTO finance_events(entry_id,action,changed,snapshot)
   SELECT e.id,'reconcile',?,json_object('description',e.description,'status',e.status,'amount',e.amount)
   FROM finance_entries e WHERE e.id=? AND changes()=1`).bind(now,id),
 ]);
 return Boolean(linked.meta.changes);
}

export async function assignExpense(db,{id,version,campaign,partner,sourceVersion}){
 if(typeof id!=='string'||!/^[a-f0-9-]{36}$/.test(id)||!Number.isSafeInteger(version)
    ||!Number.isSafeInteger(sourceVersion)||sourceVersion<0
    ||(campaign!==null&&!campaignId(campaign))
    ||(partner!==null&&!categories.commission.includes(partner)))return false;
 const [result]=await db.batch([
   db.prepare(`INSERT INTO finance_expense_sources(entry_id,campaign_id,partner)
    SELECT e.id,?,? FROM finance_entries e
    WHERE e.id=? AND e.kind='expense' AND e.status!='cancelled' AND e.version=?
      AND (? IS NULL OR EXISTS(SELECT 1 FROM marketing_campaigns WHERE id=?))
      AND COALESCE((SELECT version FROM finance_expense_sources WHERE entry_id=e.id),0)=?
    ON CONFLICT(entry_id) DO UPDATE SET campaign_id=excluded.campaign_id,
      partner=excluded.partner,version=finance_expense_sources.version+1`)
    .bind(campaign,partner,id,version,campaign,campaign,sourceVersion),
   db.prepare(`INSERT INTO finance_events(entry_id,action,changed,snapshot)
    SELECT e.id,'allocate',?,json_object('description',e.description,'status',e.status,'amount',e.amount,
      'campaign',x.campaign_id,'partner',x.partner)
    FROM finance_entries e JOIN finance_expense_sources x ON x.entry_id=e.id
    WHERE e.id=? AND changes()=1`).bind(Date.now(),id)
 ]);
 return !!result.meta.changes;
}
