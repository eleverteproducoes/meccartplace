const paceRoot=document.getElementById('ritmo-campanhas');
if(paceRoot){
 const $=name=>paceRoot.querySelector('[data-pace="'+name+'"]');
 const form=$('form'),note=$('note'),reason=$('reason'),direction=$('direction'),submit=$('submit');
 const time=new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Sao_Paulo',dateStyle:'short',timeStyle:'short'});
 let current=null,busy=false;
 function render(data){
  current=data;
  const {level,current:limits,capacity,used,next,evidence}=data;
  $('level').textContent=limits.name;
  $('counts').textContent=capacity.active+' de '+limits.active+' ativas · '+capacity.planned+' de '+limits.planned+' planejadas · '+used+' de '+limits.launches+' ativações nos últimos 7 dias.';
  $('limits').textContent=capacity.planned>=limits.planned?'Fila no limite: use um rascunho existente ou encerre o que não será usado.':'Há espaço para '+(limits.planned-capacity.planned)+' novo(s) rascunho(s).';
  $('next').textContent=data.nextStart?'Próxima vaga para uma campanha diferente: '+time.format(data.nextStart)+'.':'Há vaga na janela de ativações, sujeita ao limite de campanhas ativas.';
  $('signals').textContent='Últimos 30 dias: '+evidence.clicks+' cliques atribuídos a produtos e '+evidence.commissionCampaigns+' campanha(s) com comissão aprovada e conciliada. Cliques não são vendas.';
  $('advance').textContent=next?'Para subir para '+next.name+': pelo menos 7 dias neste nível, '+next.clicks+' cliques e '+next.commissionCampaigns+' campanha(s) com comissão aprovada. A decisão é manual.':'Este é o maior nível disponível. Nada é ampliado automaticamente.';
  direction.replaceChildren(new Option('Escolha a mudança',''));
  if(data.canAdvance)direction.append(new Option('Subir um nível',String(level+1)));
  if(level>0)direction.append(new Option('Reduzir um nível',String(level-1)));
  form.hidden=direction.options.length<2;
  const history=$('history');history.replaceChildren(...data.history.map(d=>{
   const el=document.createElement('li');el.textContent=time.format(d.updated_ms)+' · '+['Piloto','Expansão controlada','Ritmo validado'][d.level]+' · '+d.reason;return el;
  }));
  $('log').hidden=!data.history.length;
 }
 async function read(body){
  if(busy)return;
  busy=true;$('refresh').disabled=submit.disabled=true;
  note.textContent=body?'Registrando decisão…':'Consultando o ritmo…';
  try{
   const r=await fetch('/admin/campaign-pace',{cache:'no-store',headers:{Accept:'application/json',...(body?{'Content-Type':'application/json'}:{})},...(body?{method:'POST',body:JSON.stringify(body)}:{})});
   const data=await r.json();
   if(!r.ok)throw Error(data.error||'Ritmo indisponível.');
   render(data);note.textContent=body?'Nível registrado. Nenhuma campanha foi ativada ou encerrada.':'';
   if(body)reason.value='';
  }catch(e){note.textContent=e.message;}finally{busy=false;$('refresh').disabled=submit.disabled=false;}
 }
 form.addEventListener('submit',e=>{
  e.preventDefault();
  if(!current||!direction.value)return;
  if(!window.confirm('Registrar o novo limite? Nenhuma campanha existente muda de situação.'))return;
  void read({target:Number(direction.value),version:current.version,reason:reason.value});
 });
 $('refresh').addEventListener('click',()=>read());
 document.addEventListener('marketing-saved',()=>read());
 document.addEventListener('admin-workspace-change',e=>{if(e.detail==='fluxo')read();});
 if(!location.hash||location.hash==='#fluxo'||location.hash==='#ritmo-campanhas')read();
}
