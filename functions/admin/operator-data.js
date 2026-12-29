import { humanPublicationRequired } from '../../lib/human-publication-policy.js';
import { REVIEW_PREVIEW } from '../../lib/review-dedupe.js';
import { dailyQueue, requiresReview, selectOnlyDb } from '../../lib/operator-queue.js';
import { dailyBulletin, effectiveAutopilot, readStoreAutopilot, validateStoreRules } from '../../lib/store-autopilot.js';

import { today } from '../../assets/finance-model.js';

async function overview(db,now){
 const month=today().slice(0,7);
 const first=(sql,...args)=>db.prepare(sql).bind(...args).first().catch(()=>null);
 const [heartbeat,team,cash,leader,trials,open]=await Promise.all([
  first('SELECT checked FROM job_heartbeat WHERE id=?',1),
  first(`SELECT count(*) runs,sum(status='ok') good,count(rating) rated,sum(rating) useful,count(distinct agent_id) agents FROM agent_samples WHERE created_at>=?`,now-30*86400000),
  first(`SELECT count(*) movements,sum(CASE WHEN status='received' THEN amount ELSE -amount END) net FROM finance_entries WHERE status IN ('paid','received') AND substr(cash_date,1,7)=?`,month),
  first(`SELECT c.name,c.id,sum(CASE WHEN e.status='received' THEN e.amount ELSE -e.amount END) balance FROM finance_entries e
   LEFT JOIN finance_commission_sources s ON s.entry_id=e.id LEFT JOIN finance_expense_sources x ON x.entry_id=e.id
   JOIN marketing_campaigns c ON c.id=coalesce(s.campaign_id,x.campaign_id)
   WHERE e.status IN ('received','paid') AND substr(e.cash_date,1,7)=? GROUP BY c.id ORDER BY balance DESC,c.id LIMIT 1`,month).then(x=>x||null),
  first('SELECT count(*) total FROM commercial_trials WHERE state=?','running'),
  first("SELECT count(*) total FROM ceo_memory WHERE outcome IS NULL AND choice!=?",'reject')
 ]);
 return {month,heartbeat,team,cash,leader,trials,open};
}
// Preview GET must not initialize or repair persistent state. Missing input
// stays unknown, while a successful query of an empty table can report zero.
async function readOnlyAutopilot(db){
 const row=await db.prepare('SELECT * FROM store_autopilot_settings WHERE id=1').first();
 if(!row)return null;
 const {rules_json,...settings}=row;
 let rules;
 try{const raw=JSON.parse(rules_json);rules=validateStoreRules(raw);if(!rules&&raw&&typeof raw==='object'&&!Array.isArray(raw)&&Object.keys(raw).length===0)rules={minTicketCents:null,preferredPlatform:'',voice:''};}catch{return null;}
 if(!rules)return null;
 return {...settings,rules};
}

async function readOnlyBulletin(db,queue){
 const day=today(new Date(queue.now));
 const start=Date.parse(day+'T00:00:00-03:00');
 const load=async fn=>{try{return await fn();}catch{return null;}};
 const [activity,traffic,finance,automatic]=await Promise.all([
  load(async()=>(await db.prepare(`SELECT l.agent_id,l.title,l.status,l.created_at FROM ai_logs l
    WHERE l.created_at BETWEEN ? AND ? ORDER BY l.created_at DESC LIMIT 10`).bind(start,queue.now).all()).results),
  load(()=>db.prepare("SELECT COALESCE(SUM(total),0) AS clicks FROM traffic WHERE minute BETWEEN ? AND ? AND event<>'view'")
    .bind(Math.floor(start/60000),Math.floor(queue.now/60000)).first()),
  load(()=>db.prepare(`SELECT
    SUM(CASE WHEN status='estimated' AND event_date=? THEN amount END) AS estimated,
    SUM(CASE WHEN status IN ('approved','received') AND event_date=? THEN amount END) AS confirmed,
    SUM(CASE WHEN status='received' AND cash_date=? THEN amount END) AS received
    FROM finance_entries WHERE kind='commission' AND (event_date=? OR cash_date=?)`).bind(day,day,day,day,day).first()),
  load(()=>db.prepare('SELECT COUNT(*) AS total FROM store_autopilot_actions WHERE day=?').bind(day).first())
 ]);
 const pending=queue.reviews?.items.map(({id,title,kind})=>({id,title,kind}))??null;
 return {day,activity,clicks:traffic?.clicks??null,finance,pending,automatic:automatic?.total??null};
}

export async function onRequestGet({ env, request }) {
  const db = env.TRAFFIC_DB;
  const headers = { 'Cache-Control': 'no-store' };
  if (!db) return Response.json({ error: 'Banco indisponível.' }, { status: 503, headers });
  const preview=Boolean(request&&new URL(request.url).origin===REVIEW_PREVIEW);
  const readonly=preview?selectOnlyDb(db):db;
  const requireHuman=humanPublicationRequired(env,request);
  const [queue, autopilot] = await Promise.all([
    dailyQueue(readonly,Date.now(),undefined,{dedupe:preview,readOnly:preview}),
    (preview?readOnlyAutopilot(readonly).then(settings=>effectiveAutopilot(settings,requireHuman)):readStoreAutopilot(db,{requireHuman})).catch(()=>null),
  ]);
  const [bulletin,executive]=await Promise.all([
    (preview?readOnlyBulletin(readonly,queue):dailyBulletin(db,requiresReview,queue.now)).catch(()=>null),
    overview(readonly,queue.now).catch(()=>null),
  ]);
  return Response.json({ ...queue, autopilot, bulletin, executive }, { headers });
}
