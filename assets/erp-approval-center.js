const $=id=>document.getElementById(id);
const host=$('erp-decisions');
if(host){
 const requested=new URLSearchParams(location.search).get('decisao')||'',selected=new Set(),deferred=new Set(),pricing=new Map();
 let current=[],products=[],busy=false,loaded=false;
 const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const status=(text,error=false)=>{const el=$('erp-msg');el.className='alert '+(error?'alert-danger':'alert-info');el.textContent=text};
 const eligible=d=>d.outcome_status==='pending'&&(d.department!=='pricing'||d.priceReview?.eligible===true);
 const chosen=d=>d.id===requested;
 function info(d){try{return JSON.parse(d.decision_json)||{}}catch{return {}}}
 function card(d,{isDeferred=false}={}){
  const q=info(d),review=d.priceReview,isPrice=d.department==='pricing',pending=d.outcome_status==='pending',ok=eligible(d),exact=chosen(d);
  const name=products.find(p=>p.id===d.reference_id)?.name||d.reference_id||d.title||'Decisão ERP';
  const money=Number.isSafeInteger(q.amount)&&q.amount>0?(q.amount/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'}):'Não confirmado';
  const state=pending?(ok?'Pendente de revisão':'Conferência necessária'):({approved:'Aprovada',rejected:'Recusada',error:'Falha'})[d.outcome_status]||d.outcome_status;
  const when=review?.checkedAt?new Date(review.checkedAt).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo'}):'Não confirmado';
  const details=isPrice?'<div class="erp-evidence"><strong class="clean-card-value">'+esc(money)+'</strong><span>Condição: '+esc(q.condition==='pix'?'Pix (condicional)':q.condition==='regular'?'Regular':'Não confirmada')+'</span><span>Conferência: '+esc(when)+'</span><span>Origem: '+esc(q.executor==='browser_manual'?'Navegador · conferência manual':q.collector||q.source||'Não confirmada')+'</span><span>'+esc(q.listingId||'')+' '+esc(q.seller||'')+'</span><span>'+esc(review?.reason||review?.link||'')+'</span></div>':'<p>'+esc(q.topic||q.code||d.feedback_notes||'Decisão independente de preço')+'</p>';
  const select=pending&&isPrice&&!requested?'<label><input type="checkbox" data-erp-select="'+esc(d.id)+'" '+(ok?'':'disabled')+(selected.has(d.id)?' checked':'')+'> Selecionar cotação</label>':'';
  const actions=pending?isDeferred?'<button type="button" class="btn btn-outline-secondary" data-erp-resume="'+esc(d.id)+'">Retomar</button>':'<div class="clean-card-actions"><button type="button" class="btn btn-primary" data-eval="approved" data-id="'+esc(d.id)+'" '+(ok?'':'disabled')+'>Aprovar</button><button type="button" class="btn btn-outline-secondary" data-eval="rejected" data-id="'+esc(d.id)+'">Rejeitar</button><button type="button" class="btn btn-outline-secondary erp-skip" data-erp-skip="'+esc(d.id)+'">Pular / adiar</button></div>':'';
  return '<article class="clean-card" tabindex="-1" data-approval-record="'+esc(d.id)+'" data-exact="'+String(exact)+'"><div class="clean-card-top"><h3>'+esc(name)+'</h3><span class="clean-badge" data-clean-tone="'+(pending?(ok?'pending':'blocked'):'ready')+'">'+esc(state)+'</span></div>'+details+select+actions+'</article>';
 }
 function sync(){const b=$('erp-approve-all');b.hidden=Boolean(requested)||!current.some(d=>d.department==='pricing'&&eligible(d));b.disabled=busy||!selected.size;b.textContent='Aprovar selecionadas ('+selected.size+')'}
 function render(focus=false){
  let pending=current.filter(d=>d.outcome_status==='pending'&&!deferred.has(d.id));
  if(requested)pending.sort((a,b)=>Number(chosen(b))-Number(chosen(a)));
  host.innerHTML=pending.map(d=>card(d)).join('')||'<p role="status">Nenhuma decisão pendente nos registros exibidos.</p>';
  const dlist=current.filter(d=>d.outcome_status==='pending'&&deferred.has(d.id));
  $('erp-deferred').hidden=!dlist.length;$('erp-deferred-items').innerHTML=dlist.map(d=>card(d,{isDeferred:true})).join('');
  const resolved=current.filter(d=>d.outcome_status!=='pending');$('erp-resolved').hidden=!resolved.length;$('erp-resolved-summary').textContent='Histórico recente · '+resolved.length;$('erp-resolved-items').innerHTML=resolved.map(d=>card(d)).join('');
  if(requested){const item=current.find(chosen);$('erp-exact-status').textContent=item?(item.outcome_status==='pending'?'Cotação selecionada: revise esta versão exata. As demais continuam acessíveis.':'A cotação selecionada já foi decidida. Veja o histórico.'): 'Cotação exata indisponível; nenhum outro item foi selecionado automaticamente.'}
  sync();
  if(focus&&requested){const target=[...host.querySelectorAll('[data-approval-record]')].find(n=>n.dataset.approvalRecord===requested);if(target){target.focus({preventScroll:true});target.scrollIntoView({block:'center'})}}
 }
 async function load(){
  const query=requested?'?decisao='+encodeURIComponent(requested):'';
  let r=await fetch('/admin/erp-data'+query,{cache:'no-store'});
  if(requested&&r.status===404){r=await fetch('/admin/erp-data',{cache:'no-store'});status('A cotação selecionada não está disponível. As demais decisões permanecem independentes.',true)}
  if(!r.ok){status('Não foi possível consultar decisões ('+r.status+').',true);return;}
  const d=await r.json();
  current=Array.isArray(d.decisions)?d.decisions:[];products=Array.isArray(d.products)?d.products:[];
  pricing.clear();selected.clear();for(const item of current)if(item.department==='pricing'&&item.outcome_status==='pending')pricing.set(item.id,item.priceReview);
  render(!loaded);loaded=true;
 }
 async function post(body){
  if(busy)return;busy=true;sync();status('Registrando decisão humana…');
  try{const r=await fetch('/admin/erp-data',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});const d=await r.json().catch(()=>({}));if(!r.ok){status(d.error||'Decisão recusada pelo servidor ('+r.status+').',true);await load();return;}
   status(d.approved!=null?'Cotações selecionadas aprovadas: '+d.approved:'Decisão registrada.');await load();document.querySelector('[data-collection-refresh]')?.click();
  }catch(e){status('Falha de rede: '+e.message,true)}finally{busy=false;sync()}
 }
 document.addEventListener('change',e=>{const id=e.target.dataset?.erpSelect;if(requested||!pricing.get(id)?.eligible)return;e.target.checked?selected.add(id):selected.delete(id);sync()});
 $('erp-decisions-tab').addEventListener('click',e=>{
  const b=e.target.closest('button');if(!b||busy||b.disabled)return;
  const skip=b.dataset.erpSkip,resume=b.dataset.erpResume;
  if(skip){deferred.add(skip);selected.delete(skip);render();host.querySelector('article')?.focus();return}
  if(resume){deferred.delete(resume);render();[...host.querySelectorAll('[data-approval-record]')].find(n=>n.dataset.approvalRecord===resume)?.focus();return}
  if(b.id==='erp-approve-all'&&!requested){const rows=[...selected].filter(id=>pricing.get(id)?.eligible).map(id=>({id,fingerprint:pricing.get(id).fingerprint}));if(rows.length&&confirm('Aprovar somente as '+rows.length+' cotações selecionadas?'))post({action:'approve_selected_pricing',rows,confirmed:true});return}
  const id=b.dataset.id,item=current.find(d=>d.id===id),review=pricing.get(id),decision=b.dataset.eval;
  if(!item||item.outcome_status!=='pending'||!['approved','rejected'].includes(decision)||(decision==='approved'&&!eligible(item)))return;
  if(item.department==='pricing'&&!review?.fingerprint){status('Atualize a cotação exata antes de decidir.',true);return}
  if(confirm('Confirmar esta decisão exata?'))post({action:'evaluate_decision',id,outcome_status:decision,...(review?{fingerprint:review.fingerprint,confirmed:true,...(id===requested?{review_scope:'exact'}:{})}:{})});
 });
 $('erp-refresh').addEventListener('click',()=>load().catch(e=>status(e.message,true)));
 load().catch(e=>status(e.message,true));
}
