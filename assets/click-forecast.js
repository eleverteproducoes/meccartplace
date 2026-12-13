import {forecast} from './click-model.js';
const $=id=>document.getElementById('fc-'+id);
const el=(tag,text,cls='')=>{const n=document.createElement(tag);n.className=cls;n.textContent=text;return n};
const labels={rise:'Em alta',fall:'Em queda',waiting:'Aguardando dados',limited:'Base pequena',stable:'Sem sinal forte',volatile:'Erro alto'};
const format=n=>n.toLocaleString('pt-BR',{maximumFractionDigits:1});
let data,rows=[],loading=false;
function date(i){
 return new Date(Date.parse(data.day+'T12:00:00Z')+i*86400000).toLocaleDateString('pt-BR',{day:'2-digit',month:'2-digit',timeZone:'America/Sao_Paulo'});
}
function chart(values,offset){
 const graph=el('div','','fc-bars'),max=Math.max(1,...values);
 values.forEach((v,i)=>{
  const col=el('div',''),bar=el('i','');
  bar.style.height=v===null?'0':Math.round(52*v/max)+'px';
  col.append(el('b',v===null?'—':format(v)),bar,el('small',date(offset+i)));
  graph.append(col);
 });
 return graph;
}
function render(){
 const grid=$('grid');grid.replaceChildren();
 for(const p of rows){
  if($('filter').value!=='all'&&$('filter').value!==p.state)continue;
  const card=el('article','','fc-item'),header=el('div','','fc-head'),waiting=p.state==='waiting';
  header.append(el('h3',p.name),el('span',labels[p.state],'fc-'+p.state));
  card.append(header,el('p',p.recent+(p.recent===1?' clique':' cliques')+' nos últimos 7 dias · '+p.prior+' nos 7 anteriores','hint'));
  if(waiting){
   card.append(el('strong',p.total+(p.total===1?' clique':' cliques')+' no período · '+p.active+(p.active===1?' dia com cliques':' dias com cliques')),el('p',p.note,'hint'),el('small','Últimos 7 dias · traço indica dia sem visualizações'));
   card.append(chart(p.clicks.slice(-7).map((c,i)=>data.views[14+i]||c?c:null),-7));
  }else{
   card.append(el('strong','≈ '+format(p.expected)+' cliques em 7 dias'),el('p','Erro médio recente de '+format(p.error)+' clique(s) por dia','hint'),chart(p.daily,0),el('p',p.note));
  }
  const a=el('a',p.state==='rise'?'Planejar teste →':p.state==='fall'?'Conferir oferta →':'Ver tráfego →');
  a.href=p.state==='rise'?'/admin/equipe#laboratorio':p.state==='fall'?'/admin/ofertas?product='+encodeURIComponent(p.id)+'#comparar':'/admin#trafego';
  card.append(a);grid.append(card);
 }
 if(!grid.children.length)grid.append(el('p',rows.length?'Nenhum produto neste filtro.':'Nenhum produto visível na vitrine.'));
}
async function refresh(){
 if(loading)return;
 loading=true;$('filter').disabled=true;$('period').textContent='Atualizando projeções…';
 try{
  const res=await fetch('/admin/click-forecast',{cache:'no-store',signal:AbortSignal.timeout(15000)});
  if(!res.ok)throw Error();
  data=await res.json();
  rows=data.products.map(p=>({...p,...forecast(data.views,p.clicks)})).sort((a,b)=>b.recent-a.recent);
  $('period').textContent='Janela de previsão de '+date(0)+' a '+date(6)+' · São Paulo';
  const overview=$('overview');overview.replaceChildren();
  for(const [title,value] of [['Dias com visualizações',data.views.filter(Boolean).length+' / 21'],['Produtos com previsão',rows.filter(p=>p.daily).length+' / '+rows.length],['Em alta',rows.filter(p=>p.state==='rise').length],['Em queda',rows.filter(p=>p.state==='fall').length]]){
   const stat=el('div','');stat.append(el('small',title),el('b',value));overview.append(stat);
  }
  render();$('filter').disabled=false;
 }catch{$('period').textContent='Histórico indisponível. Use Atualizar diagnóstico para tentar novamente.';$('grid').replaceChildren();$('overview').replaceChildren()}
 finally{loading=false}
}
$('filter').onchange=render;
document.getElementById('intel-refresh').addEventListener('click',refresh);
refresh();