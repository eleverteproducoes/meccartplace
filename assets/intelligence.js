(() => {
 const $=id=>document.getElementById(id),n=(tag,cls,txt)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(txt!==undefined)e.textContent=txt;return e};
 const labels={critical:'Crítica',attention:'Atenção',opportunity:'Oportunidade',info:'Informativa'},num=v=>v.toLocaleString('pt-BR'),money=v=>new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'}).format(v/100),fmt=v=>new Date(v).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo'});
 let busy=false,data=null;
 function stat(label,value){const card=n('section','card');card.append(n('h2','',label),n('strong','',String(value)));return card}
 function alerts(){if(!data)return;const root=$('intel-alerts');root.replaceChildren();const f=$('intel-filter').value;
 for(const a of data.alerts.filter(a=>f==='all'||f===a.level)){const row=n('article','intel-alert'),head=n('div','intel-alert-head'),badge=n('span','intel-badge',labels[a.level]);badge.dataset.level=a.level;head.append(badge,n('small','',a.area));const link=n('a','btn btn-outline-secondary',a.action);link.href=a.href;row.append(head,n('h3','',a.title),n('p','hint',a.detail),link);root.append(row)}
 if(!root.children.length)root.append(n('p','hint',f==='all'?'Nenhum alerta segundo as regras atuais. Isso não garante ausência de problemas.':'Nenhum alerta desta prioridade.'));
 }
 function render(){
 const d=data;$('intel-metrics').replaceChildren(...Object.keys(labels).map(k=>stat(labels[k],d.alerts.filter(a=>a.level===k).length)));alerts();
 const summary=$('intel-summary');summary.replaceChildren();
 for(const [label,value,detail] of [
 ['Catálogo',d.catalog?num(d.catalog.visible)+' visíveis':'Indisponível',d.catalog?num(d.catalog.hidden)+' ocultos · versão '+d.catalog.revision:''],
 ['Tráfego',d.traffic?num(d.traffic.views)+' visualizações':'Indisponível',d.traffic?num(d.traffic.clicks)+' cliques em 7 dias':''],
 ['Caixa do mês',d.finance?money(d.finance.net):'Indisponível',d.finance?money(d.finance.received)+' recebidos · '+money(d.finance.paid)+' pagos':''],
 ['Marketing',d.marketing?num(d.marketing.active)+' ativas':'Indisponível',d.marketing?num(d.marketing.total)+' campanhas cadastradas':''],
 ['Backups',d.jobs?(d.jobs.backupAt?fmt(d.jobs.backupAt):'Sem cópia programada'):'Indisponível','Última cópia de conteúdo no D1'],
 ['Executor',d.jobs?(d.jobs.heartbeat?fmt(d.jobs.heartbeat):'Sem sinal'):'Indisponível','Último sinal do Worker']]){
 const card=n('div','intel-summary-card');card.append(n('small','',label),n('strong','',value),n('p','hint',detail));summary.append(card)}
 const reports=$('intel-reports');reports.replaceChildren();for(const r of d.reports){const row=n('div','intel-report-row');const link=n('a','btn btn-outline-secondary','Baixar JSON');link.href='/admin/intelligence-report?id='+encodeURIComponent(r.id);link.download='';row.append(n('span','',fmt(r.created)),link);reports.append(row)}if(!d.reports.length)reports.append(n('p','hint','Nenhum relatório salvo.'));
 }
 async function load(generate=false){
 if(busy)return;busy=true;$('intel-refresh').disabled=$('intel-report').disabled=true;$('intel-status').textContent=generate?'Gerando relatório…':'Consultando módulos…';
 try{
 let resultText='';
 if(generate){const r=await fetch('/admin/jobs',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'run',job:'report'}),cache:'no-store'});const j=await r.json();if(!r.ok)throw Error(j.error||'Falha na geração.');const result=j.rules.find(x=>x.job==='report');resultText=result?.detail||'Consulte o histórico de execução.'}
 const r=await fetch('/admin/intelligence-data',{cache:'no-store'}),d=await r.json();if(!r.ok)throw Error(d.error||'Falha no diagnóstico.');data=d;render();$('intel-status').textContent=(resultText?resultText+' · ':'')+'Diagnóstico de '+fmt(d.now);
 }catch(e){$('intel-status').textContent=e.message+(data?' · Exibindo último diagnóstico carregado.':'')}finally{busy=false;$('intel-refresh').disabled=false;$('intel-report').disabled=!data}
 }
 $('intel-refresh').onclick=()=>load();$('intel-report').onclick=()=>load(true);$('intel-filter').onchange=alerts;load();
})();