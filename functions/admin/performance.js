import {ensureTeam,AGENT_DEFS} from '../../lib/ai-team.js';
const reply=(value,status=200)=>Response.json(value,{status,headers:{'Cache-Control':'no-store'}});
async function dashboard(db){
 await ensureTeam(db);
 await db.batch([
 db.prepare(`CREATE TRIGGER IF NOT EXISTS capture_agent_sample AFTER INSERT ON ai_logs BEGIN INSERT OR IGNORE INTO agent_samples(id,agent_id,created_at,status,duration_ms) VALUES(NEW.id,NEW.agent_id,NEW.created_at,NEW.status,NEW.duration_ms); END`),
 db.prepare('INSERT OR IGNORE INTO agent_samples(id,agent_id,created_at,status,duration_ms) SELECT id,agent_id,created_at,status,duration_ms FROM ai_logs')
 ]);
 const since=Date.now()-30*86400000;
 const [goals,metrics,logs,ratings,first]=await db.batch([
 db.prepare('SELECT * FROM agent_goals'),
 db.prepare("SELECT agent_id,count(*) runs,sum(status='ok') ok,sum(status='warning') warnings,sum(status='blocked') blocked,sum(status='error') errors,count(rating) rated,sum(rating) useful FROM agent_samples WHERE created_at>=? GROUP BY agent_id").bind(since),
 db.prepare('SELECT l.*,s.rating,s.arm FROM ai_logs l JOIN agent_samples s ON s.id=l.id ORDER BY l.created_at DESC LIMIT 80'),
 db.prepare('SELECT agent_id,status,duration_ms,rating,arm FROM (SELECT *,row_number() OVER(PARTITION BY agent_id ORDER BY created_at DESC) pos FROM agent_samples WHERE rating IS NOT NULL) WHERE pos<=200 ORDER BY created_at DESC'),
 db.prepare('SELECT min(created_at) start FROM agent_samples')]);
 return reply({agents:AGENT_DEFS.map(({id,name,role})=>({id,name,role,target:5,quality:80,learning:1,runs:0,ok:0,rated:0,useful:0,...goals.results.find(g=>g.agent_id===id),...metrics.results.find(m=>m.agent_id===id)})),logs:logs.results,ratings:ratings.results,start:first.results[0].start});
}
export async function onRequestGet({env}){
 try{return await dashboard(env.TRAFFIC_DB)}catch{return reply({error:'Indicadores indisponíveis.'},503)}
}
export async function onRequestPost({request,env}){
 if(request.headers.get('Origin')!==new URL(request.url).origin||request.headers.get('Content-Type')!=='application/json')return reply({},403);
 const raw=await request.text();
 const b=raw.length<1000&&await Promise.resolve().then(()=>JSON.parse(raw)).catch(()=>null);
 if(!b||!AGENT_DEFS.some(a=>a.id===b.id))return reply({},400);
 const db=env.TRAFFIC_DB;
 try{
  await ensureTeam(db);
  if(b.action==='goal'&&Number.isInteger(b.target)&&b.target>=1&&b.target<=10000&&Number.isInteger(b.quality)&&b.quality>=1&&b.quality<=100&&[0,1].includes(b.learning)){
   await db.prepare('INSERT OR REPLACE INTO agent_goals(agent_id,target,quality,learning) VALUES(?,?,?,?)').bind(b.id,b.target,b.quality,b.learning).run();
  }else if(b.action==='rate'&&typeof b.log==='string'&&[0,1,null].includes(b.rating)){
   const r=await db.prepare("UPDATE agent_samples SET rating=? WHERE id=? AND agent_id=? AND status IN ('ok','warning') AND id IN (SELECT id FROM ai_logs)").bind(b.rating,b.log,b.id).run();
   if(!r.meta.changes)return reply({},409);
  }else return reply({},400);
  return await dashboard(db);
 }catch{return reply({},503)}
}