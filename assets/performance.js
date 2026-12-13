import {adaptive,modes,train} from './training.js';
const $=id=>document.getElementById('perf-'+id);
const el=(tag,text,cls='')=>{const node=document.createElement(tag);node.textContent=text;node.className=cls;return node};
const btn=(title,fn)=>{const b=el('button',title,'btn btn-outline-secondary btn-sm');b.type='button';b.onclick=fn;return b};
let data,busy=false;
function select(){
 const a=data.agents.find(x=>x.id===$('agent').value);
 $('target').value=a.target;$('quality').value=a.quality;$('learning').checked=!!a.learning;
 const model=train(data.ratings.filter(x=>x.agent_id===a.id));
 const list=data.logs.filter(x=>x.agent_id===a.id&&['ok','warning'].includes(x.status));
 const active=a.learning&&model.ready;
 if(active)list.sort((a,b)=>Number(a.rating!==null)-Number(b.rating!==null)||model.priority(b)-model.priority(a));
 const info=$('info');
 info.replaceChildren(el('h3',a.name+' · '+a.role),el('p',a.runs+' execuções · '+(a.warnings||0)+' avisos · '+(a.blocked||0)+' bloqueios · '+(a.errors||0)+' erros'));
 info.append(el('p',!a.learning?'Aprendizado pausado':(active?'Revisão priorizada':'Coletando avaliações')+' · '+model.size+' exemplos'));
 if(a.learning&&adaptive.includes(a.id))info.append(el('p',(model.preferred===null?'Em comparação':'Preferência estimada por '+modes[model.preferred])+' · '+modes.map((m,i)=>m+' ('+model.counts[i]+')').join(' / ')));
 else if(a.learning)info.append(el('p','O modelo deste agente organiza revisões. As instruções da tarefa permanecem fixas.'));
 const root=$('logs');root.replaceChildren();
 if(!list.length)root.append(el('p','Sem execuções avaliáveis nos últimos 80 registros da equipe.'));
 for(const r of list){
  const box=el('details','','mb-2 border rounded p-3 text-break');
  box.append(el('summary',r.title+' · '+(r.rating===null?'A avaliar':r.rating?'Útil':'Precisa melhorar')),el('p',new Date(r.created_at).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo'})+' · '+(modes[r.arm]||'Original'),'hint mt-2'),el('p',r.detail));
  const actions=el('div','','d-flex flex-wrap gap-2');
  for(const [value,title] of [[1,'Útil'],[0,'Precisa melhorar'],[null,'Retirar avaliação']]){
   if(value!==r.rating)actions.append(btn(title,()=>load({id:a.id,action:'rate',log:r.id,rating:value})));
  }
  box.append(actions);root.append(box);
 }
}
async function load(payload){
 if(busy)return;
 busy=true;$('msg').textContent='Atualizando…';
 const old=$('agent').value;
 $('settings').inert=true;$('agent').disabled=true;$('logs').inert=true;
 try{
 const r=await fetch('/admin/performance',payload?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)}:{cache:'no-store'});
 if(!r.ok)throw Error();
 const d=await r.json();if(!d.agents?.length)throw Error();data=d;
 $('summary').textContent='Últimos 30 dias · Histórico parcial iniciado com até 80 registros da equipe. Utilidade considera somente avaliações humanas.';
 $('body').replaceChildren();$('agent').replaceChildren();
 for(const a of data.agents){
  $('agent').append(new Option(a.name,a.id));
  const row=el('tr',''),name=el('td','');
  name.append(btn(a.name,()=>{$('agent').value=a.id;select();$('agent').focus()}));
  const pct=a.rated?100*a.useful/a.rated:null;
  row.append(name,el('td',a.ok+' / '+a.target,a.ok>=a.target?'text-success':''),el('td',(pct===null?'—':pct.toFixed(1)+'%')+' / '+a.quality+'%',pct>=a.quality?'text-success':''),el('td',a.rated));
  $('body').append(row);
 }
 if(old)$('agent').value=old;
 select();$('msg').textContent=payload?'Registro atualizado.':'Indicadores atualizados.';
 }catch{$('msg').textContent='Não foi possível confirmar os dados. Atualize os indicadores.'}
 finally{busy=false;$('settings').inert=!data;$('agent').disabled=!data;$('logs').inert=false}
}
$('agent').onchange=select;
$('settings').onsubmit=e=>{e.preventDefault();load({action:'goal',id:$('agent').value,target:Number($('target').value),quality:Number($('quality').value),learning:Number($('learning').checked)})};
$('refresh').onclick=()=>load();
load();