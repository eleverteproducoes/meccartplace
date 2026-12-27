import {ensureErp,priceStatements} from '../../lib/erp.js';
import {runErpCycle} from '../../lib/erp-orchestrator.js';
import {cents,MAX_CENTS} from '../../assets/finance-model.js';
import { readSite } from '../../lib/site.js';
import {ERP_REVIEW_PREVIEW,ensurePriceReview,priceReviewRows,decidePriceSelection,validReviewSelection} from '../../lib/erp-price-review.js';
const respond = (body, status = 200) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });

export async function onRequestGet({ env, request }) {
  const db = env.TRAFFIC_DB;
  if (!db) return respond({ error: 'Banco indisponivel.' }, 503);
  await ensureErp(db);
  const [policies, tasks, decisions, site] = await Promise.all([
    db.prepare("SELECT policy_key, policy_value, description, updated_at FROM company_policies WHERE policy_key IN ('price_max_age_hours','auto_reply_meta_enabled') ORDER BY policy_key").all(),
    db.prepare('SELECT id, issued_by, department, task_type, reference_id, status, attempts, last_error, created_at, updated_at FROM agent_tasks ORDER BY created_at DESC LIMIT 30').all(),
    db.prepare('SELECT id, agent_name, department, reference_id, input_summary, decision_json, confidence_score, outcome_status, feedback_notes, created_at FROM decision_logs ORDER BY created_at DESC LIMIT 30').all(),
    readSite(db).catch(() => ({ products: [] })),
  ]);
  const preview=request&&new URL(request.url).origin===ERP_REVIEW_PREVIEW;
  let review=decisions.results;
  if(preview){await ensurePriceReview(db);review=await priceReviewRows(db,site);}
  const products = (site?.products || []).filter(p => p.visible).map(p => ({ id: p.id, name: p.name, link: p.link }));
  const sync=(await db.prepare("SELECT source,at_ms,total,state FROM erp_sync").all()).results;
  return respond({ sync, keyConfigured:Boolean(env.SYNC_PRICE_KEY),serverTime:Date.now(), policies: policies.results, tasks: tasks.results, decisions: review, products });
}

export async function onRequestPost({ env, request, data }) {
  if (request.headers.get('Origin') !== new URL(request.url).origin || request.headers.get('Content-Type') !== 'application/json')
    return respond({ error: 'Origem ou formato invalido.' }, 403);
  let input;
  try { input = await request.json(); } catch { return respond({ error: 'JSON invalido.' }, 400); }
  const db = env.TRAFFIC_DB;
  if (!db) return respond({ error: 'Banco indisponivel.' }, 503);

  await ensureErp(db);
  const preview=new URL(request.url).origin===ERP_REVIEW_PREVIEW;
  if(preview){
    await ensurePriceReview(db);
    if(input?.action==='approve_all_pricing')return respond({error:'Selecione as cotações exatas antes de aprovar. Atualize a página.'},409);
    const selected=input?.action==='approve_selected_pricing';
    const individual=input?.action==='evaluate_decision'&&typeof input.id==='string'&&
      (await db.prepare('SELECT department FROM decision_logs WHERE id=?').bind(input.id).first())?.department==='pricing';
    if(selected||individual){
      if(!data?.erpApprovalActor)return respond({error:'Entre no painel com sua sessão administrativa para decidir.'},403);
      const selection=selected?input.rows:[{id:input.id,fingerprint:input.fingerprint}];
      const decision=selected?'approved':input.outcome_status;
      if(input.confirmed!==true||!validReviewSelection(selection)||!['approved','rejected'].includes(decision))
        return respond({error:'Confirme os registros selecionados e suas versões.'},400);
      try{
        const result=await decidePriceSelection(db,selection,{actor:data.erpApprovalActor,decision});
        return result.status===200?respond({ok:true,...(decision==='approved'?{approved:result.count}:{rejected:result.count})}):
          respond({error:'A cotação, o anúncio, a lista ou a versão mudou. Nenhuma decisão foi aplicada. Atualize a página.'},result.status);
      }catch{return respond({error:'Não foi possível confirmar o lote. Consulte o histórico antes de repetir.'},503);}
    }
  }
  if(input?.action==='cycle')return respond(await runErpCycle(env));
  if(input?.action==='confirm_price'){
    const amount=cents(String(input.price_brl??''));
    const p=(await readSite(db)).products.find(p=>p.visible&&p.id===input.product_id&&p.link&&p.link===input.link);
    if(!p||!amount||amount>MAX_CENTS)return respond({error:'Confira o preço e atualize o produto.'},400);
    await db.batch(priceStatements(db,p,amount,'manual','erp-manual',Date.now()));
    return respond({ok:true});
  }
  let r;
  if(input?.action==='update_policy'&&typeof input.policy_value==='string'&&(
    input.policy_key==='price_max_age_hours'&&/^([1-9]|1[0-9]|2[0-4])$/.test(input.policy_value)||
    input.policy_key==='auto_reply_meta_enabled'&&['true','false'].includes(input.policy_value))){
    r=await db.prepare("UPDATE company_policies SET policy_value=?,updated_at=datetime('now') WHERE policy_key=?").bind(input.policy_value,input.policy_key).run();
  }else if(input?.action==='retry_task'&&typeof input.id==='string'){
    r=await db.prepare("UPDATE agent_tasks SET status='pending',last_error=NULL,updated_at=datetime('now') WHERE id=? AND status='failed' AND department='pricing' AND task_type='confirm_offer_price'").bind(input.id).run();
  }else if(input?.action==='approve_all_pricing'){
    [r]=await db.batch([
      db.prepare("UPDATE decision_logs SET outcome_status='approved',feedback_notes='Aprovado em lote no ERP',evaluated_at=datetime('now') WHERE outcome_status='pending' AND department='pricing'"),
      db.prepare(`UPDATE offer_price_sources SET reference_url=(SELECT affiliate_link FROM offer_price_history WHERE offer_price_history.observation_id=offer_price_sources.observation_id LIMIT 1)
        WHERE note IN ('erp-orchestrator','win-collector') AND reference_url=''
        AND EXISTS(SELECT 1 FROM decision_logs WHERE decision_logs.id=offer_price_sources.observation_id AND department='pricing' AND outcome_status='approved')`)
    ]);
    return respond({ok:true,approved:r.meta.changes||0});
  }else if(input?.action==='evaluate_decision'&&typeof input.id==='string'&&['approved','rejected'].includes(input.outcome_status)){
    [r]=await db.batch([db.prepare("UPDATE decision_logs SET outcome_status=?,feedback_notes=?,evaluated_at=datetime('now') WHERE id=? AND outcome_status='pending' AND department IN ('pricing','sales_meta')").bind(input.outcome_status,String(input.feedback_notes||'').slice(0,400),input.id),
      db.prepare(`UPDATE offer_price_sources SET reference_url=(SELECT affiliate_link FROM offer_price_history WHERE observation_id=? LIMIT 1)
      WHERE observation_id=? AND note IN ('erp-orchestrator','win-collector')
      AND EXISTS(SELECT 1 FROM decision_logs WHERE id=? AND department='pricing' AND outcome_status='approved')`).bind(input.id,input.id,input.id)]);
  }else return respond({error:'Confira a ação e os valores.'},400);
  return r.meta.changes?respond({ok:true}):respond({error:'Registro alterado. Atualize a lista.'},409);
}

