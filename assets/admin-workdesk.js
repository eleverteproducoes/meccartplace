import {operatorSnapshot} from './operator-snapshot.js';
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
 function renderList(id,rows,empty){
  const target=reset(id,rows.length?'':empty);
  if(!rows.length)return;
  const list=mk('ul','','desk-list');
  for(const row of rows){
   const li=mk('li');const a=mk('a',row.cta,'desk-link');a.href=row.path;
   li.append(mk('span',row.label,'desk-badge'),mk('strong',row.title));
   if(row.detail)li.append(mk('p',row.detail,'hint'));li.append(a);list.append(li);
  }
  target.append(list);
 }
 function renderChanges(rows,empty){
  const target=reset('desk-changes',rows.length?'':empty);
  if(!rows.length)return;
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
  wrap.append(table);target.append(wrap);
 }
 async function refresh(force=false){
  request?.abort();const controller=new AbortController();request=controller;
  const button=get('desk-refresh');button.disabled=true;
  const status=get('desk-status');status.textContent='Consultando a fila…';
  for(const id of regions)get(id).setAttribute('aria-busy','true');
  const fetchJson=async path=>{
   try{if(path==='/admin/operator-data'&&location.origin==='https://feature-control-theme.meccartplace.pages.dev')return await operatorSnapshot({force});const r=await fetch(path,{cache:'no-store',signal:AbortSignal.any([controller.signal,AbortSignal.timeout(10000)])});return r.ok?r.json().catch(()=>null):null;}
   catch{return null;}
  };
  const [queue,council,changes]=await Promise.all(['/admin/operator-data','/admin/council-action-data','/admin/workdesk-data'].map(fetchJson));
  if(request!==controller)return;
  const view=buildDesk(queue,council,changes);
  renderList('desk-review',view.review,queue?.reviews?'Nada aguardando revisão agora.':'Não foi possível consultar revisões.');
  renderList('desk-blocked',view.blocked,council?'Nenhum bloqueio registrado nesta lista.':'Não foi possível consultar o Conselho.');
  renderChanges(view.changes,changes&&!changes.partial?'Nada registrado nos últimos 7 dias.':'Histórico indisponível ou incompleto.');
  status.textContent=queue?.reviews&&queue?.agents&&council&&changes&&!changes.partial
    ? 'Fila atualizada. A abertura de um item não aprova nem publica nada.'
    : 'Algumas evidências não puderam ser consultadas. Os dados exibidos continuam disponíveis.';
  for(const id of regions)get(id).removeAttribute('aria-busy');button.disabled=false;
 }
 get('desk-refresh').addEventListener('click',()=>refresh(true));
 document.addEventListener('admin-workspace-change',e=>{
  document.documentElement.classList.toggle('mc-on-desk',e.detail==='acoes');
 });
 document.documentElement.classList.toggle('mc-on-desk',!location.hash||location.hash==='#acoes');
 refresh();
}
