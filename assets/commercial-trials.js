import {types,compatible,fresh,learn} from './trial-model.js';
const $=k=>document.getElementById('trial-'+k);
const el=(tag,text,cls='')=>{const n=document.createElement(tag);n.textContent=text;n.className=cls;return n};
const cash=x=>(x/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL',maximumFractionDigits:4});
let data,busy=false;
function options(k,values){
 const prev=$(k).value;
 $(k).replaceChildren(...values.map(([v,label])=>new Option(label,v)));
 if(values.some(([v])=>v===prev))$(k).value=prev;
}
function tip(){
 if(!data)return;
 const agent=data.agents.find(a=>a.id===$('agent').value),kind=$('kind').value;
 const history=data.tests.filter(t=>t.agent===agent.id&&t.kind===kind);
 const m=learn(history,agent.id,kind);
 const ideas={title:'Use o benefício principal no início do título B.',description:'Explique uma limitação concreta na descrição B.',image:'Mostre a escala do produto na imagem B.',placement:'Mude apenas a posição do produto na vitrine B.',cta:'Compare uma chamada direta com uma pergunta em B.'};
 $('tip').replaceChildren(el('strong','Próximo teste · '+agent.name),el('p',agent.paused?'Aprendizado pausado nas metas do agente.':ideas[kind]+' '+m.tip),el('small',history.length+' comparações · '+history.filter(t=>t.state==='rejected').length+' recusadas · '+m.n+' válidas'+(m.n&&!agent.paused?' · B à frente em '+m.wins+' · Estimativa '+Math.round(100*m.score)+'%':'')));
}
function choices(){
 const used=new Set(data.tests.flatMap(t=>[t.a,t.b]));
 const available=data.campaigns.filter(c=>fresh(c)&&!used.has(c.id));
 const option=c=>[c.id,c.name+' · '+c.id.slice(-6)];
 options('a',[['','Escolher controle'],...available.map(option)]);
 const a=available.find(c=>c.id===$('a').value);
 const matches=available.filter(c=>compatible(a,c));
 options('b',[['','Escolher variação'],...matches.map(option)]);
 $('help').textContent=available.length<2?'Prepare duas campanhas planejadas, sem histórico, para começar.':!a?'Escolha A para filtrar campanhas compatíveis.':!matches.length?'Crie uma segunda campanha planejada com mesma data, destino, canal e meio.':'A aprovação não publica conteúdo.';
 $('create').disabled=!$('b').value;
}
function agentReport(){
 const select=document.getElementById('perf-agent');
 if(!data||!select.value)return;
 const a=data.agents.find(x=>x.id===select.value);
 if(!a)return;
 const items=data.tests.filter(t=>t.agent===a.id),box=$('performance');
 box.replaceChildren(el('strong','Histórico comercial · '+a.name),el('p',items.length+' comparações · '+items.filter(t=>t.state==='running').length+' em acompanhamento · '+items.filter(t=>t.state==='accepted').length+' aceitas · '+items.filter(t=>t.state==='rejected').length+' recusadas'));
 if(!a.paused)for(const [kind,label] of Object.entries(types)){
  const m=learn(items,a.id,kind);
  if(m.n)box.append(el('p',label+' · '+m.wins+' de '+m.n+' testes favoráveis à variação. '+m.tip));
 }
 const link=el('a','Abrir testes comerciais');link.href='#laboratorio';link.onclick=()=>{$('agent').value=a.id;tip()};box.append(link);
}
const agentSelect=document.getElementById('perf-agent');
agentSelect.addEventListener('change',agentReport);
new MutationObserver(agentReport).observe(document.getElementById('perf-info'),{childList:true});
function render(){
 agentReport();
 options('agent',data.agents.map(a=>[a.id,a.name]));options('kind',Object.entries(types));tip();choices();
 const root=$('list');root.replaceChildren();
 if(!data.tests.length)root.append(el('p','Nenhuma comparação registrada. Os resultados aparecem aqui quando você aprovar um teste.'));
 for(const t of data.tests){
 const box=el('article','','border rounded p-3 mb-3 text-break');
 const {stamp,result}=t.current,valid=['A','B'].includes(result);
 const status={running:'Em acompanhamento',stopped:'Interrompida',accepted:'Aceita',rejected:'Recusada'}[t.state];
 box.append(el('h3',types[t.kind]+' · '+data.agents.find(a=>a.id===t.agent)?.name+' · '+status),el('p',t.hypothesis));
 for(const side of ['a','b']){
 const c=data.campaigns.find(x=>x.id===t[side]);if(!c)continue;
 box.append(el('strong',side.toUpperCase()+' · '+c.name),el('p',c.views+' visitas · '+c.clicks+' cliques · '+c.receipts+' comissões recebidas · '+cash(c.received)+' recebidos · '+cash(c.paid)+' pagos · '+(c.views?cash((c.received-c.paid)/c.views):'—')+' por visita'));
 }
 if(t.state!=='stopped')box.append(el('p',valid?'Sinal favorável a '+result+'. Confira se houve distribuição comparável e conciliação completa.':result));
 if(t.state==='accepted'&&(!valid||stamp!==t.stamp))box.append(el('p','Dados alterados. Resultado excluído do aprendizado.'));
 if(t.state==='running'){
 const action=(label,action)=>{const b=el('button',label,'btn btn-outline-secondary me-2 mb-2');b.onclick=()=>{if(confirm(label+'? Esta decisão encerra a comparação e mantém as campanhas intactas.'))load({action,id:t.id,stamp})};box.append(b)};
 if(valid){action('Aceitar resultado','accepted');action('Recusar resultado','rejected')}
 action('Interromper comparação','stopped');
 }
 root.append(box);
 }
}
async function load(payload){
 if(busy)return;busy=true;$('form').inert=$('list').inert=true;
 $('msg').textContent='Consultando campanhas…';
 try{
 const r=await fetch('/admin/commercial-trials',payload?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)}:{cache:'no-store'});
 if(!r.ok)throw Error();
 data=await r.json();render();if(payload?.action==='create')$('text').value='';
 $('msg').textContent=payload?'Decisão registrada.':'Dados atualizados · '+data.tests.length+' comparações';
 }catch{$('msg').textContent='Não foi possível confirmar a operação. Atualize os resultados e confira as campanhas.'}
 finally{busy=false;$('form').inert=$('list').inert=false}
}
$('agent').onchange=$('kind').onchange=tip;
$('a').onchange=$('b').onchange=choices;
$('refresh').onclick=()=>load();
$('form').onsubmit=e=>{e.preventDefault();load({action:'create',agent:$('agent').value,kind:$('kind').value,a:$('a').value,b:$('b').value,hypothesis:$('text').value})};
load();