(() => {
const $ = id => document.getElementById(id);
const ops = $('erp-sync-tab'), approvals = $('erp-decisions-tab');
if (!ops && !approvals) return;
const responsive=Boolean(approvals?.classList.contains('erp-approval-table'));
function showMsg(text, ok = true) {
  const el = $('erp-msg');
  if (!el) return;
  el.className = `alert ${ok ? 'alert-success' : 'alert-danger'} mb-3`;
  el.textContent = text;
}
let productsById=new Map(),busy=false,focusedDecision=false,pricingById=new Map(),selectedPricing=new Set();
const syncSelection=()=>{const b=$('erp-approve-all');if(responsive&&b){b.disabled=selectedPricing.size===0;b.textContent='Aprovar selecionadas ('+selectedPricing.size+')';}};
async function postErp(body) {
  if(busy)return;
  busy=true;
  showMsg('Salvando...', true);
  try {
    const res = await fetch('/admin/erp-data', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) return showMsg(`Erro ${res.status}: ${data.error || 'falha ao salvar'}`, false);
    showMsg(data.held?'Freio acionado. Nenhuma conferência realizada.':data.approved!=null?'Aprovadas em lote: '+data.approved:data.checked!=null?'Tarefas verificadas · '+data.checked:'Registro salvo.',!data.held);
    await loadErp();
  } catch (err) {
    showMsg('Erro de rede: ' + (err?.message || err), false);
  } finally {busy=false}
}
function esc(v) { return String(v ?? '').replace(/[&<>"']/g, c => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c])); }
function decisionLabel(d){
 let source,executor;
 try{const info=JSON.parse(d.decision_json);source=info?.collector;executor=info?.executor;}catch{}
 if(d.outcome_status==='approved'&&(source==='windows'||responsive&&source==='win-collector'))return 'Importada · '+({termux:'Termux / Android',other:'Outro executor'}[executor]||'Windows');
 return ({pending:'Em revisão',approved:'Aprovada',rejected:'Recusada',error:'Falha'})[d.outcome_status]||d.outcome_status;
}
function decisionText(d){
 try{
 const info=JSON.parse(d.decision_json);
 if(Number.isSafeInteger(info.amount))return [(info.amount/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'}),info.source,info.storeName,info.trustLabel,info.collector].filter(Boolean).join(' · ');
 return info.topic||info.code||d.feedback_notes||'Consultar histórico';
 }catch{return 'Detalhes indisponíveis'}
}
function decisionEvidence(d) {
  let info = {};
  try { info = JSON.parse(d.decision_json) || {}; } catch {}
  if (d.department!=='pricing') return '<span>'+esc(decisionText(d))+'</span>';
  const clean = v => typeof v==='string' ? v.trim() : '';
  const collector = clean(info.collector), source = clean(info.source);
  const collectLabels = {'browser-manual':'Conferência no navegador (manual)','win-collector':({termux:'Coletor Termux / Android',other:'Coletor local'}[info.executor]||'Coletor Windows (win-collector)'),'erp-orchestrator':'Coleta do Worker (erp-orchestrator)','erp-manual':'Confirmação manual (erp-manual)',vitrine:'Vitrine'};
  const sourceLabels = {mercadolivre:'Mercado Livre',magalu:'Magalu',facebook:'Meta',manual:'Conferência manual',vitrine:'Vitrine'};
  const sourceName=(labels,key)=>Object.hasOwn(labels,key)?labels[key]:key;
  const origin = [sourceName(collectLabels,collector),sourceName(sourceLabels,source)].filter(Boolean).join(' · ');
  const trust = clean(info.trustLabel) || 'Não confirmada';
  const store = clean(info.storeName);
  const price = Number.isSafeInteger(info.amount)&&info.amount>0 ? (info.amount/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'}) : 'Não confirmado';
  return `<div class="erp-evidence">
    <strong class="clean-card-value">${esc(price)}</strong>
    <span class="erp-store-trust"><strong>Confiança da loja:</strong> ${esc(trust)}${store?' · '+esc(store):''}</span>
    <span><strong>Origem do preço:</strong> ${esc(origin||'Não informada')}</span>
    ${info.executor==='browser_manual'?`<span><strong>Condição:</strong> ${esc(info.condition==='pix'?'Pix (condicional)':'Regular')} · ${esc(info.listingId||'')} ${esc(info.seller||'')}</span><span>${esc(info.variant||'')} ${esc(info.evidence||'')}</span>`:''}
  </div>`;
}
function cleanDecision(d, products) {
  const pending=d.outcome_status==='pending';
  const tone=pending?'pending':d.outcome_status==='approved'?'ready':['rejected','error'].includes(d.outcome_status)?'blocked':'waiting';
  const name=products.find(p=>p.id===d.reference_id)?.name||d.reference_id||d.agent_name||'Decisão do ERP';
  const priceReview=d.department==='pricing'?d.priceReview:null;
  const eligible=d.department!=='pricing'||priceReview?.eligible===true;
  const select=pending&&d.department==='pricing'?`<label class="form-check"><input type="checkbox" class="form-check-input" data-erp-select="${esc(d.id)}" ${eligible?'':'disabled'}><span class="form-check-label">Selecionar cotação</span></label>`:'';
  const date=v=>v?new Date(v).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo'}):'Não confirmado';
  const quote=priceReview?`<p class="hint">Conferido: ${esc(date(priceReview.checkedAt))} · ${esc(priceReview.reason||priceReview.link)}</p>`:d.reviewAudit?`<p class="hint">Decisão administrativa: ${esc(date(d.reviewAudit.reviewedAt))} · sessão ${esc(d.reviewAudit.actor.slice(-12))}</p>`:'';
  const action=pending?`<div class="clean-card-actions erp-decision-actions">
    <button type="button" class="btn btn-primary" data-eval="approved" data-id="${esc(d.id)}" ${eligible?'':'disabled'}>Aprovar</button>
    <button type="button" class="btn btn-outline-secondary" data-eval="rejected" data-id="${esc(d.id)}">Rejeitar</button>
  </div>`:'';
  return `<article class="clean-card" data-approval-record="${esc(d.id)}"><div class="clean-card-top"><h3>${esc(name)}</h3>
    <span class="clean-badge" data-clean-tone="${tone}">${esc(decisionLabel(d))}</span></div>
    ${decisionEvidence(d)}${quote}${select}${action}
    ${d.agent_name?`<details class="clean-card-details"><summary>Mais detalhes</summary><p>Agente: ${esc(d.agent_name)}</p></details>`:''}</article>`;
}
async function loadErp() {
  const res = await fetch('/admin/erp-data');
  if (!res.ok) return showMsg(`Erro ao carregar dados (${res.status})`, false);
  const { sync=[],keyConfigured,serverTime, policies = [], tasks = [], decisions = [], products = [] } = await res.json();
  const hours=Math.min(24,Math.max(1,Number(policies.find(p=>p.policy_key==='price_max_age_hours')?.policy_value)||6));
  if($('erp-sync'))$('erp-sync').replaceChildren(...['windows','termux','other','worker'].filter(source=>['windows','termux','worker'].includes(source)||sync.some(r=>r.source===source)).map(source=>{
    const win=source!=='worker',row=sync.find(r=>r.source===source);
    const late=row&&serverTime-row.at_ms>(win?hours*3600000:900000);
    const box=document.createElement('div');
    box.className='col-md-6';
    const title=document.createElement('strong');
    title.textContent=win?({windows:'Windows',termux:'Termux / Android',other:'Outro executor'}[source]+' · último lote recebido'):'Worker · último ciclo automático';
    const detail=document.createElement('div');
    detail.className=late||row?.state==='error'||(win&&!keyConfigured)?'text-warning':'text-secondary';
    detail.textContent=(win&&!keyConfigured?'Chave ausente neste ambiente. ':'')+
      (!row?'Sem registro desde a atualização':new Date(row.at_ms).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo'})+' (Brasília) · '+
      (row.state==='held'?'Freio acionado':row.state==='error'?'Erro no ciclo':row.state==='partial'?'Lote parcial · '+row.total+' cotações recebidas':row.total+(win?' ofertas recebidas':' tarefas processadas'))+
      (late?' · Sem atualização recente':''));
    box.append(title,detail);
    return box;
  }));
  productsById=new Map(products.map(p=>[p.id,p.link]));
  const price=$('erp-price'), product=$('erp-prod');
  if(price&&product){
    price.value='';
    product.onchange=()=>{price.value='';};
    product.innerHTML=products.map(p=>`<option value="${esc(p.id)}">${esc(p.name)}</option>`).join('');
  }
  if($('erp-policies')) $('erp-policies').innerHTML = policies.map(p => `<tr>
    <td><code>${esc(p.policy_key)}</code></td>
    <td><input class="form-control form-control-sm" data-key="${esc(p.policy_key)}" value="${esc(p.policy_value)}"></td>
    <td class="text-secondary">${esc(p.policy_key==='auto_reply_meta_enabled'?'Permitir rascunhos da Meta para revisão humana':p.description)}</td>
    <td><button type="button" class="btn btn-sm btn-primary" data-save="${esc(p.policy_key)}">Salvar</button></td>
  </tr>`).join('');
  if($('erp-tasks')) $('erp-tasks').innerHTML = tasks.map(t => `<tr>
    <td>${esc(({pricing:'Preços',sales_meta:'Meta'})[t.department]||t.department)}</td><td>${esc(({confirm_offer_price:'Conferir preço',instagram_reply_draft:'Rascunho do Instagram'})[t.task_type]||t.task_type)}</td><td><code>${esc(products.find(p=>p.id===t.reference_id)?.name||t.reference_id)}</code></td>
    <td><span class="badge bg-secondary-lt">${esc(({pending:'Na fila',running:'Em andamento',done:'Concluída',failed:'Falha'})[t.status]||t.status)}</span></td><td class="text-danger">${esc(t.last_error || '')}</td>
    <td><button type="button" class="btn btn-sm btn-outline-primary" ${t.status==='failed'&&t.task_type==='confirm_offer_price'?'':'disabled'} data-retry="${esc(t.id)}">Reprocessar</button></td>
  </tr>`).join('');
  if($('erp-tasks')&&!tasks.length)$('erp-tasks').innerHTML='<tr><td colspan="6">Nenhuma tarefa registrada.</td></tr>';
  const decisionsBody=$('erp-decisions');
  if(!decisionsBody)return;
  if(responsive){
    const pending=decisions.filter(d=>d.outcome_status==='pending');
    const resolved=decisions.filter(d=>d.outcome_status!=='pending');
    decisionsBody.innerHTML=pending.length?pending.map(d=>cleanDecision(d,products)).join(''):
      '<p class="clean-status-line" data-clean-tone="ready">Nenhuma decisão pendente nos registros recentes.</p>';
    $('erp-resolved').hidden=!resolved.length;
    $('erp-resolved-summary').textContent=`Histórico recente · ${resolved.length}`;
    $('erp-resolved-items').innerHTML=resolved.map(d=>cleanDecision(d,products)).join('');
  } else decisionsBody.innerHTML = decisions.map(d => `<tr>
    <td data-label="Agente">${esc(d.agent_name)}</td>
    <td data-label="Produto"><code>${esc(products.find(p=>p.id===d.reference_id)?.name||d.reference_id)}</code></td>
    <td class="erp-decision-evidence">${responsive ? decisionEvidence(d) : '<small>'+esc(decisionText(d))+'</small>'}</td>
    <td data-label="Situação"><span class="badge bg-secondary-lt">${esc(decisionLabel(d))}</span></td>
    <td class="text-nowrap erp-decision-actions">
      <button type="button" class="btn btn-sm btn-success" ${d.outcome_status==='pending'?'':'disabled'} data-eval="approved"  data-id="${esc(d.id)}">Aprovar</button>
      <button type="button" class="btn btn-sm btn-danger" ${d.outcome_status==='pending'?'':'disabled'} data-eval="rejected"  data-id="${esc(d.id)}">Rejeitar</button>
    </td>
  </tr>`).join('');
  if(responsive&&!focusedDecision){
    const requested=new URLSearchParams(location.search).get('decisao');
    if(requested){focusedDecision=true;const row=[...decisionsBody.querySelectorAll('[data-approval-record]')].find(x=>x.dataset.approvalRecord===requested);
      if(row){row.tabIndex=-1;row.focus({preventScroll:true});row.scrollIntoView({block:'center'})}
      else showMsg('O registro solicitado não está entre as decisões pendentes recentes.',false);
    }
  }
  selectedPricing.clear();pricingById=new Map(decisions.filter(d=>d.department==='pricing'&&d.outcome_status==='pending').map(d=>[d.id,d.priceReview]));
  const pendingPricing = decisions.filter(d => d.outcome_status === 'pending' && d.department === 'pricing').length;
  let batchBtn = $('erp-approve-all');
  if (!batchBtn && $('erp-decisions')) {
    const host = $('erp-decisions').closest('.table-responsive') || $('erp-decisions').closest('table');
    if (host?.parentNode) {
      batchBtn = document.createElement('button');
      batchBtn.id = 'erp-approve-all';
      batchBtn.type = 'button';
      batchBtn.className = 'btn btn-success btn-sm mb-3';
      host.parentNode.insertBefore(batchBtn, host);
    }
  }
  if (batchBtn) {
    batchBtn.hidden = pendingPricing === 0;
    if(responsive)syncSelection();else batchBtn.textContent=`Aprovar pendentes de preço (${pendingPricing})`;
  }
}
document.addEventListener('change',e=>{const id=e.target.dataset?.erpSelect;if(!responsive||!id||!pricingById.get(id)?.eligible)return;if(e.target.checked)selectedPricing.add(id);else selectedPricing.delete(id);syncSelection();});
document.addEventListener('click', e => {
  const button=e.target.closest?.('button');
  if(!button||button.disabled)return;
  if(ops&&button.id==='erp-cycle')return postErp({action:'cycle'});
  if (ops?.contains(button)&&button.id === 'erp-confirm-price') {
    const product=$('erp-prod'), price=$('erp-price');
    if(product&&price&&confirm('Confirmar este preço em reais para o produto selecionado?'))
      return postErp({action:'confirm_price',product_id:product.value,link:productsById.get(product.value),price_brl:price.value});
    return;
  }
  const save = button.closest('#erp-policies-tab') && button.dataset.save;
  if(save){
    const editor=button.closest('tr')?.querySelector('[data-key]');
    if(editor?.dataset.key===save)return postErp({action:'update_policy',policy_key:save,policy_value:editor.value});
  }
  const retry = button.closest('#erp-tasks-tab') && button.dataset.retry;
  if(retry)return postErp({action:'retry_task',id:retry});
  if(!approvals?.contains(button))return;
  if(button.id==='erp-approve-all'){
    if(responsive){
      const rows=[...selectedPricing].filter(id=>pricingById.get(id)?.eligible).map(id=>({id,fingerprint:pricingById.get(id).fingerprint}));
      if(rows.length&&confirm('Aprovar somente as '+rows.length+' cotações selecionadas e conferidas?'))return postErp({action:'approve_selected_pricing',rows,confirmed:true});
    }else if(confirm('Aprovar todas as cotações de preço pendentes?'))return postErp({action:'approve_all_pricing'});
    return;
  }
  if(button.dataset.eval&&confirm('Confirmar a decisão deste registro?')){
    const review=pricingById.get(button.dataset.id);
    if(responsive&&pricingById.has(button.dataset.id)&&!review?.fingerprint)return showMsg('Atualize a cotação antes de decidir.',false);
    return postErp({action:'evaluate_decision',id:button.dataset.id,outcome_status:button.dataset.eval,...(responsive&&review?{fingerprint:review.fingerprint,confirmed:true}:{})});
  }
});
const refresh=()=>loadErp().catch(()=>showMsg('Não foi possível carregar os dados do ERP.',false));
$('erp-refresh')?.addEventListener('click',refresh);
refresh();
})();
