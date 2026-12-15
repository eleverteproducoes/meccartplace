const $=id=>document.getElementById(id);
const nav=$('kb-roles'),root=$('kb-content'),status=$('kb-message');
const labels={waiting:'Aguardando primeira leitura',checking:'Consultando',ok:'Dados disponíveis',empty:'Fonte lida, sem registros',stale:'Última leitura vencida',unavailable:'Fonte indisponível',pending:'Em revisão',approved:'Aprovada',expired:'Validade vencida',suspended:'Suspensa',superseded:'Substituída'};
const types={reference:'Referência',lesson:'Lição revisada',hypothesis:'Hipótese (não é fato)'};
const now=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
const when=stamp=>new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Sao_Paulo',dateStyle:'short',timeStyle:'short'}).format(stamp);
const e=(tag,text='',c='')=>{const n=document.createElement(tag);n.textContent=text;if(c)n.className=c;return n;};
const make=(tag,attrs)=>Object.assign(e(tag),attrs);
const btn=(text,type='button',primary=false)=>Object.assign(e('button',text,'btn '+(primary?'btn-primary':'btn-outline-primary')),{type});
const link=(text,href)=>Object.assign(e('a',text),{href,target:href.startsWith('/')?'_self':'_blank',rel:'noopener noreferrer'});
const collapsible=(label,open=false)=>{const node=e('details','','kb-details');node.open=open;node.append(e('summary',label));return node;};
const badge=state=>{const n=e('span',labels[state]||state,'kb-state');n.dataset.state=state;return n;};
const select=(name,values)=>{const n=make('select',{name});for(const [k,v] of values)n.add(new Option(v,k));return n;};
function field(form,label,control,wide=false){
 const l=e('label',label,wide?'market-span':'');control.className=control.tagName==='SELECT'?'form-select':'form-control';
 l.append(control);form.append(l);return control;
}
const params=new URLSearchParams(location.search);
let id=params.get('agente')||'researcher',query=params.get('q')||'',page=0,busy=false,data;
function urlFor(agent,q=''){
 const url=new URL(location.href);url.searchParams.set('agente',agent);
 if(q)url.searchParams.set('q',q);else url.searchParams.delete('q');
 return url.pathname+url.search;
}
async function load(p){
 if(busy)return;
 busy=true;status.textContent=p?.action==='refresh'?'Conferindo fontes…':p?'Salvando…':'Carregando a base…';
 for(const x of root.querySelectorAll('button'))x.disabled=true;
 try{
  const url='/admin/bases-agentes-data?'+new URLSearchParams({agente:id,q:query,pagina:String(page)});
  const res=await fetch(url,p?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...p,agent:id,query,page})}:{cache:'no-store'});
  const value=await res.json();if(!res.ok)throw Error(value.error||'Base indisponível.');
  data=value;render();
  status.textContent=p?.action==='refresh'?'Situação das fontes atualizada. Fonte indisponível não vira dado novo.':
   p?'Registro salvo. Nada foi publicado.':'Base pronta para consulta.';
 }catch(err){status.textContent=err.message||'Base indisponível.';
  if(!data){const reset=btn('Abrir base da Lívia');reset.onclick=()=>switchTo('researcher');root.replaceChildren(reset);}
 }finally{busy=false;for(const x of root.querySelectorAll('button'))x.disabled=false;}
}
function switchTo(agent){if(busy)return;id=agent;query='';page=0;history.replaceState(null,'',urlFor(agent));load();}
function format(value,unit){
 if(typeof value==='number'){
  if(unit==='centavos de BRL')return (value/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
  return value.toLocaleString('pt-BR')+(unit?' '+unit:'');
 }
 return value+(unit?' '+unit:'');
}
function formNote(previous=null){
 const form=e('form','','market-form');
 const choice=field(form,'Tipo',select('kind',Object.entries(types)));
 const title=field(form,'Título',make('input',{name:'title',required:true,minLength:6,maxLength:120,value:previous?.title||''}));
 field(form,'Data observada',make('input',{name:'date',type:'date',required:true,max:now(),value:now()}));
 field(form,'URL da fonte ou caminho de um módulo',make('input',{name:'url',required:true,maxLength:650,value:previous?.source_url||''}),true);
 field(form,'O que a fonte sustenta?',make('textarea',{name:'body',required:true,minLength:16,maxLength:520,rows:3,value:previous?.body||''}),true);
 field(form,'Validade a partir da data observada',select('days',[['7','7 dias'],['30','30 dias'],['90','90 dias'],['180','180 dias']])).value='30';
 form.append(e('p','Não inclua credenciais nem dados pessoais. Hipóteses ficam para pesquisa; não entram como fatos no contexto do agente.','market-span hint'));
 const actions=e('div','','market-span actions');actions.append(btn('Salvar para revisão','submit',true));form.append(actions);
 if(previous){choice.value=previous.kind;choice.disabled=true;}
 form.onsubmit=ev=>{ev.preventDefault();const p=Object.fromEntries(new FormData(form));load({action:'record',...p,days:Number(p.days),kind:previous?.kind||p.kind,previous:previous?.id});};
 return form;
}
function record(n){
 const article=e('article','','kb-record');article.append(e('h4',n.title),badge(n.displayState),e('p',types[n.kind]+' · observada em '+n.observed_on+' · validade até '+when(n.expires_at),'hint'),
  e('p',n.body),link('Abrir fonte',n.source_url));
 const choices=e('div','','actions');
 if(n.displayState==='pending'&&n.kind!=='hypothesis'){
  const review=collapsible('Revisar para uso pelo agente');
  const form=e('form'),tick=make('input',{type:'checkbox',required:true}),label=e('label',' Conferi a fonte e permito que o agente use este texto como referência.');
  label.prepend(tick);form.append(label,btn('Aprovar para contexto','submit',true));
  form.onsubmit=ev=>{ev.preventDefault();load({action:'review',decision:'approve',id:n.id,confirmed:tick.checked});};review.append(form);article.append(review);
 }
 if(n.state==='pending'||n.state==='approved'){
  const suspend=btn('Suspender uso');suspend.onclick=()=>load({action:'review',decision:'suspend',id:n.id,confirmed:true});choices.append(suspend);
 }
 if(['approved','expired'].includes(n.displayState)){
  const rev=collapsible('Propor nova versão');rev.append(formNote(n));article.append(rev);
 }
 if(choices.children.length)article.append(choices);
 return article;
}
function source(s){
 const article=e('article','','market-section kb-source');article.append(e('h3',s.label),badge(s.state),e('p',s.limit,'hint'));
 if(s.checkedAt)article.append(e('p','Última tentativa: '+when(s.checkedAt),'hint'));
 if(s.goodAt)article.append(e('p','Leitura armazenada: '+when(s.goodAt)+' · versão '+s.version,'hint'));
 if(s.state!=='ok'&&s.facts.length)article.append(e('p','Histórico preservado. Fora do contexto do agente até revalidar.','hint'));
 const rows=e('ul','','market-notes');for(const x of s.facts){
  const li=e('li');li.append(e('strong',x.label+': '),format(x.value,x.unit));
  if(x.checkedOn)li.append(' · fonte conferida em '+x.checkedOn);
  if(x.citation)li.append(' ',link('Fonte da afirmação',x.citation));rows.append(li);
 }
 if(rows.children.length)article.append(rows);
 article.append(link('Abrir origem no painel',s.url));return article;
}
function render(){
 const {agent,roles,summary,protocols,sources,notes,versions,log}=data;
 nav.replaceChildren(...roles.map(a=>{
  const item=link('',urlFor(a.id));if(a.id===id)item.setAttribute('aria-current','page');
  item.append(e('strong',a.label),e('span',a.role));item.onclick=ev=>{if(ev.ctrlKey||ev.metaKey||ev.shiftKey||ev.altKey)return;ev.preventDefault();switchTo(a.id);};return item;
 }));
 const main=e('section','','card panel market-panel'),header=e('div','','role-header'),intro=e('div');
 intro.append(e('small',agent.role,'hint'),e('h2','Base de '+agent.label),e('p',summary));header.append(intro);
 const actions=e('div','','actions'),refresh=btn('Atualizar fontes');
 refresh.onclick=()=>load({action:'refresh'});actions.append(refresh,link('Abrir radar da função','/admin/radares-agentes?agente='+encodeURIComponent(agent.id)));
 header.append(actions);main.append(header);
 const grid=e('div','','market-grid');for(const s of sources)grid.append(source(s));main.append(grid);
 const rules=collapsible('Referências e regras da função');for(const p of protocols){
  const row=e('p');row.append(link(p.label,p.url),' · '+p.rule);rules.append(row);
 }main.append(rules);
 const memory=e('section','','card panel market-panel');
 memory.append(e('h3','Memória revisada'),e('p','Itens aprovados e ainda válidos podem embasar o agente. Hipóteses ficam à parte.','hint'));
 const add=collapsible('Adicionar ao acervo');add.append(formNote());memory.append(add);
 const search=e('form','','market-form'),searchText=field(search,'Pesquisar na memória',make('input',{type:'search',maxLength:80,value:query}));
 search.append(btn('Pesquisar','submit'));search.onsubmit=ev=>{ev.preventDefault();query=searchText.value.trim();page=0;history.replaceState(null,'',urlFor(id,query));load();};
 memory.append(search);
 if(!notes.length)memory.append(e('p','Nenhum registro nesta consulta. As fontes automáticas ficam acima.','hint'));
 for(const n of notes)memory.append(record(n));
 if(page>0){const prev=btn('Anterior');prev.onclick=()=>{page--;load();};memory.append(prev);}
 if(data.more){const next=btn('Próxima');next.onclick=()=>{page++;load();};memory.append(next);}
 const journal=e('section','','card panel market-panel'),audit=collapsible('Trilha de versões e revisões');
 if(!versions.length&&!log.length)audit.append(e('p','Aguardando o primeiro registro.','hint'));
 for(const row of versions)audit.append(e('p',when(row.captured_at)+' · '+(sources.find(x=>x.id===row.source_id)?.label||row.source_id)+' · '+row.version));
 for(const row of log)audit.append(e('p',when(row.recorded_at)+' · '+(labels[row.state]||row.state)+' · '+(notes.find(n=>n.id===row.note_id)?.title||'Item do acervo')));
 journal.append(audit);root.replaceChildren(main,memory,journal);
}
load();
