import {readSite} from './site.js';
import {ERP_REVIEW_PREVIEW,ensurePriceReview} from './erp-price-review.js';
import {scheduledPricesAllowed} from './automatic-price-control.js';
import {inspectReference} from './offer-reference-audit.js';
import {syncEvent,ensureErp,priceStatements,partnerOf} from './erp.js';
import {readStoreAutopilot} from './store-autopilot.js';
export async function runErpCycle(env,now=Date.now()){
 const db=env.TRAFFIC_DB;
 if((await readStoreAutopilot(db)).emergency_stop)return {held:true};
 await ensureErp(db);
 const strict=env.MELI_OAUTH_ORIGIN===ERP_REVIEW_PREVIEW;
 if(strict)await ensurePriceReview(db);
 const row=await db.prepare("SELECT policy_value v FROM company_policies WHERE policy_key='price_max_age_hours'").first();
 const cutoff=now-Math.min(24,Math.max(1,Number(row?.v)||6))*3600000;
 const products=(await readSite(db)).products.filter(p=>p.visible&&partnerOf(p.link));
 for(const p of products.slice(0,30)){
 await db.prepare(`INSERT INTO agent_tasks(id,issued_by,department,task_type,reference_id,payload_json,priority,status)
 SELECT ?,'ceo','pricing','confirm_offer_price',?,?,1,'pending'
 WHERE NOT EXISTS(SELECT 1 FROM offer_price_history WHERE product_id=? AND affiliate_link=? AND checked_at BETWEEN ? AND ?)
 AND NOT EXISTS(SELECT 1 FROM agent_tasks WHERE department='pricing' AND task_type='confirm_offer_price' AND reference_id=? AND (status IN ('pending','running') OR (status='failed' AND updated_at>datetime('now','-6 hours'))) AND CASE WHEN json_valid(payload_json) THEN json_extract(payload_json,'$.link')=? ELSE 0 END)`)
 .bind(crypto.randomUUID(),p.id,JSON.stringify({link:p.link,name:p.name}),p.id,p.link,cutoff,now,p.id,p.link).run();
 }
 const tasks=await db.prepare("SELECT * FROM agent_tasks WHERE department='pricing' AND task_type='confirm_offer_price' AND status='pending' ORDER BY priority,created_at LIMIT 2").all();
 let checked=0;
 for(const task of tasks.results){
 const claim=await db.prepare("UPDATE agent_tasks SET status='running',attempts=coalesce(attempts,0)+1,updated_at=datetime('now') WHERE id=? AND status='pending' AND EXISTS(SELECT 1 FROM store_autopilot_settings WHERE id=1 AND emergency_stop=0)").bind(task.id).run();
 if(!claim.meta.changes)continue;
 checked++;
 try{
 const p=products.find(p=>p.id===task.reference_id&&p.link===JSON.parse(task.payload_json).link);
 if(!p)throw Error('link_changed');
 const obs=await inspectReference(p.link,p.name);
 if(obs.result!=='available'||!Number.isSafeInteger(obs.amount)||obs.amount<=0)throw Error(obs.result||'unknown');
 if((await readStoreAutopilot(db)).emergency_stop)throw Error('held');
 if(!(await readSite(db)).products.some(x=>x.visible&&x.id===p.id&&x.link===p.link))throw Error('link_changed');
 if((await db.prepare("SELECT status FROM agent_tasks WHERE id=?").bind(task.id).first())?.status==='running')
 await db.batch(priceStatements(db,p,obs.amount,partnerOf(p.link),'erp-orchestrator',Date.now(),undefined,strict));
 }catch(e){
 const code=['unavailable','gone','changed','unsupported','link_changed','held'].includes(e.message)?e.message:'unknown';
 await db.batch([
 db.prepare("UPDATE agent_tasks SET status='failed',last_error=?,updated_at=datetime('now') WHERE id=? AND status='running'").bind(code,task.id),
 db.prepare("INSERT INTO decision_logs(id,agent_name,department,task_id,reference_id,input_summary,decision_json,confidence_score,outcome_status,feedback_notes) SELECT ?,'priceintel','pricing',?,?,'Verificação de preço',?,0,'error',? WHERE changes()>0").bind(crypto.randomUUID(),task.id,task.reference_id,JSON.stringify({code}),code)]);
 }
 }
 return {checked};
}
export async function scheduledErp(env){
 const db=env.TRAFFIC_DB;
 try{
  if(!await scheduledPricesAllowed(env))return {paused:true};
  const cycle=await runErpCycle(env);
  if(cycle.held)await ensureErp(db);
  await syncEvent(db,'worker',cycle.checked||0,cycle.held?'held':'ok').run();
 }catch(error){
  await ensureErp(db);
  await syncEvent(db,'worker',0,'error').run();
  throw error;
 }
}
