import {visibleQueueScope,readPublishedQueueSite} from '../../lib/review-product-scope.js';
import {ERP_REVIEW_PREVIEW,ensurePriceReview,priceReviewRows,decidePriceSelection,validReviewSelection} from '../../lib/erp-price-review.js';
import {ensureErp} from '../../lib/erp.js';
import {runErpCycle} from '../../lib/erp-orchestrator.js';
import { readSite } from '../../lib/site.js';
import {decideSalesMeta} from '../../lib/erp-sales-review.js';
import {humanDecisionActorFor} from './_middleware.js';
const respond = (body, status = 200) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });

export async function onRequestGet({ env,request }) {
  const db = env.TRAFFIC_DB;
  if (!db) return respond({ error: 'Banco indisponivel.' }, 503);
  await ensureErp(db);
  try{await ensurePriceReview(db)}catch{return respond({error:'Revisão de preços indisponível.'},503)}
  const salesReview=request?.url&&new URL(request.url).origin===ERP_REVIEW_PREVIEW;
  const [policies, tasks, site] = await Promise.all([
    db.prepare("SELECT policy_key, policy_value, description, updated_at FROM company_policies WHERE policy_key IN ('price_max_age_hours','auto_reply_meta_enabled') ORDER BY policy_key").all(),
    db.prepare('SELECT id, issued_by, department, task_type, reference_id, status, attempts, last_error, created_at, updated_at FROM agent_tasks ORDER BY created_at DESC LIMIT 30').all(),
    (salesReview?readPublishedQueueSite(db,{allowRevisionZero:true}):readSite(db)).catch(() => salesReview?null:({products:[]})),
  ]);
  const requestedDecision=request?.url?new URL(request.url).searchParams.get('decisao'):null;
  if(requestedDecision!==null&&(!requestedDecision||requestedDecision.length>128))return respond({error:'Decisão inválida.'},400);
  if(!site)return respond({error:'Vitrine vigente indisponível. Não foi possível classificar cotações.'},503);
  const visibility=salesReview?visibleQueueScope(new URL(request.url).searchParams.get('vitrine')):'all';
  const decisions=await priceReviewRows(db,site,Date.now(),null,{salesReview,requireOfficialIdentity:salesReview,visibility});
  if(requestedDecision&&!decisions.some(x=>x.id===requestedDecision)){const exact=await priceReviewRows(db,site,Date.now(),requestedDecision,{salesReview,requireOfficialIdentity:salesReview});if(!exact.length)return respond({error:'Decisão não encontrada.'},404);decisions.unshift(...exact);}
  const products = (site?.products || []).filter(p => p.visible).map(p => ({id:p.id,name:p.name,link:p.link}));
  const catalogProducts=salesReview?site.products.map(({id,name,visible})=>({id,name,visible})):null;
  const sync=(await db.prepare("SELECT source,at_ms,total,state FROM erp_sync").all()).results;
  return respond({ sync, keyConfigured:Boolean(env.SYNC_PRICE_KEY),serverTime:Date.now(), requestedDecision,...(salesReview?{visibility,catalogProducts}:{}),policies: policies.results, tasks: tasks.results, decisions, products });
}

export async function onRequestPost({ env, request, data }) {
  if (request.headers.get('Origin') !== new URL(request.url).origin || request.headers.get('Content-Type') !== 'application/json')
    return respond({ error: 'Origem ou formato invalido.' }, 403);
  let input;
  try { input = await request.json(); } catch { return respond({ error: 'JSON invalido.' }, 400); }
  const db = env.TRAFFIC_DB;
  if (!db) return respond({ error: 'Banco indisponivel.' }, 503);

  const preview=new URL(request.url).origin===ERP_REVIEW_PREVIEW;
  // The retired global approval remains blocked regardless of session or schema.
  if(!preview)await ensureErp(db);
  if(input?.action==='approve_all_pricing')return respond({error:'Selecione as cotações exatas antes de aprovar. Atualize a página.'},409);
  const selected=input?.action==='approve_selected_pricing';
  const evaluation=input?.action==='evaluate_decision';
  const actor=preview&&(selected||evaluation)?humanDecisionActorFor(data,request,db):data?.erpApprovalActor;
  if(preview&&(selected||evaluation)&&!actor)return respond({error:'Entre no painel com sua sessão administrativa para decidir.'},403);
  if(preview&&evaluation&&(typeof input.id!=='string'||!input.id.length||input.id.length>128||!['approved','rejected'].includes(input.outcome_status)))return respond({error:'Confira a ação e os valores.'},400);
  if(preview)await ensureErp(db);
  const department=evaluation&&typeof input.id==='string'?(await db.prepare('SELECT department FROM decision_logs WHERE id=?').bind(input.id).first())?.department:null;
  const individual=department==='pricing';
  if(selected||individual){
    if(!actor)return respond({error:'Entre no painel com sua sessão administrativa para decidir.'},403);
    const selection=selected?input.rows:[{id:input.id,fingerprint:input.fingerprint}];
    const decision=selected?'approved':input.outcome_status;
    if(input.confirmed!==true||!validReviewSelection(selection)||!['approved','rejected'].includes(decision))
      return respond({error:'Confirme os registros selecionados e suas versões.'},400);
    try{
      const result=await decidePriceSelection(db,selection,{actor,decision,exact:individual&&input.review_scope==='exact',requireOfficialIdentity:preview,visibility:preview?visibleQueueScope(input?.review_list):'all'});
      return result.status===200?respond({ok:true,...(decision==='approved'?{approved:result.count}:{rejected:result.count})}):
        respond({error:'A cotação, o anúncio, a lista ou a versão mudou. Nenhuma decisão foi aplicada. Atualize a página.'},result.status);
    }catch{return respond({error:'Não foi possível confirmar o lote. Consulte o histórico antes de repetir.'},503);}
  }
  if(preview&&evaluation){
    if(input.confirmed!==true)return respond({error:'Confirme a decisão exata.'},400);
    try{
      const status=await decideSalesMeta(db,{id:input.id,fingerprint:input.fingerprint,decision:input.outcome_status,notes:input.feedback_notes,actor});
      return status===200?respond({ok:true}):respond({error:'Registro ou versão indisponível. Atualize a decisão antes de confirmar.'},status);
    }catch{return respond({error:'Não foi possível registrar a decisão. Consulte o histórico antes de repetir.'},503);}
  }
  if(input?.action==='cycle')return respond(await runErpCycle(env));
  if(input?.action==='confirm_price')return respond({error:'Use a Conferência rápida na Fila de Hoje; registre a cotação pendente e depois revise a decisão exata.'},409);
  let r;
  if(input?.action==='update_policy'&&typeof input.policy_value==='string'&&(
    input.policy_key==='price_max_age_hours'&&/^([1-9]|1[0-9]|2[0-4])$/.test(input.policy_value)||
    input.policy_key==='auto_reply_meta_enabled'&&['true','false'].includes(input.policy_value))){
    r=await db.prepare("UPDATE company_policies SET policy_value=?,updated_at=datetime('now') WHERE policy_key=?").bind(input.policy_value,input.policy_key).run();
  }else if(input?.action==='retry_task'&&typeof input.id==='string'){
    r=await db.prepare("UPDATE agent_tasks SET status='pending',last_error=NULL,updated_at=datetime('now') WHERE id=? AND status='failed' AND department='pricing' AND task_type='confirm_offer_price'").bind(input.id).run();
  }else if(input?.action==='evaluate_decision'&&typeof input.id==='string'&&['approved','rejected'].includes(input.outcome_status)){
    r=await db.prepare("UPDATE decision_logs SET outcome_status=?,feedback_notes=?,evaluated_at=datetime('now') WHERE id=? AND outcome_status='pending' AND department='sales_meta'")
      .bind(input.outcome_status,String(input.feedback_notes||'').slice(0,400),input.id).run();
  }else return respond({error:'Confira a ação e os valores.'},400);
  return r.meta.changes?respond({ok:true}):respond({error:'Registro alterado. Atualize a lista.'},409);
}

