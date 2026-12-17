const root=document.getElementById('editorial-cycle');
const url='/admin/editorial-cycle';
function add(parent,tag,text){
 const el=document.createElement(tag);el.textContent=text;parent.append(el);return el;
}
const time=t=>t?new Date(t).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo'}):'sem registro';
const list=rows=>rows?rows.map(x=>x.status+' '+x.n).join(', ')||'nenhum registro':'indisponível';
async function refresh(){
 root.replaceChildren();
 const line=t=>add(root,'p',t);
 add(root,'h3','Ciclo editorial independente');
 try{
  const r=await fetch(url,{cache:'no-store'});
  if(!r.ok)throw Error();
  const {clock,drafts,agents,runs,queue,proposals}=await r.json();
  const states={complete:'piloto concluído · revise os temas antes de ampliar',paused:'pausado',pending:'aguardando revisão',done:'roteiro do dia salvo',error:'falha no ciclo'};
  line(clock?time(clock.seen)+' · '+states[clock.state]+(Date.now()-clock.seen>900000?' · Sem sinal há mais de 15 minutos':''):'Sem confirmação do Worker');
  line('Últimas 24 h · '+(runs?runs.n+' rodadas agendadas, '+(runs.errors||0)+' com erro. Última em '+time(runs.last):'rodadas indisponíveis'));
  line('Propostas em 24 h · '+list(proposals)+' | Fila de publicação atual · '+list(queue));
  const details=add(root,'details','');
  add(details,'summary','Atividade dos agentes em 24 h');
  for(const a of agents||[]){
   const state=!a.enabled?'desativado':a.event?'por evento':Date.now()-a.last_run>(a.interval_minutes+10)*60000?'verificar atraso':'por intervalo';
   add(details,'p',a.name+' · '+state+' · '+a.n+' registros agendados, '+a.errors+' erros · Última execução geral '+time(a.last_run));
  }
  if(!agents?.length)add(details,'p','Sem dados dos agentes');
  line('Piloto de 7 temas · Escolher uma abertura registra preferência. Nenhuma escolha publica conteúdo.');
  if(!drafts)line('Fila editorial indisponível');
  for(const item of drafts||[]){
   const d=JSON.parse(item.body),box=add(root,'details','');
   box.open=item.decision==='pending';
   add(box,'summary',d.topic+' · '+time(item.created)+' · '+({pending:'revisar',question:'pergunta escolhida',action:'ação escolhida',skip:'descartado'})[item.decision]);
   const lead=item.decision==='pending'?d.lead:item.decision;
   for(const key of lead==='action'?['action','question']:['question','action'])add(box,'p',(key==='question'?'Pergunta · ':'Ação · ')+d[key]);
   add(box,'p','Demonstração · '+d.example);
   if(item.decision!=='pending')continue;
   for(const [decision,label] of [['question','Abrir com pergunta'],['action','Abrir com ação'],['skip','Descartar']]){
    const b=add(box,'button',label);b.type='button';b.className='btn btn-outline-secondary m-1';
    b.onclick=async()=>{
     const buttons=box.querySelectorAll('button');buttons.forEach(x=>x.disabled=true);
     try{
      const res=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({slot:item.slot,decision})});
      if(!res.ok&&res.status!==409)throw Error();
      await refresh();
     }catch{buttons.forEach(x=>x.disabled=false);add(box,'p','Decisão sem confirmação. Atualize antes de repetir.');}
    };
   }
  }
 }catch{line('Não foi possível consultar o ciclo.');}
 const reload=add(root,'button','Atualizar ciclo');reload.type='button';reload.className='btn btn-outline-secondary';reload.onclick=refresh;
}
if(root)refresh();
