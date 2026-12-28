const format=new Intl.DateTimeFormat('pt-BR',{dateStyle:'short',timeStyle:'short',timeZone:'America/Sao_Paulo'});
const metrics=[['over12h','Há mais de 12h'],['over24h','Há mais de 24h'],['noValid','Sem coleta válida'],['never','Nunca coletado'],['failed','Última tentativa falhou']];
const labels={failed:'Falha recente',never:'Nunca coletado',unverified:'Coleta sem evidência válida',over24h:'Mais de 24h',over12h:'Mais de 12h',recent:'Coleta recente'};
for(const panel of document.querySelectorAll('[data-collection-health]')){
 const status=panel.querySelector('[data-collection-status]'),grid=panel.querySelector('[data-collection-counts]'),advice=panel.querySelector('[data-collection-advice]'),list=panel.querySelector('[data-collection-products]'),btn=panel.querySelector('[data-collection-refresh]');
 let loading=false,loaded=false;
 async function refresh(){
  if(loading)return;loading=true;btn.disabled=true;status.textContent='Consultando última coleta válida…';
  try{
   const r=await fetch('/admin/collection-health',{cache:'no-store',signal:AbortSignal.timeout(10000)});
   if(!r.ok)throw Error('Saúde da coleta indisponível.');
   const data=await r.json();
   if(!data.counts||!Array.isArray(data.items))throw Error('Resposta indisponível.');
   const partial=data.status==='migration_pending';
   status.textContent=data.counts.active+' produtos ativos · '+format.format(data.updatedAt)+' (Brasília)'+(partial?' · Migration de tentativas pendente: leitura parcial.':'');
   grid.replaceChildren();
   for(const [key,label] of metrics){
    const card=document.createElement('div');card.className='collection-health-metric';
    card.dataset.metric=key;card.dataset.tone=data.counts[key]>0?'warning':'ready';
    const number=document.createElement('strong');number.textContent=partial&&['never','failed'].includes(key)?'—':Number.isInteger(data.counts[key])?String(data.counts[key]):'—';
    const name=document.createElement('span');name.textContent=label;card.append(number,name);grid.append(card);
   }
   const needs=data.counts.over12h||data.counts.noValid||data.counts.failed;
   advice.textContent=partial?'Finalize a migration do ambiente para registrar tentativas individuais. Não interprete a leitura parcial como ausência de falhas.':
    needs&&data.items.some(x=>x.failed&&x.lastError==='http_error')?'Há falhas HTTP recentes. Confira o anúncio normalmente pela Fila de Hoje na Central de Aprovações; não repita a coleta se o acesso foi recusado.':needs&&location.hostname==='meccartplace.pages.dev'?'Use a conferência rápida da Fila de Hoje. O coletor robusto continua restrito ao Preview; não force acesso negado.':needs?(data.paused?'Verificação automática pausada. Para conferir manualmente, execute node sync-precos.mjs e revise o lote.':'Execute node sync-precos.mjs agora (ou --auto na rotina de 08h e 18h) e revise as novas cotações.'):
    'Coleta em dia. Próxima rotina recomendada: 08h e 18h. A validade de preço continua 1h oficial / 24h alternativa.';
   list.replaceChildren();
   for(const item of data.items.filter(x=>x.status!=='recent'||x.over12h)){
    const li=document.createElement('li');
    li.textContent=item.name+' · '+(labels[item.status]||'Verificar')+' · '+(item.checkedAt?format.format(item.checkedAt):'Sem coleta válida')+(item.failed&&item.lastError?' · '+item.lastError:'');
    list.append(li);
   }
   if(!list.childElementCount){const li=document.createElement('li');li.textContent='Nenhum produto precisa de atenção nesta leitura.';list.append(li);}
  }catch{status.textContent='Saúde da coleta indisponível. Tente atualizar.';grid.replaceChildren();list.replaceChildren();advice.textContent='Sem dados: não significa zero.';}
  finally{loading=false;loaded=true;btn.disabled=false;}
 }
 btn.addEventListener('click',refresh);
 const observer=new IntersectionObserver(entries=>{if(!loaded&&entries.some(e=>e.isIntersecting))refresh();});
 observer.observe(panel);
}
