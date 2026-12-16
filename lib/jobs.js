import { canReadMarketplace } from './meli-oauth.js';
import { scheduledPricesAllowed } from './automatic-price-control.js';
import { saveReport } from './intelligence.js';
import { run, state } from './automation.js';
import { readSite, validSite } from './site.js';
import { mediaExists } from './media.js';
import { backupOf } from './security.js';
import { validAffiliate } from '../assets/import-model.js';

export const jobs={
 offers:{intervals:[15,30,45],interval:15,enabled:0},
 catalog:{intervals:[60,360,720,1440],interval:360,enabled:1},
 backup:{intervals:[1440,2880,10080],interval:1440,enabled:1},
 report:{intervals:[1440,10080],interval:1440,enabled:1}
};
export function validRule(job,enabled,interval){return Object.hasOwn(jobs,job)&&typeof enabled==='boolean'&&jobs[job].intervals.includes(interval)}
export function due(row,now){return !!row.enabled&&(!row.last_started||now-row.last_started>=row.interval_minutes*60000)&&(!row.lock_until||row.lock_until<=now)}
export async function ensureJobs(db){
 if(!db)throw Error('Banco indisponível');
 const current=await state(db);
 await db.batch([
 db.prepare("CREATE TABLE IF NOT EXISTS job_rules (job TEXT PRIMARY KEY, enabled INTEGER NOT NULL, interval_minutes INTEGER NOT NULL, last_started INTEGER NOT NULL DEFAULT 0, last_finished INTEGER NOT NULL DEFAULT 0, lock_until INTEGER NOT NULL DEFAULT 0, status TEXT NOT NULL DEFAULT 'pending', detail TEXT NOT NULL DEFAULT '')"),
 db.prepare("CREATE TABLE IF NOT EXISTS job_history (id TEXT PRIMARY KEY, job TEXT NOT NULL, started INTEGER NOT NULL, finished INTEGER NOT NULL, status TEXT NOT NULL, detail TEXT NOT NULL, source TEXT NOT NULL)"),
 db.prepare("CREATE TABLE IF NOT EXISTS job_backups (id TEXT PRIMARY KEY, created INTEGER NOT NULL, revision INTEGER NOT NULL, content TEXT NOT NULL)"),
 db.prepare("CREATE TABLE IF NOT EXISTS job_heartbeat (id INTEGER PRIMARY KEY CHECK(id=1), checked INTEGER NOT NULL)"),
 ...Object.entries(jobs).map(([job,r])=>db.prepare('INSERT OR IGNORE INTO job_rules(job,enabled,interval_minutes) VALUES(?,?,?)').bind(job,job==='offers'?Number(!!current.enabled):r.enabled,r.interval))
 ]);
}
export async function jobStatus(db){
 await ensureJobs(db);
 const [rules,history,backups,heartbeat]=await Promise.all([
 db.prepare('SELECT * FROM job_rules ORDER BY job').all(),
 db.prepare('SELECT job,started,finished,status,detail,source FROM job_history ORDER BY finished DESC LIMIT 40').all(),
 db.prepare('SELECT id,created,revision FROM job_backups ORDER BY created DESC LIMIT 7').all(),
 db.prepare('SELECT checked FROM job_heartbeat WHERE id=1').first()
 ]);
 return {rules:rules.results,history:history.results,backups:backups.results,heartbeat:heartbeat?.checked??0};
}
export async function setRule(db,job,enabled,interval){
 if(!validRule(job,enabled,interval))return false;
 await ensureJobs(db);
 const update=db.prepare('UPDATE job_rules SET enabled=?, interval_minutes=? WHERE job=?').bind(Number(enabled),interval,job);
 if(job==='offers')await db.batch([update,db.prepare('UPDATE automation_state SET enabled=? WHERE id=1').bind(Number(enabled))]);else await update.run();
 return true;
}
async function execute(env,job,id){
 const db=env.TRAFFIC_DB;
 if(job==='offers'){
  if(!env.MELI_AFFILIATE_OFFERS||!canReadMarketplace(env))return {status:'blocked',detail:'Integração Mercado Livre não configurada neste executor.'};
  if(!await run(env))return {status:'blocked',detail:'Monitor de ofertas pausado ou ocupado.'};
  const result=await state(db);
  return result.status==='ok'?{status:'ok',detail:Object.keys(JSON.parse(result.offers)).length+' ofertas verificadas'}:{status:'error',detail:'Falha ao consultar ofertas. Confira a integração.'};
 }
 if(job==='report'){const report=await saveReport(env,id);const missing=Object.values(report.available).filter(v=>!v).length;return {status:missing?'warning':'ok',detail:report.alerts.length+' recomendações registradas'+(missing?' · '+missing+' módulos indisponíveis.':'.')}}
 const site=await readSite(db);
 if(!validSite(site))return {status:'error',detail:'Configuração do catálogo inválida.'};
 if(!await mediaExists(db,site))return {status:'error',detail:'Imagens referenciadas estão ausentes.'};
 if(job==='catalog'){
  const invalid=site.products.filter(p=>!validAffiliate(p.link)).length;
  return invalid?{status:'warning',detail:invalid+' links com formato inválido. Nenhum produto foi alterado.'}:{status:'ok',detail:site.products.length+' produtos e referências de imagens verificados. Disponibilidade externa não consultada.'};
 }
 if(job==='backup'){
  const data=JSON.stringify(backupOf(site));
  await db.batch([db.prepare('INSERT INTO job_backups(id,created,revision,content) VALUES(?,?,?,?)').bind(id,Date.now(),site.revision,data),db.prepare('DELETE FROM job_backups WHERE id NOT IN (SELECT id FROM job_backups ORDER BY created DESC,id DESC LIMIT 7)')]);
  return {status:'ok',detail:'Cópia de conteúdo da versão '+site.revision+' criada. Retenção: 7 cópias no D1.'};
 }
 throw Error('Tarefa inválida');
}
export async function runJob(env,job,source='manual'){
 if(!Object.hasOwn(jobs,job))return false;
 if(job==='offers'&&source==='scheduled'&&!await scheduledPricesAllowed(env))return false;
 const db=env.TRAFFIC_DB;await ensureJobs(db);const now=Date.now(),id=crypto.randomUUID();
 const lock=await db.prepare("UPDATE job_rules SET last_started=?,lock_until=?,status='running',detail='' WHERE job=? AND lock_until<=? AND (?='manual' OR (enabled=1 AND (last_started=0 OR last_started+interval_minutes*60000<=?)))").bind(now,now+600000,job,now,source,now).run();
 if(!lock.meta.changes)return false;
 let result;
 try{result=await execute(env,job,id)}catch{result={status:'error',detail:'Falha na execução. Consulte os registros do Cloudflare.'}}
 const finish=Date.now();
 await db.batch([
 db.prepare("UPDATE job_rules SET last_finished=?,lock_until=0,status=?,detail=? WHERE job=? AND last_started=?").bind(finish,result.status,result.detail,job,now),
 db.prepare('INSERT INTO job_history(id,job,started,finished,status,detail,source) VALUES(?,?,?,?,?,?,?)').bind(id,job,now,finish,result.status,result.detail,source),
 db.prepare('DELETE FROM job_history WHERE id NOT IN (SELECT id FROM job_history ORDER BY finished DESC,id DESC LIMIT 200)')
 ]);
 return true;
}
export async function tick(env){
 const db=env.TRAFFIC_DB;await ensureJobs(db);
 await db.prepare('INSERT INTO job_heartbeat(id,checked) VALUES(1,?) ON CONFLICT(id) DO UPDATE SET checked=excluded.checked').bind(Date.now()).run();
 const {results}=await db.prepare('SELECT * FROM job_rules').all();
 for(const row of results)if(due(row,Date.now()))await runJob(env,row.job,'scheduled');
}
