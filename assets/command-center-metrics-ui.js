// Display only the bounded, documented commercial snapshot. Source/period are
// kept separate: no conversion funnel is implied by these unrelated windows.
export const metricLabels=[
 ['views','Visualizações','/admin/conexoes#metricas-redes','activity','count'],
 ['attributedClicks','Cliques com origem','/admin/marketing#desempenho','link','count'],
 ['purchases','Compras confirmadas','/admin/marketing#conciliacao','box','count'],
 ['commissionReceived','Comissões recebidas','/admin/financeiro#lancamentos','wallet','cents']
];
const states={ok:'Registro disponível',stale:'Histórico · desatualizado',unavailable:'Indisponível',blocked:'Bloqueado'};
const n=new Intl.NumberFormat('pt-BR');
const money=new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'});
const date=new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Sao_Paulo',dateStyle:'short',timeStyle:'short'});
const validNumber=x=>Number.isSafeInteger(x)&&x>=0;
const validTimestamp=x=>Number.isSafeInteger(x)&&x>0&&x<=8640000000000000;
function asDate(value){
 if(typeof value!=='string')return '—';
 if(/^\d{4}-\d{2}-\d{2}$/.test(value)){const [y,m,d]=value.split('-');return d+'/'+m+'/'+y;}
 const t=Date.parse(value);return Number.isFinite(t)?date.format(t):'—';
}
function windowLabel(m){
 const from=asDate(m.from),to=asDate(m.to);
 return from==='—'||to==='—'?'Período não confirmado':from+' a '+to;
}
function readMetric(m,unit){
 if(!m||!Object.hasOwn(states,m.state)||m.unit!==unit||((m.state==='ok'||m.state==='stale')&&!validNumber(m.value)))return null;
 return m;
}
function shownValue(m,unit){
 return m&&['ok','stale'].includes(m.state)?unit==='cents'?money.format(m.value/100):n.format(m.value):'—';
}
function sourceText(m){return typeof m?.source==='string'&&m.source?m.source:'Fonte não confirmada';}
const stateLabel=m=>states[m?.state]||'Indisponível';
const stateTone=m=>m?.state==='ok'?'ok':m?.state==='stale'?'warn':'error';
function text(tag,cls,value){const x=document.createElement(tag);if(cls)x.className=cls;if(value!==undefined)x.textContent=value;return x;}
function validTrend(m){
 if(!readMetric(m,'count')||!['ok','stale'].includes(m.state)||!Array.isArray(m.points)||!m.points.length||m.points.length>8)return false;
 let prior='';
 for(const p of m.points){
  if(typeof p.day!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(p.day)||p.day<=prior||!validNumber(p.clicks)||!validNumber(p.attributed)||p.attributed>p.clicks)return false;
  prior=p.day;
 }
 return m.points.reduce((sum,p)=>sum+p.clicks,0)===m.value;
}
export function renderCommercial(container,snapshot,{refresh,icon,loading=false}={}){
 const d=snapshot?.version===1?snapshot:null;
 const head=text('header','obs-commercial-head'),intro=text('div');
 intro.append(text('h2','','Resultados da operação'),text('p','obs-sub','Cada indicador tem sua própria fonte e período. Não são etapas do mesmo funil.'));
 const action=text('button','obs-secondary','Atualizar resultados');action.type='button';action.disabled=loading;action.addEventListener('click',refresh);
 head.append(intro,action);
 const stamp=text('p','obs-commercial-stamp',loading?'Consultando dados…':validTimestamp(d?.observedAt)?'Consulta em '+date.format(d.observedAt)+' · Brasília':'Consulta comercial indisponível. Tente atualizar.');
 stamp.setAttribute('role','status');
 const cards=text('div','obs-commercial-kpis');
 for(const [key,label,href,glyph,unit] of metricLabels){
  const m=readMetric(d?.metrics?.[key],unit),card=text('article','obs-commercial-card'),title=text('div','obs-commercial-title');
  if(icon)title.insertAdjacentHTML('beforeend',icon(glyph));title.append(text('h3','',label));
  const value=text('strong','obs-commercial-value',shownValue(m,unit));
  const partial=typeof m?.coverage==='string'&&/parcial|consulta limitada|omitidos/i.test(m.coverage);
  const state=text('span','obs-badge '+(partial?'warn':stateTone(m)),loading?'Consultando':m?.state==='ok'&&partial?'Parcial':stateLabel(m));
  const coverage=text('p','obs-commercial-coverage',typeof m?.coverage==='string'&&m.coverage?m.coverage:'Cobertura não confirmada.');
  const provenance=text('div','obs-commercial-provenance');
  provenance.append(text('p','',sourceText(m)),text('p','',m?windowLabel(m):'Período não confirmado'));
  provenance.append(text('p','',validTimestamp(m?.observedAt)?'Atualizado: '+date.format(m.observedAt)+' · Brasília':'Atualização não confirmada'));
  const detail=text('details','obs-commercial-details');detail.append(text('summary','','Como interpretar'));
  if(typeof m?.note==='string'&&m.note)detail.append(text('p','',m.note));
  const a=text('a','obs-text-link','Ver relatório ↗');a.href=href;
  card.append(title,value,state,coverage,provenance);if(m?.note)card.append(detail);card.append(a);cards.append(card);
 }
 const plot=text('section','obs-box obs-commercial-chart');
 const rawTrend=readMetric(d?.trend,'count');
 const trend=rawTrend&&['ok','stale'].includes(rawTrend.state)&&!validTrend(rawTrend)?null:rawTrend;
 const h=text('div','obs-chart-head');h.append(text('h3','','Cliques de saída por dia'),text('span','obs-badge '+stateTone(trend),loading?'Consultando':stateLabel(trend)));plot.append(h);
 plot.append(text('p','obs-sub','Cliques registrados, não pessoas únicas nem compras. Canal registrado (src) é uma parte do total.'));
 if(validTrend(trend)){
  const max=Math.max(1,...trend.points.map(p=>p.clicks));
  const bars=text('div','obs-commercial-bars');bars.setAttribute('aria-hidden','true');
  for(const p of trend.points){
   const col=text('div','obs-commercial-col'),track=text('div','obs-commercial-track'),stack=text('div','obs-commercial-stack');
   stack.style.height=(p.clicks/max*100)+'%';
   const known=text('span','obs-known'),unknown=text('span','obs-unknown');
   known.style.flex=String(p.attributed);unknown.style.flex=String(p.clicks-p.attributed);
   stack.append(unknown,known);track.append(stack);
   col.title=p.day+' · '+n.format(p.clicks)+' cliques; '+n.format(p.attributed)+' com canal';
   const [y,m,day]=p.day.split('-');col.append(track,text('small','',day+'/'+m));bars.append(col);
  }
  const legend=text('div','obs-commercial-legend');
  for(const [cls,label] of [['obs-known','Com canal registrado'],['obs-unknown','Sem canal']]){const row=text('span');row.append(text('i',cls),document.createTextNode(label));legend.append(row);}
  plot.append(text('p','obs-commercial-total',n.format(trend.value)+' cliques registrados no período'),bars,legend);
  if(!trend.value)plot.append(text('p','obs-sub','Nenhum clique registrado nesta janela consultada.'));
  const table=text('table','obs-data-table'),thead=text('thead'),hr=text('tr');
  for(const header of ['Dia','Total','Com canal','Sem canal']){const th=text('th','',header);th.scope='col';hr.append(th);}
  thead.append(hr);const tbody=text('tbody');
  for(const p of trend.points){const row=text('tr');for(const value of [asDate(p.day),n.format(p.clicks),n.format(p.attributed),n.format(p.clicks-p.attributed)])row.append(text('td','',value));tbody.append(row);}
  table.append(thead,tbody);const details=text('details','obs-commercial-details');details.append(text('summary','','Ver valores por dia'),table);plot.append(details);
 }else plot.append(text('p','obs-commercial-empty',loading?'Consultando série diária…':'Série diária indisponível. Não é possível concluir que houve zero cliques.'));
 if(trend){plot.append(text('p','obs-commercial-source',sourceText(trend)+' · '+windowLabel(trend)));if(trend.coverage)plot.append(text('p','obs-sub',trend.coverage));if(trend.note)plot.append(text('p','obs-sub',trend.note));}
 const open=text('a','obs-text-link','Abrir desempenho ↗');open.href='/admin/marketing#desempenho';plot.append(open);
 container.replaceChildren(head,stamp,cards,plot);
}
