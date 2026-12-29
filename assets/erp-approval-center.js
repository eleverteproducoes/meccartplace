const $=id=>document.getElementById(id);
const host=$('erp-decisions');
const preview=location.origin==='https://feature-control-theme.meccartplace.pages.dev';
if(host){
 const requested=new URLSearchParams(location.search).get('decisao')||'',expectedFingerprint=preview?new URLSearchParams(location.search).get('versao'):null,selected=new Set(),deferred=new Set(),pricing=new Map();
 let current=[],products=[],busy=false,loaded=false,loading=false,fresh=false,resolvedFocus=false,filter='all',visibility=preview&&['active','outside','all'].includes(new URLSearchParams(location.search).get('vitrine'))?new URLSearchParams(location.search).get('vitrine'):'active',term=preview?(new URLSearchParams(location.search).get('busca')||''):'';
 const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const status=(text,error=false)=>{const el=$('erp-msg');el.className='alert '+(error?'alert-danger':'alert-info');el.textContent=text};
 const fingerprint=d=>d.department==='pricing'?d.priceReview?.fingerprint:d.salesReview?.fingerprint;
 const validFingerprint=d=>/^[a-f0-9]{64}$/.test(fingerprint(d)||'');
 const eligible=d=>d.outcome_status==='pending'&&(d.department==='pricing'?d.priceReview?.eligible===true:!preview||d.department==='sales_meta'&&validFingerprint(d));
 const chosen=d=>d.id===requested;
 function info(d){try{return JSON.parse(d.decision_json)||{}}catch{return {}}}
 const isManual=d=>{const q=info(d);return Object.hasOwn(d,'obs_note')?d.obs_note==='browser-manual':q.executor==='browser_manual'&&q.collector==='browser-manual'&&typeof d.priceReview?.fingerprint==='string';};
 const recentUrl=id=>'/admin/aprovacoes?'+new URLSearchParams({aba:'erp',busca:id,...(visibility!=='active'?{vitrine:visibility}:{})})+'#erp-decisions-tab';
 const versionMatches=d=>!preview||d.id!==requested||expectedFingerprint===null||/^[a-f0-9]{64}$/.test(expectedFingerprint)&&fingerprint(d)===expectedFingerprint;
 const canDecide=d=>!preview||versionMatches(d)&&fresh&&!loading&&!busy&&(d.department==='pricing'?(d.id!==requested||isManual(d))&&validFingerprint(d):d.department==='sales_meta'&&validFingerprint(d));
 const filterText=s=>String(s??'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase();
 const deferKey=d=>preview?d.id+'|'+(fingerprint(d)||d.created_at||'registro'):d.id;
 const deferStore='mc-decisions-preview:erp-deferred';
 if(preview)try{const saved=JSON.parse(sessionStorage.getItem(deferStore)||'[]');for(const key of Array.isArray(saved)?saved.filter(x=>typeof x==='string'&&x.length<270).slice(-150):[])deferred.add(key)}catch{}
 const saveDeferred=()=>{if(preview)try{sessionStorage.setItem(deferStore,JSON.stringify([...deferred].slice(-150)));}catch{}};
 function pruneDeferred(){if(!preview)return;let changed=false;for(const row of current)for(const key of deferred)if(key.startsWith(row.id+'|')&&(row.outcome_status!=='pending'||key!==deferKey(row))){deferred.delete(key);changed=true;}if(changed)saveDeferred();}

 function matches(d){
  if(!preview)return true;
  if(requested&&chosen(d))return true;
  if(filter==='price'&&d.department!=='pricing'||filter==='independent'&&d.department==='pricing'||filter==='blocked'&&eligible(d)||filter==='ready'&&!eligible(d))return false;
  const q=info(d),name=products.find(p=>p.id===d.reference_id)?.name;
  return filterText([d.id,d.reference_id,d.title,name,q.topic,q.listingId,q.seller,d.outcome_status].join(' ')).includes(filterText(term));
 }
 function when(v){const t=typeof v==='number'?v:typeof v==='string'?Date.parse(v):NaN;return Number.isFinite(t)&&t>=0&&t<=8640000000000000?new Date(t).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo'}):'Não informado'}
 function identity(d,q,review){
  const entries=[['Registro exato',d.id],['Estado original',d.outcome_status],['Criado em',when(d.created_at)],['Departamento',d.department]];
  if(q.listingId)entries.push(['ID do anúncio',q.listingId]);
  if(review?.expiresAt)entries.push(['Validade da evidência',when(review.expiresAt)]);
  if(d.reviewAudit){entries.push(['Decisão humana',d.reviewAudit.decision],['Registrada em',when(d.reviewAudit.reviewedAt)],['Responsável',d.reviewAudit.actor?.startsWith('admin-session:')?'Sessão administrativa':'Não informado']);}
  const fp=fingerprint(d)||d.reviewAudit?.fingerprint;
  if(fp)entries.push(['Impressão da versão',fp,true]);
  return '<dl class="decision-identity">'+entries.map(([label,value,wide])=>'<div'+(wide?' class="decision-wide"':'')+'><dt>'+esc(label)+'</dt><dd>'+esc(value??'Não informado')+'</dd></div>').join('')+'</dl>';
 }
 if(preview){
  const tools=document.createElement('div');tools.className='approval-tools';
  tools.innerHTML='<label for="erp-decision-search">Buscar decisão exata</label><input type="search" id="erp-decision-search" class="form-control" placeholder="Produto, ID ou anúncio"><div class="decision-filter-row"><label><span>Vitrine vigente</span><select id="erp-visibility" class="form-select" aria-label="Vitrine vigente"><option value="active">Publicados e tarefas independentes</option><option value="outside">Fora da vitrine</option><option value="all">Todos os registros</option></select></label><label><span>Tipo e situação</span><select id="erp-decision-filter" class="form-select" aria-label="Filtrar decisões"><option value="all">Todas</option><option value="price">Cotações</option><option value="independent">Independentes de preço</option><option value="ready">Prontas para revisão</option><option value="blocked">Exigem conferência</option></select></label></div><p class="decision-filter-note">Vitrine vigente consulta um recorte separado; os outros filtros são locais. Alterar o filtro limpa a seleção de cotações; a decisão exata continua destacada.</p>';
  host.before(tools);
  $('erp-visibility').value=visibility;
  $('erp-visibility').addEventListener('change',()=>{if(loading||busy){$('erp-visibility').value=visibility;return}visibility=$('erp-visibility').value;selected.clear();load().catch(e=>status(e.message,true))});
  $('erp-decision-search').value=term;
  const updateFilter=()=>{term=$('erp-decision-search').value;filter=$('erp-decision-filter').value;selected.clear();render();};
  $('erp-decision-search').addEventListener('input',updateFilter);$('erp-decision-filter').addEventListener('change',updateFilter);
 }
 function card(d,{isDeferred=false}={}){
  const q=info(d),review=d.priceReview,isPrice=d.department==='pricing',pending=d.outcome_status==='pending',ok=eligible(d),exact=chosen(d),allowed=canDecide(d);
  const name=products.find(p=>p.id===d.reference_id)?.name||d.reference_id||d.title||'Decisão ERP';
  const money=Number.isSafeInteger(q.amount)&&q.amount>0?(q.amount/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'}):'Não confirmado';
  const state=pending?(ok?'Pendente de revisão':'Conferência necessária'):({approved:'Aprovada',rejected:'Recusada',error:'Falha'})[d.outcome_status]||d.outcome_status;
  const stamp=review?.checkedAt?preview?when(review.checkedAt):new Date(review.checkedAt).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo'}):'Não confirmado';
  const details=isPrice?'<div class="erp-evidence">'+(preview?'<span>Valor submetido · não é preço publicado</span>':'')+'<strong class="clean-card-value">'+esc(money)+'</strong><span>Condição: '+esc(q.condition==='pix'?'Pix (condicional)':q.condition==='regular'?'Regular':'Não confirmada')+'</span><span>Conferência: '+esc(stamp)+'</span><span>Origem: '+esc(q.executor==='browser_manual'?'Navegador · conferência manual':q.collector||q.source||'Não confirmada')+'</span><span>'+esc(q.listingId||'')+' '+esc(q.seller||'')+'</span><span>'+esc(review?.reason||review?.link||'')+'</span>'+(preview&&review?.reason&&review?.link?'<span>Link associado: '+esc(review.link)+'</span>':'')+'</div>':'<p>'+esc(q.topic||q.code||d.feedback_notes||'Decisão independente de preço')+'</p>';
  const select=pending&&isPrice&&!requested?'<label><input type="checkbox" data-erp-select="'+esc(d.id)+'" '+(ok&&allowed?'':'disabled')+(selected.has(d.id)?' checked':'')+'> Selecionar cotação</label>':'';
  const actions=pending?isDeferred?'<button type="button" class="btn btn-outline-secondary" data-erp-resume="'+esc(d.id)+'">Retomar</button>':'<div class="clean-card-actions"><button type="button" class="btn btn-primary" data-eval="approved" data-id="'+esc(d.id)+'" '+(ok&&allowed?'':'disabled')+'>Aprovar</button><button type="button" class="btn btn-outline-secondary" data-eval="rejected" data-id="'+esc(d.id)+'" '+(preview&&!allowed?'disabled':'')+'>Rejeitar</button><button type="button" class="btn btn-outline-secondary erp-skip" data-erp-skip="'+esc(d.id)+'">Pular / adiar</button></div>':'';
  const note=preview&&pending&&exact&&!versionMatches(d)?'<p class="decision-filter-note">A versão mudou desde a listagem. Nenhuma ação neste registro está autorizada por esta prévia. <a href="/admin/aprovacoes">Voltar à Central de Aprovações ↗</a></p>':preview&&pending&&isPrice&&exact&&!isManual(d)?'<p class="decision-filter-note">A revisão exata desta coleta não-manual exige a lista recente, sem selecionar outro registro automaticamente. <a href="'+esc(recentUrl(d.id))+'">Abrir lista filtrada pelo ID ↗</a></p>':preview&&pending&&!isPrice&&d.department!=='sales_meta'?'<p class="decision-filter-note">Este tipo não permite decisão neste formulário. Abra o módulo de origem para revisar.</p>':preview&&pending&&!isPrice&&!validFingerprint(d)?'<p class="decision-filter-note">Impressão da versão não confirmada. Atualize a consulta antes de decidir.</p>':'';
  return '<article class="clean-card" tabindex="-1" data-approval-record="'+esc(d.id)+'" data-exact="'+String(exact)+'"><div class="clean-card-top"><h3>'+esc(name)+'</h3><span class="clean-badge" data-clean-tone="'+(pending?(ok?'pending':'blocked'):preview&&d.outcome_status==='rejected'?'rejected':'ready')+'">'+esc(state)+'</span></div>'+ (preview?identity(d,q,review):'')+details+note+select+actions+'</article>';
 }
 function sync(){const b=$('erp-approve-all');b.hidden=Boolean(requested)||!current.some(d=>d.department==='pricing'&&eligible(d)&&(!preview||matches(d)&&!deferred.has(deferKey(d))));b.disabled=busy||(preview&&(!fresh||loading))||!selected.size;b.textContent='Aprovar selecionadas ('+selected.size+')'}
 function render(focus=false){
  let pending=current.filter(d=>d.outcome_status==='pending'&&!deferred.has(deferKey(d))&&matches(d));
  if(requested)pending.sort((a,b)=>Number(chosen(b))-Number(chosen(a)));
  host.innerHTML=pending.map(d=>card(d)).join('')||(preview&&!fresh?'<p role="status">Decisões ainda não confirmadas. Atualize a consulta.</p>':'<p role="status">Nenhuma decisão pendente nos registros exibidos.</p>');
  const dlist=current.filter(d=>d.outcome_status==='pending'&&deferred.has(deferKey(d))&&matches(d));
  $('erp-deferred').hidden=!dlist.length;$('erp-deferred-items').innerHTML=dlist.map(d=>card(d,{isDeferred:true})).join('');
  const resolved=current.filter(d=>d.outcome_status!=='pending'&&matches(d));$('erp-resolved').hidden=!resolved.length;$('erp-resolved-summary').textContent='Histórico recente · '+resolved.length;$('erp-resolved-items').innerHTML=resolved.map(d=>card(d)).join('');
  if(requested){const item=current.find(chosen);$('erp-exact-status').textContent=preview&&!fresh?'Aguardando consulta válida. Ações de decisão bloqueadas.':item?(item.outcome_status==='pending'?preview&&!versionMatches(item)?'A versão da decisão mudou. Volte à Central para consultar a revisão atual.':!preview||item.department==='pricing'?'Cotação selecionada: revise esta versão exata. As demais continuam acessíveis.':'Registro selecionado: revise esta versão exata. As demais decisões continuam acessíveis.':!preview||item.department==='pricing'?'A cotação selecionada já foi decidida. Veja o histórico.':'O registro selecionado já foi decidido. Veja o histórico.'):preview?'Registro exato indisponível; nenhum outro item foi selecionado automaticamente.':'Cotação exata indisponível; nenhum outro item foi selecionado automaticamente.'}
  sync();
  if(preview&&fresh&&requested&&resolved.some(chosen)&&!resolvedFocus){resolvedFocus=true;const details=$('erp-resolved');details.open=true;const target=[...details.querySelectorAll('[data-approval-record]')].find(n=>n.dataset.approvalRecord===requested);if(target){target.focus({preventScroll:true});target.scrollIntoView({block:'center'});}}
  if(focus&&requested){const target=[...host.querySelectorAll('[data-approval-record]')].find(n=>n.dataset.approvalRecord===requested);if(target){target.focus({preventScroll:true});target.scrollIntoView({block:'center'})}}
 }
 async function load(){
  if(preview){if(loading)return;loading=true;fresh=false;selected.clear();render();$('erp-refresh').disabled=true;if($('erp-visibility'))$('erp-visibility').disabled=true;}
  try{
  const params=new URLSearchParams();if(preview&&visibility!=='active')params.set('vitrine',visibility);if(requested)params.set('decisao',requested);const query=params.size?'?'+params:'';
  let r=await fetch('/admin/erp-data'+query,{cache:'no-store'});
  if(requested&&r.status===404){r=await fetch('/admin/erp-data'+(preview?'?vitrine='+visibility:''),{cache:'no-store'});status('A cotação selecionada não está disponível. As demais decisões permanecem independentes.',true)}
  if(!r.ok){status('Não foi possível consultar decisões ('+r.status+').',true);return;}
  const d=await r.json();
  if(preview&&(!Array.isArray(d?.decisions)||!Array.isArray(d?.products)))throw Error('Resposta da fila não validada.');
  current=Array.isArray(d.decisions)?d.decisions:[];products=preview&&Array.isArray(d.catalogProducts)?d.catalogProducts:Array.isArray(d.products)?d.products:[];
  pruneDeferred();pricing.clear();selected.clear();for(const item of current)if(item.department==='pricing'&&item.outcome_status==='pending')pricing.set(item.id,item.priceReview);
  if(preview){fresh=true;loading=false;}render(!loaded);loaded=true;
  }finally{if(preview){loading=false;$('erp-refresh').disabled=false;if($('erp-visibility'))$('erp-visibility').disabled=false;if(!fresh)render();}}
 }
 async function post(body){
  if(busy)return;busy=true;if(preview)render();sync();status('Registrando decisão humana…');
  try{const r=await fetch('/admin/erp-data',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});const d=await r.json().catch(()=>({}));if(!r.ok){status(d.error||'Decisão recusada pelo servidor ('+r.status+').',true);await load();return;}
   status(d.approved!=null?'Cotações selecionadas aprovadas: '+d.approved:'Decisão registrada.');await load();document.querySelector('[data-collection-refresh]')?.click();
  }catch(e){if(preview)fresh=false;status('Falha de rede: '+e.message,true)}finally{busy=false;if(preview)render();sync()}
 }
 document.addEventListener('change',e=>{const id=e.target.dataset?.erpSelect;if(requested||!pricing.get(id)?.eligible||(preview&&(!fresh||loading||!current.some(d=>d.id===id&&matches(d)&&!deferred.has(deferKey(d))&&canDecide(d)))))return;e.target.checked?selected.add(id):selected.delete(id);sync()});
 $('erp-decisions-tab').addEventListener('click',e=>{
  const b=e.target.closest('button');if(!b||busy||b.disabled)return;
  const skip=b.dataset.erpSkip,resume=b.dataset.erpResume;
  if(skip){const row=current.find(d=>d.id===skip);if(!row)return;deferred.add(deferKey(row));saveDeferred();selected.delete(skip);render();host.querySelector('article')?.focus();return}
  if(resume){const row=current.find(d=>d.id===resume);if(!row)return;deferred.delete(deferKey(row));saveDeferred();render();[...host.querySelectorAll('[data-approval-record]')].find(n=>n.dataset.approvalRecord===resume)?.focus();return}
  if(b.id==='erp-approve-all'&&!requested){if(preview&&(!fresh||loading))return;const rows=[...selected].filter(id=>pricing.get(id)?.eligible&&(!preview||current.some(d=>d.id===id&&matches(d)&&!deferred.has(deferKey(d))&&canDecide(d)))).map(id=>({id,fingerprint:pricing.get(id).fingerprint}));if(rows.length&&confirm('Aprovar somente as '+rows.length+' cotações selecionadas?'+(preview?'\nRegistros: '+rows.map(r=>r.id).join(', '):'')))post({action:'approve_selected_pricing',rows,confirmed:true,...(preview&&visibility!=='active'?{review_list:visibility}:{})});return}
  const id=b.dataset.id,item=current.find(d=>d.id===id),review=pricing.get(id),decision=b.dataset.eval;
  if(!item||!canDecide(item)||item.outcome_status!=='pending'||!['approved','rejected'].includes(decision)||(decision==='approved'&&!eligible(item)))return;
  if(item.department==='pricing'&&!review?.fingerprint||preview&&!validFingerprint(item)){status(preview?'Atualize a decisão exata antes de decidir.':'Atualize a cotação exata antes de decidir.',true);return}
  if(confirm(preview?'Confirmar '+(decision==='approved'?'aprovação':'rejeição')+' do registro '+id+'? Esta decisão não publica nas redes.':'Confirmar esta decisão exata?'))post({action:'evaluate_decision',id,outcome_status:decision,...(preview&&visibility!=='active'?{review_list:visibility}:{}),...(review?{fingerprint:review.fingerprint,confirmed:true,...(id===requested?{review_scope:'exact'}:{})}:preview?{fingerprint:fingerprint(item),confirmed:true}:{})});
 });
 $('erp-refresh').addEventListener('click',()=>load().catch(e=>status(e.message,true)));
 load().catch(e=>status(e.message,true));
}
