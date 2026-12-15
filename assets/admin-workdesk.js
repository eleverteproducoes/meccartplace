const PILOT='lattafa-asad';
const regions=['desk-review','desk-blocked','desk-changes'];
const date=new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Sao_Paulo',dateStyle:'short',timeStyle:'short'});
const get=id=>document.getElementById(id);
const mk=(tag,text='',cls='')=>Object.assign(document.createElement(tag),{textContent:text,className:cls});
const route=(p)=>'/admin/ofertas?produto='+encodeURIComponent(p)+'&origem=acoes#comparativo';
const councilRoute='/admin/sala#fila-de-decisoes';
const marketingRoute='/admin/marketing#conciliacao';

export function buildDesk(queue,council,changes){
 const review=(queue?.reviews?.items||[]).slice(0,4).map(x=>({label:'Aguardando revisão',title:x.title||'Proposta',path:'/admin/revisoes'+(x.id?'?id='+encodeURIComponent(x.id):'')+'#propostas',cta:'Revisar proposta'}));
 const ordered=[...(council?.items||[])].sort((a,b)=>Number(b.productId===PILOT)-Number(a.productId===PILOT));
 const blocked=[];
 for(const p of ordered){
   const a=p.actions?.find(x=>x.kind==='price_claim'&&x.status==='hold');
   if(a)blocked.push({label:'Preço retido',title:p.productName,detail:a.reason,path:route(p.productId),cta:'Ver evidências'});
   const priceReview=p.actions?.find(x=>x.kind==='price_claim'&&x.status==='review');
   if(priceReview&&review.length<5)review.push({label:'Conferir preço',title:p.productName,detail:priceReview.reason,path:route(p.productId),cta:'Conferir evidência'});
 }
 const paid=ordered.filter(p=>p.actions?.some(x=>x.kind==='paid'&&x.status==='hold')).length;
 if(paid) blocked.splice(Math.min(2,blocked.length),0,{label:'Mídia paga retida',title:paid+' produto(s) sem evidência comercial suficiente',detail:'Concilie as comissões antes de avaliar anúncios.',path:marketingRoute,cta:'Abrir conciliação'});
 for(const a of (queue?.agents?.items||[]).slice(0,2))blocked.push({label:'Agente com pendência',title:a.name,detail:a.last_summary||'Confira o estado do agente.',path:'/admin/equipe#especialistas',cta:'Abrir equipe'});
 return {review,blocked:blocked.slice(0,5),changes:changes?.entries||[]};
}

if(typeof document!=='undefined'&&get('acoes')){
 let request;
 function reset(id,message){
  const target=get(id);target.replaceChildren();if(message)target.append(mk('p',message,'hint'));
  return target;
 }
 function emptyStatus(target,verified,message){
  target.closest('.desk-section').classList.add('desk-quiet');
  const line=mk('p',verified?'✓ '+message:message,'clean-status-line');
  line.dataset.cleanTone=verified?'ready':'blocked';
  target.append(line);
 }
 function renderList(id,rows,verified,error){
  const target=reset(id);
  target.closest('.desk-section').classList.remove('desk-quiet');
  if(!rows.length){emptyStatus(target,verified,verified?'Sem pendências':error);return;}
  const list=mk('ul','','desk-list desk-clean-list');
  for(const row of rows){
   const li=mk('li','','clean-card'),top=mk('div','','clean-card-top');
   const badge=mk('span',id==='desk-blocked'?'Bloqueio':'Pendente','clean-badge');
   badge.dataset.cleanTone=id==='desk-blocked'?'blocked':'pending';
   top.append(mk('strong',row.label),badge);
   const a=mk('a',row.cta,'btn btn-primary btn-sm desk-link');a.href=row.path;
   const actions=mk('div','','clean-card-actions');actions.append(a);
   if(row.detail){
    const d=mk('details','','clean-card-details');d.append(mk('summary','Ver motivo'),mk('p',row.detail,'hint'));actions.append(d);
   }
   li.append(top,mk('p',row.title,'clean-card-value'),actions);list.append(li);
  }
  target.append(list);
 }
 function renderChanges(rows,verified){
  const target=reset('desk-changes');
  target.closest('.desk-section').classList.remove('desk-quiet');
  if(!rows.length){emptyStatus(target,verified,verified?'Sem mudanças recentes':'Histórico indisponível ou incompleto.');return;}
  const details=mk('details','','clean-card-details desk-changes-details');
  details.append(mk('summary','Ver histórico · '+rows.length));
  const wrap=mk('div','','table-responsive desk-table-wrap');
  const table=mk('table','','table table-vcenter desk-table');
  const head=table.createTHead().insertRow();
  for(const label of ['Mudança','Quando']){const th=mk('th',label);th.scope='col';head.append(th);}
  const body=table.createTBody();
  for(const x of rows){
    const tr=body.insertRow(),cell=tr.insertCell(),a=mk('a',x.title,'desk-link');
    a.href=x.kind==='revision'?'/admin/editor#versoes':'/admin/ofertas#comparativo';cell.append(a);
    const t=mk('time',Number.isFinite(x.time)?date.format(x.time):'—');if(Number.isFinite(x.time))t.dateTime=new Date(x.time).toISOString();
    tr.insertCell().append(t);
  }
  wrap.append(table);details.append(wrap);target.append(details);
 }
 async function refresh(){
  request?.abort();const controller=new AbortController();request=controller;
  const button=get('desk-refresh');button.disabled=true;
  const status=get('desk-status');status.textContent='Consultando a fila…';
  for(const id of regions)get(id).setAttribute('aria-busy','true');
  const fetchJson=async path=>{
   try{const r=await fetch(path,{cache:'no-store',signal:AbortSignal.any([controller.signal,AbortSignal.timeout(10000)])});return r.ok?r.json().catch(()=>null):null;}
   catch{return null;}
  };
  const [queue,council,changes]=await Promise.all(['/admin/operator-data','/admin/council-action-data','/admin/workdesk-data'].map(fetchJson));
  if(request!==controller)return;
  const view=buildDesk(queue,council,changes);
  renderList('desk-review',view.review,Boolean(queue?.reviews&&council),'Consulta de revisões incompleta.');
  renderList('desk-blocked',view.blocked,Boolean(council&&queue?.agents),'Consulta de bloqueios incompleta.');
  renderChanges(view.changes,Boolean(changes&&!changes.partial));
  status.textContent=queue?.reviews&&queue?.agents&&council&&changes&&!changes.partial
    ? 'Fila atualizada.'
    : 'Consulta parcial. Confira os avisos abaixo.';
  for(const id of regions)get(id).removeAttribute('aria-busy');button.disabled=false;
 }
 get('desk-refresh').addEventListener('click',refresh);
 document.addEventListener('admin-workspace-change',e=>{
  document.documentElement.classList.toggle('mc-on-desk',e.detail==='acoes');
 });
 document.documentElement.classList.toggle('mc-on-desk',!location.hash||location.hash==='#acoes');
 refresh();
}
