import {AGENT_DEFS} from '../../lib/ai-team.js';
import {ensureFinance} from '../../lib/finance.js';
import {ensureMarketing} from '../../lib/marketing.js';
import {compatible,fresh,baseline,types,signal} from '../../assets/trial-model.js';
const reply=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store'}});
async function read(db){
 const [campaigns,tests,goals]=await db.batch([
 db.prepare(`WITH traffic AS (SELECT campaign,sum(CASE WHEN event='view' THEN total ELSE 0 END) views,sum(CASE WHEN event!='view' THEN total ELSE 0 END) clicks FROM marketing_metrics GROUP BY campaign),
 cash AS (SELECT coalesce(s.campaign_id,x.campaign_id) campaign,count(*) entries,
 sum(e.status='received') receipts,sum(e.status NOT IN ('paid','received','cancelled')) pending,
 sum(CASE WHEN e.status='received' THEN e.amount ELSE 0 END) received,sum(CASE WHEN e.status='paid' THEN e.amount ELSE 0 END) paid
 FROM finance_entries e LEFT JOIN finance_commission_sources s ON e.id=s.entry_id LEFT JOIN finance_expense_sources x ON e.id=x.entry_id GROUP BY coalesce(s.campaign_id,x.campaign_id))
 SELECT c.*,coalesce(views,0) views,coalesce(clicks,0) clicks,coalesce(entries,0) entries,coalesce(receipts,0) receipts,coalesce(pending,0) pending,coalesce(received,0) received,coalesce(paid,0) paid FROM marketing_campaigns c LEFT JOIN traffic t ON t.campaign=c.id LEFT JOIN cash f ON f.campaign=c.id ORDER BY c.created DESC`),
 db.prepare('SELECT * FROM commercial_trials ORDER BY created DESC'),
 db.prepare('SELECT agent_id FROM agent_goals WHERE learning=0')]);
 const map=new Map(campaigns.results.map(c=>[c.id,c]));
 return {campaigns:campaigns.results,agents:AGENT_DEFS.map(({id,name})=>({id,name,paused:goals.results.some(g=>g.agent_id===id)})),tests:tests.results.map(t=>({...t,current:signal(t,map.get(t.a),map.get(t.b))}))};
}
export async function onRequest({env,request}){
 const db=env.TRAFFIC_DB;
 if(request.method!=='GET'&&(request.method!=='POST'||request.headers.get('Origin')!==new URL(request.url).origin||request.headers.get('Content-Type')!=='application/json'))return reply({},403);
 try{
 await ensureFinance(db);await ensureMarketing(db);
 await db.batch([db.prepare('CREATE TABLE IF NOT EXISTS agent_goals(agent_id TEXT PRIMARY KEY,target INTEGER NOT NULL,quality INTEGER NOT NULL,learning INTEGER NOT NULL)'),
 db.prepare("CREATE TABLE IF NOT EXISTS commercial_trials(id TEXT PRIMARY KEY,agent TEXT,kind TEXT,hypothesis TEXT,a TEXT,b TEXT,base_a TEXT,base_b TEXT,created INTEGER,state TEXT,stamp TEXT,reviewed INTEGER)")]);
 const data=await read(db);
 if(request.method==='GET')return reply(data);
 const raw=await request.text();if(raw.length>2500)return reply({},400);
 const p=JSON.parse(raw);let r;
 if(p.action==='create'){
 const [a,b]=[p.a,p.b].map(id=>data.campaigns.find(c=>c.id===id));
 if(!compatible(a,b)||!fresh(a)||!fresh(b)||!data.agents.some(x=>x.id===p.agent)||typeof p.kind!=='string'||!Object.hasOwn(types,p.kind)||typeof p.hypothesis!=='string'||!p.hypothesis.trim()||p.hypothesis.length>400)return reply({},400);
 r=await db.prepare(`INSERT INTO commercial_trials SELECT ?,?,?,?,?,?,?,?,?,'running',NULL,NULL WHERE NOT EXISTS(SELECT 1 FROM commercial_trials WHERE a IN (?,?) OR b IN (?,?)) AND (SELECT count(*) FROM marketing_campaigns WHERE status='planned' AND ((id=? AND version=?) OR (id=? AND version=?)))=2`).bind(crypto.randomUUID(),p.agent,p.kind,p.hypothesis.trim(),a.id,b.id,baseline(a),baseline(b),Date.now(),a.id,b.id,a.id,b.id,a.id,a.version,b.id,b.version).run();
 }else{
 const t=data.tests.find(t=>t.id===p.id);
 if(!t||!['accepted','rejected','stopped'].includes(p.action)||t.state!=='running'||(p.action!=='stopped'&&(!['A','B'].includes(t.current.result)||p.stamp!==t.current.stamp)))return reply({},409);
 r=await db.prepare("UPDATE commercial_trials SET state=?,stamp=?,reviewed=? WHERE id=? AND state='running'").bind(p.action,t.current.stamp,Date.now(),t.id).run();
 }
 if(!r.meta.changes)return reply({},409);
 return reply(await read(db));
 }catch{return reply({},503)}
}