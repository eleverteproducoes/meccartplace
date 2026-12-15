const $=k=>document.getElementById('audit-'+k);
const node=(tag,txt,cls='')=>{const n=document.createElement(tag);n.textContent=txt;n.className=cls;return n};
const fmt=ms=>new Date(ms).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo'});
let data,busy=false;
function render(d){
 const c=d.config,blocked=c.emergency_stop!==0;
 const issues=d.results.filter(r=>r.count>0).length,unknown=d.results.filter(r=>r.count===null).length;
 $('summary').textContent='Auditoria · '+issues+' com alerta · '+unknown+' indisponíveis';
 $('status').textContent=fmt(d.now)+' · São Paulo · '+d.results.length+' verificações';
 $('results').replaceChildren(...d.results.sort((a,b)=>(b.count??0)-(a.count??0)).map(r=>{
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