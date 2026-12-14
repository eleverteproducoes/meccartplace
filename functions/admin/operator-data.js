import { REVIEW_PREVIEW } from '../../lib/review-dedupe.js';
import { dailyQueue, requiresReview } from '../../lib/operator-queue.js';
import { dailyBulletin, readStoreAutopilot } from '../../lib/store-autopilot.js';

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
export async function onRequestGet({ env, request }) {
  const db = env.TRAFFIC_DB;
  const headers = { 'Cache-Control': 'no-store' };
  if (!db) return Response.json({ error: 'Banco indisponível.' }, { status: 503, headers });
  const [queue, autopilot] = await Promise.all([dailyQueue(db,Date.now(),undefined,{dedupe:Boolean(request&&new URL(request.url).origin===REVIEW_PREVIEW)}), readStoreAutopilot(db).catch(() => null)]);
  const [bulletin,executive]=await Promise.all([dailyBulletin(db, requiresReview, queue.now).catch(()=>null),overview(db,queue.now).catch(()=>null)]);
  return Response.json({ ...queue, autopilot, bulletin, executive }, { headers });
}
