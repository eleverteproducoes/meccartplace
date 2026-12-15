const $=id=>document.getElementById(id);
const root=$('role-radar'),nav=$('role-menu'),status=$('role-message');
const states={pending:'Em aberto',met:'Atingiu o critério',not_met:'Não atingiu o critério',inconclusive:'Dados insuficientes'};
const categories={fact:'Fato observado',signal:'Interpretação / sinal',against:'Contraponto'};
const direction={gte:'pelo menos',lte:'no máximo'};
const e=(tag,text='',cls='')=>{const n=document.createElement(tag);n.textContent=text;if(cls)n.className=cls;return n;};
const make=(tag,a)=>Object.assign(e(tag),a);
const btn=(text,type='button',primary=false)=>Object.assign(e('button',text,'btn '+(primary?'btn-primary':'btn-outline-primary')),{type});
const link=(title,url)=>Object.assign(e('a',title),{href:url,target:url.startsWith('/admin/')?'_self':'_blank',rel:'noopener noreferrer'});
const raw=new URLSearchParams(location.search);
let selected=raw.get('agente')||'researcher',data,busy=false;
const when=n=>new Intl.DateTimeFormat('pt-BR',{dateStyle:'short',timeStyle:'short',timeZone:'America/Sao_Paulo'}).format(n);
const value=(n,m)=>n==null?'Sem medição':m.unit==='R$'?n.toLocaleString('pt-BR',{style:'currency',currency:'BRL'})
 :n.toLocaleString('pt-BR')+(m.unit==='%'?'%':'');
const details=(label,open=false)=>{const n=e('details');n.open=open;n.append(e('summary',label));return n;};
function field(form,label,control,wide=false){
 const l=e('label',label,wide?'market-span':'');control.className=control.tagName==='SELECT'?'form-select':'form-control';
 l.append(control);form.append(l);return control;
}
const select=(name,values)=>{const s=make('select',{name});for(const [v,label] of values)s.add(new Option(label,v));return s;};
async function request(payload){
 if(busy)return;
 busy=true;status.textContent=payload?'Salvando no radar…':'Lendo radar do agente…';
 const endpoint='/admin/radares-agentes-data?agente='+encodeURIComponent(selected);
 try{
  const response=await fetch(endpoint,payload?{method:'POST',headers:{'Content-Type':'application/json'},
   body:JSON.stringify({...payload,agent:selected})}:{cache:'no-store'});
  const result=await response.json();
  if(!response.ok)throw Error(result.error||'Radar indisponível.');
  data=result;render();
  status.textContent=payload?'Registro salvo. Nenhuma ação de negócio foi executada.':'Radar atualizado.';
 }catch(err){
  status.textContent=err.message||'Radar indisponível.';
  if(!data){const retry=btn('Abrir radar da Lívia');retry.onclick=()=>switchTo('researcher');root.replaceChildren(retry);}
 }finally{busy=false;}
}
function switchTo(id){
 if(busy)return;
 selected=id;const url=new URL(location.href);url.searchParams.set('agente',id);history.replaceState(null,'',url);
 request();
}
function render(){
 const role=data.role;
 nav.replaceChildren(...data.roles.map(r=>{
  const a=e('a','','');const url=new URL(location.href);url.searchParams.set('agente',r.id);a.href=url.pathname+url.search;
  if(r.id===role.id)a.setAttribute('aria-current','page');
  a.append(e('strong',r.label),e('span',r.role),e('small',(data.totals.find(t=>t.agent_id===r.id)?.opened||0)+' em aberto'));
  a.onclick=ev=>{if(ev.ctrlKey||ev.metaKey||ev.shiftKey||ev.altKey)return;ev.preventDefault();switchTo(r.id);};return a;
 }));
 const header=e('section','','card panel market-panel'),title=e('div','','role-header');
 const label=e('div');label.append(e('small',role.role,'hint'),e('h2',role.label),e('p',role.focus));
 const reload=btn('Atualizar sinais');reload.onclick=()=>request();title.append(label,reload,link('Abrir base do agente','/admin/bases-agentes?agente='+encodeURIComponent(role.id)));
 const signals=e('div','','market-kpis');
 for(const sig of data.signals){
  const m=role.metrics.find(x=>x.key===sig.metric),box=e('section');
  box.append(e('small',m.label),e('strong',value(sig.value,m)),link(m.source,m.area),e('p','Últimos 7 dias','hint'));signals.append(box);
 }
 header.append(title,signals,e('p',role.limit,'hint'));
 const create=e('section','','card panel market-panel'),form=e('form','','market-form');
 create.append(e('h3','Nova hipótese da função'),e('p','Registre o alvo agora. O resultado só é apurado depois do prazo.','hint'));
 const titleInput=field(form,'Hipótese',make('input',{name:'title',required:true,minLength:12,maxLength:220,placeholder:role.example}),true);
 const options=field(form,'O que vamos medir?',select('metric',role.metrics.map(m=>[m.key,m.label+' ('+(m.method==='auto'?'automático':'manual')+')'])));
 const info=e('p','','market-span hint');form.append(info);
 field(form,'Critério',select('direction',[['gte','Pelo menos'],['lte','No máximo']]));
 const target=field(form,'Valor-alvo',make('input',{name:'target',type:'number',min:'0',required:true}));
 field(form,'Janela',select('days',[['7','7 dias'],['14','14 dias'],['28','28 dias']]));
 const sync=()=>{const m=role.metrics.find(x=>x.key===options.value);target.step=m.unit==='registros'?'1':'0.01';target.max=String(m.max);info.textContent='Unidade: '+m.unit+' · Fonte: '+m.source+(m.method==='manual'?' Ao final, registre o resultado com a fonte.':'');};
 options.onchange=sync;sync();
 const actions=e('div','','market-span actions'),suggest=btn('Usar exemplo da função');
 suggest.onclick=()=>{const s=role.suggestion;titleInput.value=role.example;options.value=s.metric;sync();
  target.value=String(s.target);form.elements.direction.value=s.direction;form.elements.days.value=String(s.days);titleInput.focus();};
 actions.append(btn('Registrar hipótese','submit',true),suggest);form.append(actions);
 form.onsubmit=ev=>{ev.preventDefault();const b=Object.fromEntries(new FormData(form));request({action:'create',...b,target:Number(b.target),days:Number(b.days)});};
 create.append(form);
 root.replaceChildren(header,create);
 if(!data.predictions.length)root.append(e('p','Nenhuma hipótese registrada para este agente ainda.','hint'));
 for(const f of data.predictions){
  const m=role.metrics.find(x=>x.key===f.metric);
  if(!m)continue;
  const h=e('section','','card panel market-panel role-forecast'),b=e('span',states[f.status],'market-badge');b.dataset.state=f.status;
  h.append(e('h3',f.title),b,e('p',m.label+': '+direction[f.direction]+' '+value(f.target,m)+' · prazo: '+when(f.due_at)));
  if(f.baseline!=null)h.append(e('p','Janela anterior à hipótese: '+value(f.baseline,m)+'.','hint'));
  if(f.observed!=null){
   const p=e('p','Apurado: '+value(f.observed,m)+' · ');if(f.measured_url)p.append(link('Ver fonte',f.measured_url));h.append(p);
   if(f.measured_note)h.append(e('p',f.measured_note));
  }
  for(const [key,name] of Object.entries(categories)){
   const view=details(name),records=f.notes.filter(n=>n.kind===key);
   if(!records.length)view.append(e('p','Nenhum registro.','hint'));
   else{const list=e('ul','','market-notes');for(const n of records){const li=e('li',n.note+' ');li.append(link('Ver fonte',n.url));list.append(li);}view.append(list);}
   h.append(view);
  }
  const add=details('Adicionar evidência'),note=e('form','','market-form');
  field(note,'Tipo',select('kind',Object.entries(categories)));
  field(note,'URL ou caminho do painel',make('input',{name:'url',required:true,maxLength:650,placeholder:'https://… ou /admin/ofertas'}));
  field(note,'O que a fonte sustenta?',make('textarea',{name:'note',required:true,minLength:10,maxLength:430,rows:2}),true);
  note.append(btn('Salvar evidência','submit'));add.append(note);h.append(add);
  note.onsubmit=ev=>{ev.preventDefault();request({action:'evidence',id:f.id,...Object.fromEntries(new FormData(note))});};
  if(m.method==='manual'&&['pending','inconclusive'].includes(f.status)&&Date.now()>=f.due_at){
   const check=details('Registrar apuração'),measure=e('form','','market-form');
   field(measure,'Valor observado ('+m.unit+')',make('input',{name:'value',type:'number',min:'0',max:String(m.max),step:m.unit==='registros'?'1':'0.01',required:true}));
   field(measure,'Fonte da medição',make('input',{name:'url',required:true,maxLength:650}));
   field(measure,'Janela, amostra e como mediu',make('textarea',{name:'note',rows:2,required:true,minLength:20,maxLength:430}),true);
   const att=make('input',{type:'checkbox',required:true}),confirm=e('label',' Conferi a fonte e a janela completa.','market-span');confirm.prepend(att);
   measure.append(confirm,btn('Salvar resultado','submit'));check.append(measure);h.append(check);
   measure.onsubmit=ev=>{ev.preventDefault();const b=Object.fromEntries(new FormData(measure));request({action:'measure',id:f.id,...b,value:Number(b.value),attested:att.checked});};
  }
  root.append(h);
 }
}
request();
