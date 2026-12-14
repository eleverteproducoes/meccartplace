const $ = id => document.getElementById(id);
function showMsg(text, ok = true) {
  const el = $('erp-msg');
  if (!el) return;
  el.className = `alert ${ok ? 'alert-success' : 'alert-danger'} mb-3`;
  el.textContent = text;
}
let productsById=new Map(),busy=false;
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
 let source;
 try{source=JSON.parse(d.decision_json)?.collector}catch{}
 if(d.outcome_status==='approved'&&source==='windows')return 'Importada · Windows';
 return ({pending:'Em revisão',approved:'Aprovada',rejected:'Recusada',error:'Falha'})[d.outcome_status]||d.outcome_status;
}
function decisionText(d){
 try{
 const info=JSON.parse(d.decision_json);
 if(Number.isSafeInteger(info.amount))return [(info.amount/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'}),info.source,info.storeName,info.trustLabel,info.collector].filter(Boolean).join(' · ');
 return info.topic||info.code||d.feedback_notes||'Consultar histórico';
 }catch{return 'Detalhes indisponíveis'}
}
async function loadErp() {
  const res = await fetch('/admin/erp-data');
  if (!res.ok) return showMsg(`Erro ao carregar dados (${res.status})`, false);
  const { sync=[],keyConfigured,serverTime, policies = [], tasks = [], decisions = [], products = [] } = await res.json();
  const hours=Math.min(24,Math.max(1,Number(policies.find(p=>p.policy_key==='price_max_age_hours')?.policy_value)||6));
  if($('erp-sync'))$('erp-sync').replaceChildren(...['windows','worker'].map(source=>{
    const win=source==='windows',row=sync.find(r=>r.source===source);
    const late=row&&serverTime-row.at_ms>(win?hours*3600000:900000);
    const box=document.createElement('div');
    box.className='col-md-6';
    const title=document.createElement('strong');
    title.textContent=win?'Windows · último lote recebido':'Worker · último ciclo automático';
    const detail=document.createElement('div');
    detail.className=late||row?.state==='error'||(win&&!keyConfigured)?'text-warning':'text-secondary';
    detail.textContent=(win&&!keyConfigured?'Chave ausente neste ambiente. ':'')+
      (!row?'Sem registro desde a atualização':new Date(row.at_ms).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo'})+' (Brasília) · '+
      (row.state==='held'?'Freio acionado':row.state==='error'?'Erro no ciclo':row.total+(win?' ofertas recebidas':' tarefas processadas'))+
      (late?' · Sem atualização recente':''));
    box.append(title,detail);
    return box;
  }));
  productsById=new Map(products.map(p=>[p.id,p.link]));
  $('erp-price').value='';
  $('erp-prod').onchange=()=>{$('erp-price').value=''};
  $('erp-prod').innerHTML = products.map(p => `<option value="${esc(p.id)}">${esc(p.name)}</option>`).join('');
  $('erp-policies').innerHTML = policies.map(p => `<tr>
    <td><code>${esc(p.policy_key)}</code></td>
    <td><input class="form-control form-control-sm" data-key="${esc(p.policy_key)}" value="${esc(p.policy_value)}"></td>
    <td class="text-secondary">${esc(p.policy_key==='auto_reply_meta_enabled'?'Permitir rascunhos da Meta para revisão humana':p.description)}</td>
    <td><button type="button" class="btn btn-sm btn-primary" data-save="${esc(p.policy_key)}">Salvar</button></td>
  </tr>`).join('');
  $('erp-tasks').innerHTML = tasks.map(t => `<tr>
    <td>${esc(({pricing:'Preços',sales_meta:'Meta'})[t.department]||t.department)}</td><td>${esc(({confirm_offer_price:'Conferir preço',instagram_reply_draft:'Rascunho do Instagram'})[t.task_type]||t.task_type)}</td><td><code>${esc(products.find(p=>p.id===t.reference_id)?.name||t.reference_id)}</code></td>
    <td><span class="badge bg-secondary-lt">${esc(({pending:'Na fila',running:'Em andamento',done:'Concluída',failed:'Falha'})[t.status]||t.status)}</span></td><td class="text-danger">${esc(t.last_error || '')}</td>
    <td><button type="button" class="btn btn-sm btn-outline-primary" ${t.status==='failed'&&t.task_type==='confirm_offer_price'?'':'disabled'} data-retry="${esc(t.id)}">Reprocessar</button></td>
  </tr>`).join('');
  if(!tasks.length)$('erp-tasks').innerHTML='<tr><td colspan="6">Nenhuma tarefa registrada.</td></tr>';
  $('erp-decisions').innerHTML = decisions.map(d => `<tr>
    <td>${esc(d.agent_name)}</td><td><code>${esc(products.find(p=>p.id===d.reference_id)?.name||d.reference_id)}</code></td><td><small>${esc(decisionText(d))}</small></td>
    <td><span class="badge bg-secondary-lt">${esc(decisionLabel(d))}</span></td>
    <td class="text-nowrap">
      <button type="button" class="btn btn-sm btn-success" ${d.outcome_status==='pending'?'':'disabled'} data-eval="approved"  data-id="${esc(d.id)}">Aprovar</button>
      <button type="button" class="btn btn-sm btn-danger" ${d.outcome_status==='pending'?'':'disabled'} data-eval="rejected"  data-id="${esc(d.id)}">Rejeitar</button>
    </td>
  </tr>`).join('');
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
    batchBtn.textContent = `Aprovar pendentes de preço (${pendingPricing})`;
  }
}
document.addEventListener('click', e => {
  if(e.target.id==='erp-cycle')return postErp({action:'cycle'});
  if (e.target.id === 'erp-confirm-price' && confirm('Confirmar este preço em reais para o produto selecionado?')) return postErp({ action: 'confirm_price', product_id: $('erp-prod').value, link:productsById.get($('erp-prod').value),price_brl: $('erp-price').value });
  const save = e.target.closest('[data-save]')?.dataset.save;
  if (save) return postErp({ action: 'update_policy', policy_key: save, policy_value: document.querySelector(`[data-key="${save}"]`).value });
  const retry = e.target.closest('[data-retry]')?.dataset.retry;
  if (retry) return postErp({ action: 'retry_task', id: retry });
  const ev = e.target.closest('[data-eval]');
  if (e.target.id === 'erp-approve-all' && confirm('Aprovar todas as cotações de preço pendentes?')) return postErp({ action: 'approve_all_pricing' });
  if (ev && confirm('Confirmar a decisão deste registro?')) return postErp({ action: 'evaluate_decision', id: ev.dataset.id, outcome_status: ev.dataset.eval });
});
$('erp-refresh')?.addEventListener('click', loadErp);
loadErp();

