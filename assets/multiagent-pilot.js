import {PILOT_ORIGIN,ROLES,publicBrief,newRun,makePrompt,startTask,recordResult,summarizePilot,reviewPilot,restoreRun} from './multiagent-pilot-model.js';
import {PILOT_RULES,RULESET} from './multiagent-pilot-rules.js';
const panel=document.getElementById('multiagent-pilot');
if(panel&&location.origin===PILOT_ORIGIN){
 const $=s=>panel.querySelector(s), output=$('[data-pilot-result]'), prompt=$('[data-pilot-prompt]'), brief=$('[data-pilot-brief]'), rating=$('[data-pilot-rating]'), msg=$('[data-pilot-status]'), cards=$('[data-pilot-cards]');
 let run=newRun(), current='';
 const note=(s,error=false)=>{msg.textContent=s;msg.classList.toggle('text-danger',error);};
 const action=fn=>{try{fn();render();}catch(e){note(e.message,true);}};
 const element=(tag,text,cls)=>{const n=document.createElement(tag);n.textContent=text;if(cls)n.className=cls;return n;};
 function render(){
  const summary=summarizePilot(run);cards.replaceChildren();
  const alerts=$('[data-pilot-alerts]');alerts.replaceChildren();
  if(!summary.alerts.length)alerts.append(element('p','Nenhum padrão conhecido sinalizado. Isso não comprova veracidade; revise as fontes e a entrega.', 'hint'));
  for(const a of summary.alerts){const provider=ROLES.find(r=>r.id===a.provider)?.label??a.provider;alerts.append(element('p',provider+' · '+(a.level==='block'?'Corrigir':'Atenção')+' — '+a.why,a.level==='block'?'text-danger':'hint'));}
  $('[data-pilot-progress]').textContent=summary.received+' de '+summary.total+' entregas · '+(run.review?(summary.blocked?'Revisão histórica/com ressalvas':'Revisão registrada'):summary.readyForHuman?(summary.blocked?'Requer correção':'Pronto para sua revisão'):'Em preparação');
  for(const row of summary.rows){
   const card=element('article','','multiagent-card');card.dataset.state=row.status;
   card.append(element('strong',row.label+' · '+row.role),element('span',row.status,'multiagent-badge'));
   if(row.alerts.length)card.append(element('small',row.alerts.length+' alerta(s) · '+(row.alerts.some(a=>a.level==='block')?'Corrigir':'Revisar'),'multiagent-alert'));
   if(row.elapsedSeconds!==null)card.append(element('small','Tempo de ida e volta: '+row.elapsedSeconds+'s · '+(row.rating??'—')+'/5 · '+(row.source==='arquivo-local'?'arquivo local declarado':'declarado manualmente')));
   const btn=element('button',row.status==='recebido'?'Ver entrega':'Abrir tarefa','btn btn-outline-primary btn-sm');btn.type='button';btn.disabled=row.status==='aguardando';btn.addEventListener('click',()=>action(()=>{
     current=row.id;if(row.status!=='recebido')run=startTask(run,current);prompt.value=makePrompt(run,current);output.value=run.tasks[current]?.result??'';rating.value=run.tasks[current]?.rating??'';note(row.status==='recebido'?'Entrega recebida; não é uma execução autenticada pelo provedor.':'Copie a tarefa para a IA correspondente e traga o resultado.');
   }));card.append(btn);cards.append(card);
  }
  const record=current&&run.tasks[current];
  $('[data-pilot-active]').textContent=current?ROLES.find(r=>r.id===current).label:'Escolha um modelo';
  $('[data-pilot-copy]').disabled=!current;output.disabled=!current||Boolean(record?.result);rating.disabled=output.disabled;$('[data-pilot-save]').disabled=output.disabled;
  $('[data-pilot-useful]').disabled=!summary.readyForHuman||Boolean(run.review)||summary.blocked;
  $('[data-pilot-redo]').disabled=!summary.readyForHuman||Boolean(run.review);
 }
 brief.value=publicBrief;
 $('[data-pilot-rule-version]').textContent=RULESET;
 const ruleList=$('[data-pilot-rules]');for(const rule of PILOT_RULES)ruleList.append(element('li',rule.label+': '+rule.rule));
 $('[data-pilot-start]').addEventListener('click',()=>action(()=>{if(Object.keys(run.tasks).length&&!confirm('Começar outra rodada? Exporte esta antes se quiser preservá-la.'))return;run=newRun(brief.value);current='';prompt.value=output.value='';rating.value='';note('Nova rodada. GPT, Muse e Qwen podem ser iniciados em paralelo.');}));
 $('[data-pilot-copy]').addEventListener('click',async()=>{try{await navigator.clipboard.writeText(prompt.value);note('Tarefa copiada.');}catch{prompt.select();note('Selecione e copie o texto manualmente.');}});
 $('[data-pilot-save]').addEventListener('click',()=>action(()=>{run=recordResult(run,current,{result:output.value,rating:rating.value?Number(rating.value):null});note('Entrega registrada. Confira os alertas de qualidade e, se necessário, refaça a rodada. Nenhuma aprovação operacional.');}));
 $('[data-pilot-useful]').addEventListener('click',()=>action(()=>{run=reviewPilot(run,'util');note('Revisão do piloto registrada. Nenhuma publicação.');}));
 $('[data-pilot-redo]').addEventListener('click',()=>action(()=>{run=reviewPilot(run,'refazer');note('Revisão do piloto registrada: refazer.');}));
 $('[data-pilot-export]').addEventListener('click',()=>{const blob=new Blob([JSON.stringify(run,null,2)],{type:'application/json'});const a=document.createElement('a');const url=URL.createObjectURL(blob);a.href=url;a.download='meccartplace-piloto-'+run.runId+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);});
 $('[data-pilot-import]').addEventListener('change',async e=>{try{const file=e.target.files[0];if(!file)return;if(file.size>45000)throw Error('Arquivo grande demais.');const next=restoreRun(await file.text());if(Object.keys(run.tasks).length&&!confirm('Substituir a rodada aberta pelo arquivo?'))return;run=next;brief.value=run.brief;current='';prompt.value=output.value='';rating.value='';note('Arquivo importado; declarações não autenticadas.');render();}catch(err){note(err.message,true);}finally{e.target.value='';}});
 render();
}
