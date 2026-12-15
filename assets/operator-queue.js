import {executiveView} from './executive.js';
(() => {
 const execRefresh=document.getElementById('exec-refresh'),execStatus=document.getElementById('exec-status');
 const execCards=document.getElementById('exec-cards');
 execRefresh.addEventListener('click',()=>load());
 const list=document.getElementById('operator-queue');
 const refresh=document.getElementById('operator-refresh');
 const status=document.getElementById('operator-status');
 const date=new Intl.DateTimeFormat('pt-BR',{dateStyle:'short',timeStyle:'short',timeZone:'America/Sao_Paulo'});
 const kinds={update_image:'Foto principal',add_gallery_images:'Galeria',create_product:'Novo produto',campaign_draft:'Campanha',social_reply:'Resposta social',social_creative:'Story e Reel',seo_guide:'Guia SEO'};
 function node(tag,text,cls){
  const e=document.createElement(tag);
  if(text!==undefined)e.textContent=text;
  if(cls)e.className=cls;
  return e;
 }
 const param=(name,value)=>'?'+new URLSearchParams({[name]:value});
 function age(now,since){
  if(!since||since>now)return 'Idade indisponível';
  const h=Math.floor((now-since)/3600000);
  if(h>=24)return 'Criada há '+Math.floor(h/24)+' d';
  return h?'Criada há '+h+' h':'Criada há menos de 1 h';
 }
 const groups=[
  {key:'offers',title:'Ofertas a conferir',href:'/admin/ofertas',action:'Conferir oferta',
   row:item=>[item.name,item.reason+(item.clicks===null?'':' · '+item.clicks+' cliques em 7 dias'),
    '/admin/ofertas'+param('product',item.id)]},
  {key:'reviews',title:'Propostas aguardando aprovação',href:'/admin/revisoes#propostas',action:'Abrir proposta',
   row:(item,now)=>[item.title,kinds[item.kind]+' · '+age(now,item.created_at),
    '/admin/revisoes'+param('id',item.id)+'#propostas']},
  {key:'agents',title:'Falhas dos agentes',href:'/admin/equipe#especialistas',action:'Inspecionar agente',
   row:item=>[item.name,(item.status==='blocked'?'Bloqueado':'Falha')+
     (item.last_summary?' · '+item.last_summary:'')+(item.last_run?' · '+date.format(item.last_run):''),
    '/admin/equipe'+param('agent',item.id)+'#especialistas']},
 ];
 function renderClean(data){
  list.replaceChildren(...groups.map(group=>{
   const value=data[group.key],isAgent=group.key==='agents';
   const card=node('section',undefined,value?.total?'operator-card clean-card':'clean-status-line operator-quiet');
   const title=node('h3',group.title);
   const all=node('a','Abrir módulo','operator-more');all.href=group.href;
   all.setAttribute('aria-label','Abrir módulo: '+group.title);
   if(!value?.total){
    card.dataset.cleanTone=value?'ready':'blocked';
    card.append(title,node('span',value?'✓ Sem pendências':'Consulta indisponível'),all);
    return card;
   }
   const top=node('div',undefined,'clean-card-top');
   const badge=node('span',isAgent?'Falha':'Pendente','clean-badge');
   badge.dataset.cleanTone=isAgent?'blocked':'pending';top.append(title,badge);
   card.append(top,node('p',String(value.total),'clean-card-value'));
   const details=node('details',undefined,'clean-card-details');
   const rows=node('ul');
   details.append(node('summary','Ver pendências'+(value.total>value.items.length?' recentes':'')),rows);
   for(const item of value.items){
    const [name,detail,href]=group.row(item,data.now);
    const row=node('li'),link=node('a',group.action,'btn btn-sm btn-outline-secondary');
    link.href=href;link.setAttribute('aria-label',group.action+': '+name);
    row.append(node('strong',name),node('p',detail,'hint'),link);
    rows.append(row);
   }
   const actions=node('div',undefined,'clean-card-actions');actions.append(all,details);card.append(actions);
   return card;
  }));
 }
 function render(data){
  if(document.querySelector('.dashboard-clean'))return renderClean(data);
  list.replaceChildren(...groups.map(group=>{
   const value=data[group.key];
   const card=node('section',undefined,'operator-card');
   const title=node('h3',group.title);
   card.append(title);
   if(!value)card.append(node('p','Consulta indisponível.','hint'));
   else if(!value.total)card.append(node('p','Nenhuma pendência neste bloco.','hint'));
   else{
    card.append(node('small',value.total+' no total'+(value.total>value.items.length?' · mostrando '+value.items.length:''),'hint'));
    const rows=node('ul');
    for(const item of value.items){
     const [name,detail,href]=group.row(item,data.now);
     const row=node('li'),link=node('a',group.action,'btn btn-sm btn-outline-secondary');
     link.href=href;link.setAttribute('aria-label',group.action+': '+name);
     row.append(node('strong',name),node('p',detail,'hint'),link);
     rows.append(row);
    }
    card.append(rows);
   }
   const all=node('a','Abrir módulo →','operator-more');
   all.href=group.href;all.setAttribute('aria-label','Abrir módulo: '+group.title);
   card.append(all);
   return card;
  }));
 }
 const form = document.getElementById('autopilot-form');
 const fields = document.getElementById('autopilot-fields');
 const stop = document.getElementById('autopilot-stop');
 const autopilotStatus = document.getElementById('autopilot-status');
 const bulletinNode = document.getElementById('operator-bulletin');
 const flags = ['auto_approve_low_risk', 'auto_schedule_creatives', 'auto_pause_broken_offers'];
 const currency = new Intl.NumberFormat('pt-BR', { style:'currency', currency:'BRL' });
 let config = null;
 let dirty = false;
 let draftVersion = null;
 let saving = false;
 form.addEventListener('input', () => { if (!dirty) draftVersion = config?.version; dirty = true; });

 function renderAutopilot(value, syncFields = !dirty) {
  if (saving) return;
  config = value;
  fields.disabled = !value;
  stop.disabled = !value;
  stop.textContent = value?.emergency_stop ? 'Retomar piloto automático' : 'Freio de Emergência';
  autopilotStatus.textContent = !value ? 'Configuração indisponível.'
   : value.emergency_stop ? 'Freio acionado. Ações automáticas de publicação suspensas.'
   : 'Freio liberado. Publicações em redes sociais exigem envio manual.';
  if (!value || !syncFields) return;
  for (const key of flags) form.elements[key].checked = Boolean(value[key]);
  form.elements.max_daily_posts.value = value.max_daily_posts;
  form.elements.minTicket.value = value.rules.minTicketCents == null ? '' : (value.rules.minTicketCents / 100).toFixed(2).replace('.', ',');
  form.elements.preferredPlatform.value = value.rules.preferredPlatform;
  form.elements.voice.value = value.rules.voice;
 }

 async function saveAutopilot(input) {
  saving = true;
  fields.disabled = true;
  stop.disabled = true;
  try {
   const response = await fetch('/admin/autopilot-data', {
    method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(input),
   });
   const data = await response.json();
   if (response.status === 409) {
    dirty = false;
    saving = false;
    await load();
    throw Error(data.error);
   }
   if (!response.ok) throw Error(data.error);
   saving = false;
   if (input.action === 'save') dirty = false;
   renderAutopilot(data.autopilot);
   await load();
  } catch (error) {
   autopilotStatus.textContent = error.message || 'Não foi possível salvar.';
  } finally {
   saving = false;
   fields.disabled = !config;
   stop.disabled = !config;
  }
 }

 form.addEventListener('submit', event => {
  event.preventDefault();
  if (!config || saving) return;
  const raw = form.elements.minTicket.value.trim();
  if (raw && !/^\d{1,7}(?:[,.]\d{1,2})?$/.test(raw)) {
   autopilotStatus.textContent = 'Informe um ticket válido, como 149,90.';
   return;
  }
  saveAutopilot({ action:'save', version:dirty ? draftVersion : config.version,
   ...Object.fromEntries(flags.map(key => [key, form.elements[key].checked])),
   max_daily_posts:form.elements.max_daily_posts.valueAsNumber,
   rules:{ minTicketCents:raw ? Math.round(Number(raw.replace(',', '.')) * 100) : null,
    preferredPlatform:form.elements.preferredPlatform.value, voice:form.elements.voice.value },
  });
 });
 stop.addEventListener('click', () => {
  if (config && !saving) saveAutopilot({ action:config.emergency_stop ? 'resume' : 'stop', version:config.version });
 });

 function renderBulletin(data) {
  bulletinNode.replaceChildren();
  if (!data) { bulletinNode.append(node('p','Boletim indisponível.','hint')); return; }
  const money = key => data.finance ? currency.format(data.finance[key] / 100) : 'Indisponível';
  bulletinNode.append(
   node('p',`Cliques: ${data.clicks ?? 'Indisponível'} · Aprovações automáticas: ${data.automatic ?? 'Indisponível'}`),
   node('p',`Comissões estimadas: ${money('estimated')} · Confirmadas: ${money('confirmed')} · Recebidas: ${money('received')}`),
  );
  for (const [label, entries] of [['Atividade recente dos agentes', data.activity], ['Decisões pendentes', data.pending]]) {
   const details = node('details');
   details.append(node('summary',label));
   if (!entries?.length) details.append(node('p',entries ? 'Nenhum registro.' : 'Consulta indisponível.','hint'));
   else {
    const ul = node('ul');
    for (const entry of entries) {
     const li = node('li');
     if (entry.agent_id) li.textContent = `${date.format(entry.created_at)} · ${entry.agent_id} · ${entry.title}`;
     else {
      const link = node('a',entry.title);
      link.href = '/admin/revisoes'+param('id',entry.id)+'#propostas';
      li.append(link);
     }
     ul.append(li);
    }
    details.append(ul);
   }
   bulletinNode.append(details);
  }
 }

 async function load(){
  if(refresh.disabled)return;
  execRefresh.disabled=true;
  execStatus.textContent='Atualizando resumo…';
  refresh.disabled=true;
  status.textContent='Consultando pendências…';
  try{
   const response=await fetch('/admin/operator-data',{cache:'no-store',headers:{Accept:'application/json'},signal:AbortSignal.timeout(15000)});
   if(!response.ok)throw Error();
   const data=await response.json();
   executiveView(data);
   execCards.classList.remove('admin-skeleton');
   execStatus.textContent='Atualizado em '+date.format(data.now)+' · São Paulo';
   render(data);renderAutopilot(data.autopilot);renderBulletin(data.bulletin);status.textContent='Atualizada em '+date.format(data.now)+'.';
  }catch{
   if(!execCards.children.length){execCards.classList.remove('admin-skeleton');execCards.append(node('p','Não foi possível carregar os indicadores. Tente atualizar o resumo.','admin-empty'));}
   execStatus.textContent='Resumo indisponível. Os dados anteriores podem estar desatualizados.';
   status.textContent='Não foi possível atualizar a fila.'+(list.children.length?' Exibindo a última consulta.':'');
  }finally{execRefresh.disabled=false;refresh.disabled=false;}
 }
 refresh.addEventListener('click',load);
 load();
})();
