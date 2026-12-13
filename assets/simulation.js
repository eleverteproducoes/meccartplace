import {fields,examples,names,simulate,parseInput} from './simulation-model.js';
const $=id=>document.getElementById('sim-'+id);
const money=n=>(n/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
const count=n=>n.toLocaleString('pt-BR',{maximumFractionDigits:2});
const el=(tag,text,cls='')=>{const n=document.createElement(tag);n.textContent=text;n.className=cls;return n};
const drafts=examples.map(s=>({...s}));
let active=1,results=[];
const tone=x=>x<0?'sim-negative':x>0?'sim-positive':'';
for(const [key,label,min,max] of fields){
 const wrap=el('label',label),input=el('input','','form-control');
 input.id='sim-'+key;input.inputMode=key==='views'?'numeric':'decimal';input.maxLength=14;
 input.title='De '+count(min)+' a '+count(max);
 input.addEventListener('input',()=>{drafts[active][key]=input.value;render()});
 wrap.append(input);$('inputs').append(wrap);
}
function show(){
 for(const [k] of fields)$(k).value=String(drafts[active][k]).replace('.',',');
 render();
}
function bar(label,v,scale,selected=false){
 const line=el('div','',selected?'sim-line sim-selected':'sim-line'),track=el('div','','sim-track'),fill=el('i','',tone(v));
 fill.style.width=Math.abs(v)/scale*50+'%';
 fill.style[v<0?'right':'left']='50%';
 track.append(fill);line.append(el('span',label),track,el('b',money(v),tone(v)));return line;
}
function render(){
 const months=Number($('horizon').value);
 let error='';
 const cases=drafts.map((draft,i)=>Object.fromEntries(fields.map(([k,label,min,max])=>{
  const n=parseInput(draft[k],k);
  if(i===active)$(k).setAttribute('aria-invalid',String(!Number.isFinite(n)));
  if(!Number.isFinite(n)&&!error)error=names[i]+' · '+label+' deve ficar entre '+count(min)+' e '+count(max)+(k==='views'?', sem casas decimais.':', com até duas casas decimais.');
  return [k,n];
 })));
 for(const id of ['summary','compare','chart','rows','break','message'])$(id).replaceChildren();
 $('title').textContent='Detalhamento mensal · '+names[active];
 $('export').disabled=true;
 if(!error)try{results=cases.map(s=>simulate(s,months))}catch(e){error=e.message}
 if(error){$('message').textContent=error;return}
 $('export').disabled=false;
 const r=results[active];
 for(const [title,value,cls] of [['Resultado · '+names[active],money(r.net),tone(r.net)],['Comissões',money(r.income)],['Despesas',money(r.expenses)],['Pedidos válidos',count(r.orders)]]){
  const card=el('div','');card.append(el('small',title),el('strong',value,cls));$('summary').append(card);
 }
 $('break').textContent=r.required===null?'As taxas atuais não geram comissão para cobrir as despesas.':r.required===0?'Sem despesas mensais a cobrir.':'Equilíbrio mensal estimado em '+count(r.required)+' visualizações.';
 const max=Math.max(1,...results.map(s=>Math.abs(s.net)));
 results.forEach((s,i)=>$('compare').append(bar(names[i],s.net,max,i===active)));
 const scale=Math.max(1,...r.rows.map(m=>Math.abs(m.net)));
 for(const m of r.rows){
  $('chart').append(bar('Mês '+m.month,m.net,scale));
  const tr=el('tr','');
  for(const v of [m.month,count(m.views),count(m.clicks),count(m.sales),money(m.revenue),money(m.costs),money(m.net),money(m.cumulative)])tr.append(el('td',v));
  $('rows').append(tr);
 }
}
$('case').onchange=()=>{active=Number($('case').value);show()};
$('horizon').onchange=render;
$('reset').onclick=()=>{drafts[active]={...examples[active]};show()};
$('export').onclick=()=>{
 const lines=[['Cenário simulado',...fields.map(f=>f[1]),'Mês','Visualizações','Cliques','Pedidos válidos','Comissões (R$)','Despesas (R$)','Resultado (R$)','Acumulado (R$)']];
 results.forEach((r,i)=>r.rows.forEach(m=>lines.push([names[i],...fields.map(([k])=>parseInput(drafts[i][k],k)),m.month,m.views,m.clicks.toFixed(2),m.sales.toFixed(2),...[m.revenue,m.costs,m.net,m.cumulative].map(x=>(x/100).toFixed(2))])));
 const csv=lines.map(row=>row.map(v=>String(v).replace('.',',')).join(';')).join('\r\n');
 const a=el('a','');a.href=URL.createObjectURL(new Blob(['\uFEFF',csv],{type:'text/csv;charset=utf-8'}));a.download='meccartplace-simulacao.csv';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000);
};
show();