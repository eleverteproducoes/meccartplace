const root=document.getElementById('site-releases');
if(root&&location.origin==='https://feature-control-theme.meccartplace.pages.dev'){
 const $=id=>document.getElementById(id), list=$('site-release-list'), message=$('site-release-status'), refresh=$('site-release-refresh');
 const params=new URLSearchParams(location.search), requested=params.get('release'), expected=params.get('versao');
 const exact=params.has('release')||params.has('versao');
 const hashOk=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
 const idOk=v=>typeof v==='string'&&/^sr-[a-f0-9-]{36}$/.test(v);
 const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n};
 const stable=v=>JSON.stringify(v,(_,x)=>x&&!Array.isArray(x)&&typeof x==='object'?Object.fromEntries(Object.keys(x).sort().map(k=>[k,x[k]])):x);
 const display=v=>v===undefined||v===null?'—':typeof v==='string'?v:JSON.stringify(v,null,2);
 const parse=v=>typeof v==='string'?JSON.parse(v):v;
 const fmt=v=>Number.isFinite(v)?new Intl.DateTimeFormat('pt-BR',{dateStyle:'short',timeStyle:'short',timeZone:'America/Sao_Paulo'}).format(v):'—';
 const actor=v=>v?'Sessão '+String(v).split(':').at(-1).slice(0,12):'—';
 const statuses={draft:'Rascunho · não aprovado',approved:'Aprovado · não publicado',published:'Publicado no site',discarded:'Descartado'};
 const taskStates={pending:'Na fila',running:'Em execução',retry:'Aguardando nova tentativa',done:'Encaminhada',skipped:'Pulada',failed:'Falhou'};
 const taskKinds={creative:'Criativo',seo:'SEO / conteúdo',gallery:'Galeria de imagens'};
 const taskReasons={
  ATTEMPTS_EXHAUSTED:'Limite de tentativas atingido. Uma nova tentativa exige confirmação humana.',
  STALE_RELEASE_OR_PRODUCT:'Produto ou publicação mudou. A tarefa foi pulada para evitar trabalhar com uma versão antiga.',
  TASK_CONFLICT:'A tarefa ou o produto mudou durante a execução. Confira a nova tentativa.',
  TASK_WRITE_FAILED:'Falha ao registrar o encaminhamento interno.',
  QUEUED_CREATIVE_REQUEST:'Solicitação de criativo registrada na fila interna.',
  QUEUED_SEO_MESSAGE:'Solicitação de revisão SEO encaminhada.',
  QUEUED_GALLERY_MESSAGE:'Solicitação de revisão de galeria encaminhada.'
 };
 const terminalStates=['done','skipped','failed'];
 const canRetry=(item,task)=>item.status==='published'&&exact&&idOk(item.id)&&hashOk(item.fingerprint)&&['retry','failed'].includes(task.state)&&typeof task.id==='string'&&task.id.length>0&&task.id.length<=200&&Number.isSafeInteger(task.updatedAt)&&task.updatedAt>=0&&Number.isSafeInteger(task.attempts)&&task.attempts>=0;
 let busy=false,epoch=0;
 const label=(text,value)=>{const row=el('div',undefined,'site-release-meta');row.append(el('span',text),el('strong',value));return row};
 function diffTable(item){
  const box=el('div',undefined,'site-release-diffs');
  let before,after=item.content;
  try{
   if(item.kind==='site'){before=item.comparisonBase??parse(item.baseContent);if(!before)throw Error()}
   else{
    before=item.guideBase?{slug:item.guideBase.slug,title:item.guideBase.title,summary:item.guideBase.summary,bodyHtml:item.guideBase.body_html,productIds:parse(item.guideBase.product_ids_json),faq:parse(item.guideBase.faq_json)}:{};
    after={slug:item.content.slug,title:item.content.title,summary:item.content.summary,bodyHtml:item.content.bodyHtml,productIds:item.content.products?.map(p=>p.id),faq:item.content.faq};
   }
  }catch{box.append(el('p','Base indisponível para comparação. Atualize a fila antes de decidir.','alert alert-warning'));return {box,valid:false}}
  const add=(title,a,b)=>{if(stable(a)===stable(b))return;const row=el('div',undefined,'site-release-diff');row.append(el('h4',title));for(const [name,value] of [['Antes',a],['Depois',b]]){const cell=el('div',undefined,'site-release-cell');cell.append(el('strong',name),el('pre',display(value)));row.append(cell)}box.append(row)};
  if(item.kind==='site'){
   if(!before.fields||!after?.fields||!Array.isArray(before.products)||!Array.isArray(after.products)){box.append(el('p','Dados de comparação incompletos.','alert alert-warning'));return {box,valid:false}}
   for(const k of new Set([...Object.keys(before.fields),...Object.keys(after.fields)]))add('Vitrine · '+k,before.fields[k],after.fields[k]);
   const a=Object.fromEntries(before.products.map(p=>[p.id,p])),b=Object.fromEntries(after.products.map(p=>[p.id,p]));
   add('Ordem dos produtos',before.products.map(p=>p.id),after.products.map(p=>p.id));
   for(const id of new Set([...Object.keys(a),...Object.keys(b)])){
    if(!a[id]||!b[id])add('Produto · '+id,a[id],b[id]);
    else for(const k of new Set([...Object.keys(a[id]),...Object.keys(b[id])]))add('Produto · '+id+' · '+k,a[id][k],b[id][k]);
   }
  }else if(item.kind==='guide'){for(const k of new Set([...Object.keys(before),...Object.keys(after)]))add('Guia · '+k,before[k],after[k])}
  else{return {box,valid:false}}
  if(!box.childElementCount)box.append(el('p','Nenhuma diferença detectada.','hint'));
  return {box,valid:true};
 }
 function outboxView(item){
  const panel=el('section',undefined,'site-outbox');
  panel.append(el('h4','Tarefas posteriores'),el('p','Estas rotinas encaminham trabalho aos agentes para preparação e revisão. Não aprovam propostas, não liberam ofertas e não publicam nas redes.','hint'));
  const outbox=item.outbox;
  if(!outbox?.available){
   panel.append(el('p','Estado das tarefas indisponível. Não presuma que foram executadas ou que há zero tarefas.','site-outbox-unavailable'));return panel
  }
  const counts=outbox.counts;
  if(!counts||!Object.keys(taskStates).every(state=>Number.isSafeInteger(counts[state])&&counts[state]>=0)){
   panel.append(el('p','Contagens indisponíveis. Atualize as versões para consultar novamente.','site-outbox-unavailable'));return panel
  }
  const total=Object.keys(taskStates).reduce((sum,state)=>sum+counts[state],0);
  if(Number.isSafeInteger(counts.total)&&counts.total!==total){panel.append(el('p','Contagens divergentes. Atualize as versões.','site-outbox-unavailable'));return panel}
  const processed=terminalStates.reduce((sum,state)=>sum+counts[state],0);
  if(total===0){
   panel.append(el('p','Nenhuma tarefa registrada nesta versão.','hint'));
   if(item.postPublish==='pending_c4')panel.append(el('p',outbox.backfillCheck?'Recibo histórico pendente de verificação; nenhuma execução presumida. Próxima verificação: '+fmt(outbox.backfillCheck.recheckAt):'Encaminhamentos previstos, mas ainda sem registro. Não considerar concluído.','site-outbox-unavailable'));
   return panel
  }
  panel.append(el('p',processed+' de '+total+' tarefas encerradas. Encaminhadas: '+counts.done+' · Puladas: '+counts.skipped+' · Falhas: '+counts.failed+'.','site-outbox-progress'));
  const grid=el('div',undefined,'site-outbox-counts');grid.setAttribute('aria-label','Contagem de tarefas por estado');
  for(const [state,title] of Object.entries(taskStates)){
   const count=el('div',undefined,'site-outbox-count');count.dataset.taskState=state;count.append(el('span',title),el('strong',String(counts[state])));grid.append(count)
  }
  panel.append(grid);
  if(!exact){panel.append(el('p','Abra este registro exato para acompanhar tarefas e solicitar novas tentativas.','hint'));return panel}
  if(!Array.isArray(outbox.items)||!outbox.items.length){panel.append(el('p','Detalhes indisponíveis. Atualize a fila antes de tentar novamente.','site-outbox-unavailable'));return panel}
  const tasks=el('div',undefined,'site-outbox-tasks');
  for(const task of outbox.items){
   const row=el('article',undefined,'site-outbox-task');row.dataset.taskState=task.state;row.dataset.taskId=task.id;
   const head=el('header',undefined,'site-outbox-task-head');
   head.append(el('h5',(taskKinds[task.kind]||task.kind||'Tarefa')+(task.productId?' · '+task.productId:'')),el('span',taskStates[task.state]||'Estado desconhecido','site-outbox-badge'));
   row.append(head);
   row.append(el('p','Tentativas: '+(Number.isSafeInteger(task.attempts)&&task.attempts>=0?task.attempts:'—')+(Number.isSafeInteger(task.maxAttempts)?' de '+task.maxAttempts:'')+' · Atualizada: '+fmt(task.updatedAt),'hint'));
   if(['pending','retry'].includes(task.state)&&Number.isFinite(task.availableAt))row.append(el('p','Disponível a partir de '+fmt(task.availableAt),'hint'));
   if(task.reason)row.append(el('p',taskReasons[task.reason]||String(task.reason),'site-outbox-reason'));
   if(task.state==='done')row.append(el('p','Encaminhamento registrado. Isso não comprova que o agente concluiu a produção.','hint'));
   const meta=el('details',undefined,'site-outbox-task-meta');meta.append(el('summary','Identificação exata da tarefa'),label('Registro da tarefa',task.id||'—'));
   if(task.outputId)meta.append(label('Registro da preparação',task.outputId));
   if(task.lastRetry)meta.append(label('Nova tentativa solicitada',fmt(task.lastRetry.at)+' · '+actor(task.lastRetry.actor)),label('Limite de tentativas na decisão',task.lastRetry.maxAttemptsBefore+' → '+task.lastRetry.maxAttemptsAfter));
   if(Number.isFinite(task.finishedAt)&&task.finishedAt>0)meta.append(label('Encerrada em',fmt(task.finishedAt)));
   if(Number.isFinite(task.leaseExpiresAt)&&task.state==='running')meta.append(label('Prazo da execução',fmt(task.leaseExpiresAt)));
   row.append(meta);
   if(canRetry(item,task)){
    const retry=el('button','Solicitar nova tentativa','btn btn-outline-secondary');retry.type='button';retry.dataset.action='retry_task';retry.disabled=busy;
    retry.onclick=()=>retryTask(item,task);row.append(retry)
   }
   tasks.append(row)
  }
  panel.append(tasks);
  return panel
 }
 async function retryTask(item,task){
  if(busy||!canRetry(item,task))return;
  if(!confirm('Solicitar nova tentativa da tarefa exata? A tarefa ficará na fila; nada será aprovado nem publicado.\nTarefa: '+task.id+'\nTentativas: '+task.attempts+'\nVersão: '+item.fingerprint))return;
  busy=true;refresh.disabled=true;for(const b of list.querySelectorAll('button'))b.disabled=true;
  let info;
  try{
   const response=await fetch('/admin/site-release',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'retry_task',id:item.id,fingerprint:item.fingerprint,taskId:task.id,expectedUpdatedAt:task.updatedAt,expectedAttempts:task.attempts,confirmed:true})});
   const result=await response.json();
   if(!response.ok)info=response.status===409?'Conflito (409): '+(result.error||'A tarefa mudou. Nenhuma nova tentativa foi confirmada.'):'Não foi possível confirmar a nova tentativa: '+(result.error||'erro do servidor.');
   else if(result.ok!==true||result.state!=='pending'||result.id!==item.id||result.taskId!==task.id||result.attempts!==task.attempts)info='Resposta divergente. Não presuma que a nova tentativa foi registrada.';
   else info='Nova tentativa solicitada; a tarefa está na fila. Nada foi aprovado ou publicado.';
  }catch{info='Não foi possível confirmar a nova tentativa. Atualize a fila antes de repetir.'}
  finally{busy=false;await load(info)}
 }
 function card(item,currentRevision){
  const section=el('article',undefined,'site-release-card');
  section.dataset.releaseId=item.id;section.dataset.status=item.status;
  const head=el('header',undefined,'site-release-head');head.append(el('h3',item.title|| (item.kind==='guide'?'Guia SEO':'Alterações do Studio')),el('span',statuses[item.status]||'Estado desconhecido','site-release-pill'));section.append(head);
  const metadata=el('div',undefined,'site-release-grid');
  metadata.append(label('Base publicada','v'+item.baseRevision),label('Origem',item.source==='proposal'?'Proposta revisada':'Editor'));
  if(Number.isSafeInteger(item.publishedRevision))metadata.append(label('Versão no ar','v'+item.publishedRevision));
  const receipt=el('details',undefined,'site-release-receipt'),receiptGrid=el('div',undefined,'site-release-grid');
  receipt.append(el('summary','Registro e recibos · '+String(item.fingerprint||'').slice(0,12)),receiptGrid);
  receiptGrid.append(label('Identificador',item.id),label('Versão exata',item.fingerprint),label('Criado',fmt(item.createdAt)+(item.createdBy?' · '+actor(item.createdBy):'')));
  if(item.approvedAt)receiptGrid.append(label('Aprovado',fmt(item.approvedAt)+(item.approvedBy?' · '+actor(item.approvedBy):'')));
  if(item.decidedAt)receiptGrid.append(label('Decisão final',fmt(item.decidedAt)+(item.decidedBy?' · '+actor(item.decidedBy):'')));
  if(item.proposal?.id)receiptGrid.append(label('Proposta vinculada',item.proposal.id));
  section.append(metadata,receipt);
  if(item.status==='published')section.append(el('p','Publicação no site registrada. Este recibo não comprova envio a redes.','hint'),outboxView(item));
  if(!exact){const a=el('a',item.status==='published'?'Acompanhar esta versão e tarefas':'Comparar e revisar registro exato','btn btn-outline-secondary');a.href='/admin/publicacao?'+new URLSearchParams({release:item.id,versao:item.fingerprint})+'#site-releases';if(idOk(item.id)&&hashOk(item.fingerprint))section.append(a);return section}
  const comparison=diffTable(item),details=el('details',undefined,'site-release-comparison');
  details.open=exact&&item.status!=='published';details.append(el('summary','Comparar antes e depois'),comparison.box);section.append(details);
  const stale=item.stale===true||Number.isSafeInteger(currentRevision)&&item.baseRevision!==currentRevision;
  if(['draft','approved'].includes(item.status)){
   if(stale)section.append(el('p','A base publicada mudou. Este registro não pode ser aprovado ou publicado; descarte ou revise novamente.','alert alert-warning'));
   const actions=el('div',undefined,'actions site-release-actions');
   const actionButton=(action,title,style)=>{
     const b=el('button',title,'btn '+style);b.type='button';b.dataset.action=action;
     b.disabled=busy||!idOk(item.id)||!hashOk(item.fingerprint)||(action!=='discard'&&(stale||!comparison.valid));
     b.onclick=()=>decide(item,action);actions.append(b);
   };
   if(item.status==='draft')actionButton('approve','Aprovar versão exata','btn-primary');
   if(item.status==='approved')actionButton('publish','Publicar versão aprovada no Preview','btn-primary');
   actionButton('discard','Descartar registro','btn-outline-secondary');
   section.append(actions);
  }
  return section;
 }
 async function load(info){
  const seq=++epoch;refresh.disabled=true;list.replaceChildren();message.textContent='Consultando versões no servidor…';
  try{
   if(exact&&(!idOk(requested)||!hashOk(expected))){message.textContent='Registro ou versão exata não encontrado. Nenhum outro registro foi selecionado.';return}
   const url='/admin/site-release'+(exact?'?'+new URLSearchParams({id:requested}):'');
   const response=await fetch(url,{cache:'no-store'}),data=await response.json();
   if(!response.ok)throw Error(data.error||'Fila indisponível.');
   if(!exact&&!Array.isArray(data.requests))throw Error('Fila indisponível.');
   if(seq!==epoch)return;
   let rows=data.requests;
   if(exact){
    rows=data.request&&data.request.id===requested&&data.request.fingerprint===expected?[data.request]:[];
    if(!rows.length){message.textContent='Registro ou versão exata não encontrado. Nenhum outro registro foi selecionado.';return}
   }
   for(const item of rows)list.append(card(item,data.currentRevision));
   message.textContent=info||(!rows.length?'Nenhum registro nesta fila.':'Consulta concluída · '+rows.length+' registro(s). Nenhuma publicação automática.');
  }catch(e){if(seq===epoch)message.textContent=(info?info+' ':'')+e.message}
  finally{if(seq===epoch)refresh.disabled=false}
 }
 async function decide(item,action){
  if(busy||!idOk(item.id)||!hashOk(item.fingerprint))return;
  const prompt={approve:'Aprovar somente esta versão? A vitrine não será publicada.',publish:'Publicar agora no Preview? Esta ação modifica o site publicado.',discard:'Descartar esta versão? O histórico será preservado.'};
  if(!confirm(prompt[action]+'\nBase v'+item.baseRevision+'\nRegistro '+item.id+'\nVersão '+item.fingerprint))return;
  busy=true;refresh.disabled=true;for(const b of list.querySelectorAll('button'))b.disabled=true;
  let info;
  try{
   const response=await fetch('/admin/site-release',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,id:item.id,fingerprint:item.fingerprint,confirmed:true})});
   const result=await response.json();
   if(!response.ok){info=response.status===409?'Conflito (409): '+(result.error||'A versão mudou. Nenhuma nova decisão confirmada.'):'Não foi possível confirmar a decisão: '+(result.error||'erro do servidor.');}
   else if(result.id!==item.id||result.fingerprint!==item.fingerprint||result.status!==({approve:'approved',publish:'published',discard:'discarded'}[action]))info='Resposta divergente. Não presuma aprovação ou publicação.';
   else info=action==='approve'?'Aprovação registrada. Ainda não publicado.':action==='publish'?'Publicação confirmada pelo servidor.'+(result.outbox?.available&&result.outbox?.counts?.total>0?' Acompanhe o estado das tarefas posteriores no registro.':result.postPublish==='pending_c4'?' Estado das tarefas posteriores ainda não confirmado.':''):'Registro descartado; histórico preservado.';
  }catch{info='Não foi possível confirmar a decisão. Atualize a fila antes de repetir.'}
  finally{busy=false;await load(info)}
 }
 refresh.onclick=()=>{if(!busy)load()};
 $('site-release-all').hidden=!exact;
 load();
}
