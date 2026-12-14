const money=v=>(v/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
export function summary(d){
 const {heartbeat,team,cash,leader,trials,open,month}=d.executive||{};
 const age=heartbeat?.checked?Math.max(0,Math.floor((d.now-heartbeat.checked)/60000)):null;
 const cards=[],alerts=[],next=[];
 const health='/admin/automacoes#saude-worker',finance='/admin/financeiro#rentabilidade',teamLink='/admin/equipe#desempenho',reviews='/admin/revisoes#propostas';
 const delayed=age===null||age>=15;
 cards.push(['Agendador',age===null?'Sem sinal':age<1?'Agora':age+' min atrás',age===null?'Verificar monitor':'Último sinal do Worker',health,delayed]);
 cards.push(['Execuções OK',team?(team.good||0)+' de '+team.runs:'—',team?team.agents+' agentes · 30 dias':'Dados indisponíveis',teamLink]);
 cards.push(['Para aprovar',d.reviews?.total??'—','Propostas na fila',reviews]);
 cards.push(['Caixa do mês',cash?(cash.movements?money(cash.net):'Sem registros'):'—',month?month.split('-').reverse().join('/')+' · recebido menos pago':'Dados indisponíveis',finance,cash?.net<0]);
 if(d.autopilot?.emergency_stop)alerts.push(['Freio de emergência acionado','Confira o motivo antes de retomar.','#piloto-automatico']);
 if(delayed)alerts.push(['Verificar agendador',age===null?'Não foi possível confirmar o último sinal.':'Último sinal há '+age+' minutos.',health]);
 if(d.agents?.total)alerts.push(['Inspecionar agentes · '+d.agents.total,d.agents.items[0]?.name||'Falha ou bloqueio',teamLink.replace('desempenho','especialistas')]);
 if(d.offers?.total)alerts.push(['Conferir ofertas · '+d.offers.total,d.offers.items[0]?.reason||'Revisar condições das ofertas.','/admin/ofertas#comparar']);
 if(cash?.net<0)alerts.push(['Revisar saídas do mês',money(cash.net)+' de saldo no período.',finance]);
 if(d.reviews?.total)alerts.push(['Revisar propostas · '+d.reviews.total,d.reviews.items[0]?.title||'Aguardando sua decisão.',reviews]);
 if(!d.offers||!d.agents||!d.reviews||!d.autopilot||!team||!cash||!open||!trials)alerts.push(['Resumo parcial','Há fontes indisponíveis. Atualize o resumo.','#visao-operacional']);
 if(!alerts.length)alerts.push(['Sem alertas nos indicadores consultados','Abrir a fila operacional.','#visao-operacional']);
 if(open?.total)next.push(['Avaliar decisões · '+open.total,'Registrar o que aconteceu nos testes anteriores.','/admin/financeiro#ceo']);
 if(leader?.balance>0)next.push(['Maior saldo atribuído · '+money(leader.balance),leader.name+' · confira custos sem atribuição antes de ampliar.',finance]);
 else next.push(['Conferir vínculos financeiros','Relacione comissões e despesas às campanhas.','/admin/financeiro#lancamentos']);
 next.push([trials?'Testes em acompanhamento · '+trials.total:'Consultar testes comerciais','Comparar campanhas e revisar resultados.','/admin/equipe#laboratorio']);
 next.push(['Qualidade das entregas',team?(team.rated?(team.useful||0)+' úteis em '+team.rated+' avaliações · 30 dias':'Nenhuma avaliação nos últimos 30 dias.'):'Avaliações indisponíveis.',teamLink]);
 return {cards,alerts,next};
}
export function executiveView(data){
 const {cards,alerts,next}=summary(data);
 function link(title,detail,href,value,flag){
  const a=document.createElement('a');a.href=href;
  if(flag)a.className='exec-risk';
  const titleNode=document.createElement(value===undefined?'strong':'span');titleNode.textContent=title;a.append(titleNode);
  if(value!==undefined){const v=document.createElement('b');v.textContent=value;a.append(v)}
  const p=document.createElement('small');p.textContent=detail;a.append(p);return a;
 }
 document.getElementById('exec-cards').replaceChildren(...cards.map(([t,v,d,h,f])=>link(t,d,h,v,f)));
 for(const [id,rows] of [['actions',alerts],['next',next]])document.getElementById('exec-'+id).replaceChildren(...rows.map(r=>link(...r)));
}