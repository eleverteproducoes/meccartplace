const $=k=>document.getElementById('audit-'+k);
const node=(tag,txt,cls='')=>{const n=document.createElement(tag);n.textContent=txt;n.className=cls;return n};
const fmt=ms=>new Date(ms).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo'});
let data,busy=false;
function renderCleanResults(results){
 const holding=$('results');
 const pending=results.filter(r=>r.count!==0).sort((a,b)=>(b.count??0)-(a.count??0));
 const cleared=results.filter(r=>r.count===0);
 const linkFor=r=>{
  const link=node('a','','btn btn-sm btn-outline-secondary');link.href=r.href;link.textContent='Conferir';
  link.setAttribute('aria-label','Conferir: '+r.title);return link;
 };
 holding.replaceChildren();
 for(const r of pending){
  const card=node('article','','clean-card'),top=node('div','','clean-card-top');
  const badge=node('span',r.count===null?'Indisponível':'Atenção','clean-badge');
  badge.dataset.cleanTone=r.count===null?'blocked':'pending';
  top.append(node('h3',r.title),badge);card.append(top);
  card.append(node('p',r.count===null?'Sem confirmação':String(r.count),'clean-card-value'));
  const actions=node('div','','clean-card-actions');actions.append(linkFor(r));
  if(r.tip){
   const details=node('details','','clean-card-details');
   details.append(node('summary','Como funciona'),node('p',r.tip,'hint'));actions.append(details);
  }
  card.append(actions);holding.append(card);
 }
 if(cleared.length){
  const box=node('details','','audit-resolved clean-card-details');
  const title=node('summary',pending.length?'Conferências sem alerta · '+cleared.length:'✓ Sem pendências · '+cleared.length,'clean-status-line');
  title.dataset.cleanTone='ready';
  const list=node('ul','');
  for(const r of cleared){
   const li=node('li',''),a=node('a',r.title);a.href=r.href;li.append(a);list.append(li);
  }
  box.append(title,list);holding.append(box);
 }
 if(!pending.length&&!cleared.length){
  const empty=node('p','Nenhuma verificação retornada.','clean-status-line');empty.dataset.cleanTone='waiting';holding.append(empty);
 }
}
function render(d){
 const c=d.config,blocked=c.emergency_stop!==0;
 const issues=d.results.filter(r=>r.count>0).length,unknown=d.results.filter(r=>r.count===null).length;
 $('summary').textContent='Auditoria · '+issues+' com alerta · '+unknown+' indisponíveis';
 $('status').textContent=fmt(d.now)+' · São Paulo · '+d.results.length+' verificações';
 if(document.querySelector('.dashboard-clean'))renderCleanResults(d.results);
 else $('results').replaceChildren(...d.results.sort((a,b)=>(b.count??0)-(a.count??0)).map(r=>{
 const link=node('a','');link.href=r.href;
 const state=r.count===null?'Indisponível':r.count?'Revisar · '+r.count:'OK';
 link.append(node('strong',r.title),node('small',state,r.count?'text-warning':r.count===0?'text-success':'')); 
 if(r.count||r.count===null)link.append(node('small',r.tip));
 return link;
 }));
 $('state').textContent=(blocked?'Reparos bloqueados':c.enabled?'Automática · a cada sinal do agendador':'Automática desativada')+(c.last_check?' · Última verificação automática em '+fmt(c.last_check):'');
 $('toggle').textContent=c.enabled?'Desativar recuperação automática':'Ativar recuperação automática';
 $('toggle').disabled=blocked&&!c.enabled;
 const n=d.results.find(r=>r.key==='missing').count;
 $('repair').disabled=blocked||!n;
 const labels={auto:'Recuperação automática',manual:'Recuperação manual',enable:'Recuperação ativada',disable:'Recuperação desativada'};
 $('history').replaceChildren(...d.events.map(e=>node('p',fmt(e.at)+' · '+labels[e.action]+(e.total?' · '+e.total+' registros':''),'hint')));
 if(!d.events.length)$('history').append(node('p','Sem ações registradas.','hint'));
}
async function load(action){
 if(busy)return;
 busy=true;$('status').textContent='Verificando…';
 $('refresh').disabled=$('toggle').disabled=$('repair').disabled=true;
 try{
 const r=await fetch('/admin/operation-audit',action?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,version:data.config.version})}:{cache:'no-store'});
 if(!r.ok)throw Error();
 data=await r.json();render(data);
 }catch{
 $('status').textContent='Não foi possível confirmar o estado. Verifique novamente antes de agir.';
 $('summary').textContent='Auditoria · Atualização indisponível';
 $('state').textContent='Estado não confirmado';$('results').replaceChildren();
 }finally{busy=false;$('refresh').disabled=false}
}
$('refresh').onclick=()=>load();
$('toggle').onclick=()=>load(data.config.enabled?'disable':'enable');
$('repair').onclick=()=>load('repair');
window.addEventListener('hashchange',()=>{if(location.hash==='#auditoria')load()});
load();