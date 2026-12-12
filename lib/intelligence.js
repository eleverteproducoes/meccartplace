import { weeklyOperation } from './weekly-operation.js';
import { readSite,validSite } from './site.js';
import { mediaExists } from './media.js';
import { ensureFinance } from './finance.js';
import { ensureMarketing } from './marketing.js';
import { today } from '../assets/finance-model.js';
import { evaluate } from './intelligence-model.js';
export async function collect(env,{site = null} = {}){
 const db=env.TRAFFIC_DB;if(!db)throw Error('Banco indisponível');
 const now=Date.now(),day=today(),month=day.slice(0,7);
 const s={now,day,month,available:{},catalog:null,jobs:null,finance:null,marketing:null,traffic:null,integration:{configured:!!(env.MELI_AFFILIATE_OFFERS&&(env.MELI_ACCESS_TOKEN||(env.MELI_CLIENT_ID&&env.MELI_CLIENT_SECRET&&env.MELI_TOKEN_KEY)))}};
 async function read(key,fn){try{s[key]=await fn();s.available[key]=true}catch{s.available[key]=false}}
 await read('catalog',async()=>{site ??= await readSite(db);const valid=validSite(site),p=site.products;return {revision:site.revision,total:p.length,visible:p.filter(x=>x.visible).length,hidden:p.filter(x=>!x.visible).length,illustrative:p.filter(x=>x.visible&&x.image.startsWith('https://images.unsplash.com/')).length,valid,media:valid?await mediaExists(db,site):null}});
 await Promise.all([
 read('jobs',async()=>{const [rules,heartbeat,backup]=await Promise.all([db.prepare('SELECT job,enabled,status,detail,lock_until FROM job_rules').all(),db.prepare('SELECT checked FROM job_heartbeat WHERE id=1').first(),db.prepare('SELECT MAX(created) AS latest FROM job_backups').first()]);return {rules:rules.results,heartbeat:heartbeat?.checked||0,backupAt:backup?.latest||0}}),
 read('finance',async()=>{await ensureFinance(db);const [r,g]=await Promise.all([db.prepare("SELECT COALESCE(SUM(CASE WHEN status='received' AND substr(cash_date,1,7)=? THEN amount ELSE 0 END),0) AS received,COALESCE(SUM(CASE WHEN status='paid' AND substr(cash_date,1,7)=? THEN amount ELSE 0 END),0) AS paid,COALESCE(SUM(CASE WHEN status='approved' THEN amount ELSE 0 END),0) AS approved,COALESCE(SUM(CASE WHEN status='pending' THEN amount ELSE 0 END),0) AS pending FROM finance_entries").bind(month,month).first(),db.prepare('SELECT amount FROM finance_goals WHERE month=?').bind(month).first()]);return {...r,net:r.received-r.paid,goal:g?.amount||0}}),
 read('marketing',async()=>{await ensureMarketing(db);const {results}=await db.prepare('SELECT status,date,target FROM marketing_campaigns').all();const active=results.filter(c=>c.status==='active');return {active:active.length,total:results.length,overdue:results.filter(c=>c.status==='planned'&&c.date<day).length,invalidTarget:site?active.filter(c=>c.target!=='catalog'&&!site.products.some(p=>p.id===c.target&&p.visible)).length:null}}),
 read('traffic',async()=>{const minute=Math.floor(now/60000);const {results}=await db.prepare('SELECT event,SUM(total) AS total FROM traffic WHERE minute BETWEEN ? AND ? GROUP BY event').bind(minute-10079,minute).all();const clicks=results.filter(r=>r.event!=='view');const top=clicks.filter(r=>site?.products.some(p=>p.id===r.event&&p.visible)).sort((a,b)=>b.total-a.total)[0];return {views:results.find(r=>r.event==='view')?.total||0,clicks:clicks.reduce((sum,r)=>sum+r.total,0),top:top?{name:site.products.find(p=>p.id===top.event).name,clicks:top.total}:null}})
 ]);
 const weekly=await weeklyOperation(db,site,now);
 return {...s,weekly,alerts:evaluate(s)};
}
export async function ensureReports(db){await db.prepare('CREATE TABLE IF NOT EXISTS intelligence_reports (id TEXT PRIMARY KEY, created INTEGER NOT NULL, content TEXT NOT NULL)').run()}
export async function saveReport(env,id){const snapshot=await collect(env);const db=env.TRAFFIC_DB;await ensureReports(db);await db.batch([db.prepare('INSERT INTO intelligence_reports(id,created,content) VALUES(?,?,?)').bind(id,snapshot.now,JSON.stringify(snapshot)),db.prepare('DELETE FROM intelligence_reports WHERE id NOT IN (SELECT id FROM intelligence_reports ORDER BY created DESC,id DESC LIMIT 14)')]);return snapshot}
