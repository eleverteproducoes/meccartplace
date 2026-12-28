import {colors,periods,socialSummary,receivedSummary,dateRanges} from './affiliate-overview-model.js';
import {today} from './finance-model.js';
const root=document.getElementById('affiliate-overview');
if(root){
 const number=new Intl.NumberFormat('pt-BR'),money=new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'});
 const fmtDate=s=>s?.split('-').reverse().join('/')||'—';
 const byId=id=>document.getElementById(id),select=byId('affiliate-period'),status=byId('affiliate-overview-status');
 let reports=[],finance=null,socialFailed=false,financeFailed=false;
 const el=(tag,txt,cls)=>{const e=document.createElement(tag);if(txt!==undefined)e.textContent=txt;if(cls)e.className=cls;return e};
 const svg=(tag,attrs)=>{const e=document.createElementNS('http://www.w3.org/2000/svg',tag);for(const [key,value] of Object.entries(attrs))e.setAttribute(key,String(value));return e};
 function chart(id,summary,format,note){
  const target=byId(id);target.replaceChildren();
  const figure=el('div',undefined,'affiliate-chart-body');
  const ring=el('div',undefined,'affiliate-ring');
  const image=svg('svg',{viewBox:'0 0 120 120','aria-hidden':'true',focusable:'false'});
  image.append(svg('circle',{cx:60,cy:60,r:48,fill:'none',stroke:'var(--line)','stroke-width':16}));
  let offset=0;
  if(summary.total>0)for(const row of summary.rows){
   if(!row.value)continue;
   const percent=row.value/summary.total*100;
   image.append(svg('circle',{cx:60,cy:60,r:48,fill:'none',stroke:colors[row.id]||colors.other,'stroke-width':16,pathLength:100,'stroke-dasharray':percent+' '+(100-percent),'stroke-dashoffset':-offset,transform:'rotate(-90 60 60)'}));
   offset+=percent;
  }
  ring.append(image,el('div',summary.total===null?'—':format.format(summary.total),'affiliate-total'));
  const list=el('ul',undefined,'affiliate-legend');
  for(const row of summary.rows){
   const line=el('li'),name=el('span',undefined,'affiliate-legend-name'),dot=el('span',undefined,'affiliate-dot');
   dot.style.backgroundColor=colors[row.id]||colors.other;name.append(dot,el('span',row.label));
   line.append(name,el('strong',row.value===null?'—':format.format(row.value)));
   if(summary.total>0&&row.value!==null)line.append(el('small',Math.round(row.value/summary.total*100)+'%'));
   list.append(line);
  }
  if(!summary.rows.length)list.append(el('li','Sem registros confirmados.','hint'));
  figure.append(ring,list);target.append(figure,el('p',note,'affiliate-note'));
 }
 const empty={rows:[],total:null,coverage:0};
 function render(){
  const label=select.value?select.value.split('|').map(fmtDate).join(' a '):'Sem período registrado';
  for(const [metric,id] of [['views','affiliate-views'],['clicks','affiliate-clicks']]){
   const summary=socialSummary(reports,select.value,metric);
   chart(id,summary,number,socialFailed?'Relatórios indisponíveis.':label+' · '+summary.coverage+'/5 redes com dados; total parcial dos relatórios, não pessoas únicas.');
  }
  const range=dateRanges(today());
  for(const [start,id] of [[range.week,'affiliate-week'],[range.month,'affiliate-month']]){
   const summary=finance?receivedSummary(finance,start,range.end):empty;
   chart(id,summary,money,financeFailed?'Financeiro indisponível.':fmtDate(start)+' a '+fmtDate(range.end)+' · Comissões recebidas registradas; faturamento e vendas ainda sem relatório verificável. Sem registro não significa zero.');
  }
  const last=reports.filter(r=>r.start+'|'+r.end===select.value).map(r=>r.captured).filter(x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)).sort().at(-1);
  status.textContent=socialFailed||financeFailed?'Parte dos relatórios não está disponível. Nenhum número foi estimado.':'Dados registrados nas plataformas e no financeiro; não são métricas em tempo real.'+(last?' Última captura das redes: '+fmtDate(last)+'.':' Sem data de captura das redes.');
 }
 async function json(url){const r=await fetch(url,{cache:'no-store'});if(!r.ok)throw Error('indisponível');return r.json()}
 async function load(){
  byId('affiliate-overview-refresh').disabled=true;status.textContent='Consultando relatórios…';
  const selected=select.value;
  const [social,ledger]=await Promise.allSettled([json('/admin/social-metrics-data'),json('/admin/finance-data')]);
  socialFailed=social.status!=='fulfilled'||!Array.isArray(social.value?.snapshots);
  financeFailed=ledger.status!=='fulfilled'||!Array.isArray(ledger.value?.entries);
  reports=socialFailed?[]:social.value.snapshots;finance=financeFailed?null:ledger.value;
  select.replaceChildren();
  const available=periods(reports);
  for(const p of available){const option=el('option',fmtDate(p.start)+' a '+fmtDate(p.end));option.value=p.key;select.append(option)}
  if(!available.length){const option=el('option','Sem relatório registrado');option.value='';select.append(option)}
  if(available.some(p=>p.key===selected))select.value=selected;
  select.disabled=!available.length;
  render();byId('affiliate-overview-refresh').disabled=false;
 }
 select.addEventListener('change',render);byId('affiliate-overview-refresh').addEventListener('click',load);load();
}
