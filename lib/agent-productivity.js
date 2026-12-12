import { today } from '../assets/finance-model.js';

const activityWindow = 7*86400000;

export function activitySchema(db) {
 return [
  db.prepare(`CREATE TABLE IF NOT EXISTS ai_activity_hours (
    agent_id TEXT NOT NULL,hour INTEGER NOT NULL,status TEXT NOT NULL,total INTEGER NOT NULL,
    PRIMARY KEY(hour,agent_id,status))`),
  db.prepare(`CREATE TRIGGER IF NOT EXISTS ai_activity_insert AFTER INSERT ON ai_logs BEGIN
    INSERT INTO ai_activity_hours(agent_id,hour,status,total)
     VALUES(NEW.agent_id,CAST(NEW.created_at/3600000 AS INTEGER),NEW.status,1)
     ON CONFLICT(hour,agent_id,status) DO UPDATE SET total=total+1;
   END`),
  db.prepare(`INSERT OR IGNORE INTO ai_activity_hours(agent_id,hour,status,total)
    SELECT agent_id,CAST(created_at/3600000 AS INTEGER) AS hour,status,COUNT(*)
    FROM ai_logs WHERE created_at>=? GROUP BY agent_id,hour,status`).bind(Date.now()-activityWindow),
 ];
}

export async function agentActivity(db,now=Date.now()) {
 const days=Array.from({length:7},(_,i)=>today(new Date(now-(6-i)*86400000)));
 const [buckets,recent]=await Promise.all([
  db.prepare(`SELECT agent_id,hour,status,total FROM ai_activity_hours WHERE hour BETWEEN ? AND ?`)
   .bind(Math.floor((now-activityWindow)/3600000),Math.floor(now/3600000)).all(),
  db.prepare(`SELECT * FROM (
   SELECT id,agent_id,created_at,status,title,detail,duration_ms,
    ROW_NUMBER() OVER (PARTITION BY agent_id ORDER BY created_at DESC,id DESC) AS position
   FROM ai_logs) WHERE position<=8 ORDER BY created_at DESC,id DESC`).all(),
 ]);
 const activity={};
 const dayByHour=new Map();
 const profile=id=>activity[id]??={days:days.map(date=>({date,ok:0,warning:0,failed:0,other:0})),logs:[]};
 for(const row of buckets.results){
  if(!dayByHour.has(row.hour))dayByHour.set(row.hour,today(new Date(row.hour*3600000)));
  const item=profile(row.agent_id).days.find(day=>day.date===dayByHour.get(row.hour));
  if(!item)continue;
  const key=['ok','warning'].includes(row.status)?row.status:['error','blocked'].includes(row.status)?'failed':'other';
  item[key]+=row.total;
 }
 for(const {position,...log} of recent.results)profile(log.agent_id).logs.push(log);
 return {days,byAgent:activity};
}
