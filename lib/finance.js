import { validEntry, validMonth, transitions, MAX_CENTS, today } from '../assets/finance-model.js';
export async function ensureFinance(db){
 if(!db)throw Error('Banco indisponível');
 await db.batch([
 db.prepare("CREATE TABLE IF NOT EXISTS finance_entries (id TEXT PRIMARY KEY, kind TEXT NOT NULL, category TEXT NOT NULL, description TEXT NOT NULL, amount INTEGER NOT NULL CHECK(amount>0), status TEXT NOT NULL, event_date TEXT NOT NULL, cash_date TEXT, created INTEGER NOT NULL, updated INTEGER NOT NULL, version INTEGER NOT NULL DEFAULT 1)"),
 db.prepare("CREATE TABLE IF NOT EXISTS finance_goals (month TEXT PRIMARY KEY, amount INTEGER NOT NULL CHECK(amount>0))"),
 db.prepare("CREATE TABLE IF NOT EXISTS finance_events (id INTEGER PRIMARY KEY AUTOINCREMENT, entry_id TEXT NOT NULL, action TEXT NOT NULL, changed INTEGER NOT NULL, snapshot TEXT NOT NULL)"),
 db.prepare("CREATE TRIGGER IF NOT EXISTS finance_insert_audit AFTER INSERT ON finance_entries BEGIN INSERT INTO finance_events(entry_id,action,changed,snapshot) VALUES(NEW.id,'create',NEW.created,json_object('kind',NEW.kind,'category',NEW.category,'description',NEW.description,'amount',NEW.amount,'status',NEW.status,'event_date',NEW.event_date,'cash_date',NEW.cash_date,'version',NEW.version)); END"),
 db.prepare("CREATE TRIGGER IF NOT EXISTS finance_update_audit AFTER UPDATE ON finance_entries BEGIN INSERT INTO finance_events(entry_id,action,changed,snapshot) VALUES(NEW.id,'update',NEW.updated,json_object('kind',NEW.kind,'category',NEW.category,'description',NEW.description,'amount',NEW.amount,'status',NEW.status,'event_date',NEW.event_date,'cash_date',NEW.cash_date,'version',NEW.version)); END")
 ]);
}
export async function financeData(db,month){
 await ensureFinance(db);
 const [entries,goal,history]=await Promise.all([db.prepare('SELECT * FROM finance_entries ORDER BY event_date DESC,created DESC LIMIT 5000').all(),db.prepare('SELECT amount FROM finance_goals WHERE month=?').bind(month).first(),db.prepare('SELECT entry_id,action,changed,snapshot FROM finance_events ORDER BY id DESC LIMIT 30').all()]);
 return {entries:entries.results,goal:goal?.amount??0,history:history.results.map(r=>({...r,snapshot:JSON.parse(r.snapshot)}))};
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
