import { PANEL_PREVIEW } from '../../assets/panel-navigation-model.js';
import { eventAgents } from '../../lib/agent-policy.js';
const reply=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'private, no-store'}});
export async function onRequest({env,request}){
 if(new URL(request.url).origin!==PANEL_PREVIEW)return reply({},404);
 const db=env.TRAFFIC_DB, since=Date.now()-86400000;
 if(request.method==='POST'){
  if(request.headers.get('Origin')!==PANEL_PREVIEW||request.headers.get('Content-Type')!=='application/json')return reply({},403);
  const {slot,decision}=await request.json().catch(()=>null)||{};
  if(!Number.isSafeInteger(slot)||!['question','action','skip'].includes(decision))return reply({},400);
  const result=await db.prepare("UPDATE editorial_drafts SET decision=? WHERE slot=? AND decision='pending'").bind(decision,slot).run();
  return reply({},result.meta.changes===1?200:409);
 }
 if(request.method!=='GET')return reply({},405);
 const read=async(sql,...args)=>{
  try{let q=db.prepare(sql);if(args.length)q=q.bind(...args);return (await q.all()).results;}
  catch{return null;}
 };
 const [clock,drafts,agents,runs,queue,proposals]=await Promise.all([
  read('SELECT seen,state FROM editorial_clock WHERE id=1'),
  read("SELECT * FROM editorial_drafts WHERE decision='pending' OR slot IN (SELECT slot FROM editorial_drafts ORDER BY slot DESC LIMIT 7) ORDER BY slot DESC"),
  read(`SELECT a.id,a.name,a.enabled,a.last_run,a.interval_minutes,COUNT(s.log_id) AS n,
  SUM(CASE WHEN s.log_id IS NOT NULL AND l.status='error' THEN 1 ELSE 0 END) AS errors
  FROM ai_agents a LEFT JOIN ai_logs l ON a.id=l.agent_id AND l.created_at>=?
  LEFT JOIN ai_log_sources s ON s.log_id=l.id AND s.source='scheduled' GROUP BY a.id ORDER BY a.name`,since),
  read("SELECT COUNT(*) AS n,MAX(finished_at) AS last,SUM(CASE WHEN status='error' THEN 1 ELSE 0 END) AS errors FROM ai_worker_runs WHERE source='scheduled' AND finished_at>=?",since),
  read("SELECT status,COUNT(*) AS n FROM ai_publish_queue WHERE status='scheduled' GROUP BY status"),
  read("SELECT status,COUNT(*) AS n FROM ai_proposals WHERE created_at>=? GROUP BY status",since)
 ]);
 return reply({clock:clock?.[0],drafts,agents:agents?.map(a=>({...a,event:eventAgents.has(a.id)})),runs:runs?.[0],queue,proposals});
}
