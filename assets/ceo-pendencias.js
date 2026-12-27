const list=document.getElementById('ceo-pendencias-list');
const status=document.getElementById('ceo-pendencias-status');
const refresh=document.getElementById('ceo-pendencias-refresh');
const date=new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Sao_Paulo',dateStyle:'short',timeStyle:'short'});
let busy=false,focusedProposal=false;
const element=(tag,text,cls='')=>Object.assign(document.createElement(tag),{textContent:text,className:cls});

async function load(){
 if(!list||!status||!refresh||busy)return;
 busy=true;
 refresh.disabled=true;
 status.textContent='Consultando a fila do CEO…';
 try{
  const response=await fetch('/admin/team-data?scope=council',{cache:'no-store',signal:AbortSignal.timeout(10000)});
  if(!response.ok)throw new Error('Fila indisponível');
  const data=await response.json();
  if(!Array.isArray(data.proposals))throw new Error('Fila indisponível');
  const rows=data.proposals.filter(row=>row?.status==='executive_review');
  list.replaceChildren(...rows.map(row=>{
   const item=element('li','','border-bottom py-2');item.dataset.approvalProposal=String(row.id||'');
   item.append(element('strong',row.title||'Proposta sem título'));
   const stamp=row.created_at==null?NaN:new Date(row.created_at).getTime();
   item.append(element('p','Aguardando CEO'+(Number.isFinite(stamp)?' · '+date.format(stamp):''),'hint mb-1'));
   if(row.detail)item.append(element('p',row.detail,'mb-1'));
   return item;
  }));
  const requested=new URLSearchParams(location.search).get('proposta');if(requested&&!focusedProposal){focusedProposal=true;const match=[...list.children].find(n=>n.dataset.approvalProposal===requested);if(match){match.tabIndex=-1;match.focus({preventScroll:true});match.scrollIntoView({block:'center'})}}
  status.textContent=rows.length
   ? `${rows.length} pendência(s) na lista recente do Conselho.`
   : 'Nenhuma proposta na lista recente está aguardando o CEO.';
 }catch{
  list.replaceChildren();
  status.textContent='Não foi possível consultar as pendências do CEO.';
 }finally{
  busy=false;
  refresh.disabled=false;
 }
}
refresh?.addEventListener('click',load);
load();
