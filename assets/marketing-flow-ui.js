const root=document.getElementById('fluxo');
if(root){
 const order=['review','blocked','ready','active'];
 const names={review:'Revisar',blocked:'Resolver pendência',ready:'Prontas para avançar',active:'Acompanhar'};
 const channels={instagram:'Instagram',facebook:'Facebook',whatsapp:'WhatsApp',tiktok:'TikTok',email:'E-mail'};
 const empty={review:'Nenhuma proposta de marketing aguarda revisão.',blocked:'Nenhuma campanha com bloqueio de link nesta lista.',ready:'Ainda não há campanha pronta para avançar.',active:'Nenhuma campanha ativa para acompanhar.'};
 const $=id=>document.getElementById(id), el=(tag,txt,cls)=>{
  const n=document.createElement(tag);n.textContent=txt||'';if(cls)n.className=cls;return n;
 };
 const params=new URLSearchParams(location.search),focus=params.get('campanha');
 let board=null,stage='',loading=false;
 function render(){
  const controls=$('flow-filters'),items=$('flow-items'),priority=$('flow-priority');
  for(const button of controls.querySelectorAll('button')){
   const k=button.dataset.flow;button.textContent=names[k]+' · '+board[k].count;
   button.setAttribute('aria-pressed',String(stage===k));
  }
  const group=board[stage],first=group.items[0];
  priority.replaceChildren();
  if(first){
   const main=el('a',first.action,'btn btn-primary');main.href=first.href;
   priority.append(el('p','Próximo passo','flow-eyebrow'),el('h3',first.name),el('p',first.label+' · '+first.note),main);
   priority.hidden=false;
  }else priority.hidden=true;
  items.replaceChildren();
  if(!first)items.append(el('p',empty[stage],'hint'));
  else if(group.count>1){
   const more=el('details','','flow-more');more.append(el('summary',(group.count-1)+' outro(s) nesta etapa'));
   for(const item of group.items.slice(1)){
    const row=el('article','','flow-row'),title=el('h3',item.name),act=el('a',item.action,'btn btn-outline-secondary');
    act.href=item.href;
    row.append(title,el('p',(channels[item.channel]?channels[item.channel]+' · ':'')+item.label),act);more.append(row);
   }
   if(group.count>group.items.length){
    const open=el('a',stage==='review'?'Abrir fila de revisão completa':'Abrir lista de campanhas','btn btn-outline-secondary');
    open.href=stage==='review'?'/admin/revisoes#propostas':'#campanhas';more.append(open);
   }
   items.append(more);
  }
 }
 async function load(){
  if(loading)return;loading=true;const refresh=$('flow-refresh');refresh.disabled=true;
  try{
   const url='/admin/marketing-flow'+(focus?'?campanha='+encodeURIComponent(focus):'');
   const r=await fetch(url,{cache:'no-store',headers:{Accept:'application/json'}}),data=await r.json();
   if(!r.ok)throw Error(data.error||'O fluxo está indisponível.');
   board=data;
   const a=data.audit;
   $('flow-facts').hidden=!a;
   if(a)$('flow-facts-totals').textContent=a.checked+' campanha(s): '+a.editorial+' sem alegações comerciais detectadas, '+a.price+' com preço oficial compatível e '+a.hold+' com informação pendente.';

   stage=stage||order.find(k=>focus&&data[k].items.some(item=>item.id===focus))||order.find(k=>data[k].count)||'review';
   $('flow-status').textContent='Estas etapas organizam o trabalho. Nenhuma delas publica nas redes.';
   $('flow-filters').hidden=false;render();
  }catch(e){
   $('flow-status').textContent=e.message; $('flow-priority').hidden=true; $('flow-filters').hidden=true; $('flow-items').replaceChildren(); $('flow-facts').hidden=true;
  }finally{loading=false;refresh.disabled=false;}
 }
 $('flow-refresh').onclick=load;
 $('flow-filters').addEventListener('click',e=>{
  const k=e.target.closest('button')?.dataset.flow;
  if(board&&order.includes(k)){stage=k;render();}
 });
 document.addEventListener('marketing-saved',()=>{if(!root.hidden&&!root.hasAttribute('data-workspace-inactive'))load()});
 document.addEventListener('admin-workspace-change',e=>{if(e.detail==='fluxo')load();});
 if(!location.hash||location.hash==='#fluxo')load();
}
