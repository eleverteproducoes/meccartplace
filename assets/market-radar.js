const $=id=>document.getElementById(id);
const root=$('market-results'),status=$('market-status'),summary=$('market-summary');
const item=(tag,text='',cls='')=>{const el=document.createElement(tag);el.textContent=text;if(cls)el.className=cls;return el;};
const link=(text,href)=>Object.assign(item('a',text),{href,target:'_blank',rel:'noopener noreferrer'});
const btn=(text,type='button')=>Object.assign(item('button',text,'btn btn-outline-primary'),{type});
const labels={pending:'Hipótese aberta',met:'Critério atingido',not_met:'Critério não atingido',inconclusive:'Dados insuficientes'};
const kind={fact:'Fato observado',signal:'Interpretação / sinal',against:'Evidência contrária'};
const labelsSource={ok:'Consulta concluída',empty:'Nenhuma matéria retornada',unavailable:'Fonte indisponível nesta consulta',checking:'Consulta em andamento'};
const week=7*86400000;
const day=v=>new Intl.DateTimeFormat('pt-BR',{timeZone:'UTC',dateStyle:'short'}).format(new Date(v));
const timestamp=v=>new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Sao_Paulo',dateStyle:'short',timeStyle:'short'}).format(new Date(v));
const field=(form,label,el)=>{const l=item('label',label);el.className=el.tagName==='SELECT'?'form-select':'form-control';l.append(el);form.append(l);};
const attrs=(tag,values)=>Object.assign(item(tag),values);
const create=$('market-create');
let busy=false,selected='',data;
async function act(body){
 if(busy)return;
 busy=true;
 for(const b of document.querySelectorAll('main button'))b.disabled=true;
 status.textContent=body?.action==='refresh'?'Consultando fontes públicas…':'Carregando Radar…';
 try{
  const r=await fetch('/admin/mercado-radar-data',body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{cache:'no-store'});
  const value=await r.json();
  if(!r.ok)throw Error(value.error||'Radar indisponível.');
  data=value;render();
  status.textContent=body?.action==='refresh'?'Situação das fontes atualizada. Confira o resultado na hipótese.':
   body?'Registro salvo. Nada foi enviado à publicação.':'Radar pronto para pesquisa.';
  if(body?.action==='create')create.reset();
 }catch(err){status.textContent=err.message||'Radar indisponível.';}
 finally{busy=false;for(const b of document.querySelectorAll('main button'))b.disabled=false;}
}
function detail(label,open=false){
 const el=item('details');el.open=open;el.append(item('summary',label));return el;
}
function rowsInto(parent,values){
 const list=item('ul','','market-notes');for(const value of values)list.append(item('li',value));parent.append(list);
}
function hypothesis(f){
 const section=item('section','','card panel market-panel');section.id=f.id;
 const header=item('h2',f.title),meta=item('div','','market-meta');
 const badge=item('span',labels[f.status]||'Acompanhar','market-badge');badge.dataset.state=f.status;
 meta.append(badge,item('span','Primeira semana: '+day(f.start),'market-badge'),item('span','Apuração a partir de '+day(f.due),'market-badge'));
 section.append(header,meta,item('p','Compare “'+f.term_a+'” com “'+f.term_b+'” na mesma consulta semanal do Brasil. A hipótese é sustentada se a razão entre os dois índices subir por duas transições semanais consecutivas nas quatro semanas.'));
 const grid=item('div','','market-grid'),signal=item('section','','market-section'),evidence=item('section','','market-section');
 signal.append(item('h3','Pesquisa pública'),item('p','Lívia · sinal de cobertura, não de vendas. Manchetes podem repetir a mesma história.','hint'),
  item('p',f.news?(labelsSource[f.news.status]||f.news.status)+(f.news.observed?' · último resultado em '+timestamp(f.news.observed):''):'Nenhuma consulta registrada.'));
 const run=btn('Consultar fontes públicas');run.onclick=()=>{selected=f.id;act({action:'refresh',id:f.id});};signal.append(run);
 if(f.news?.rows?.length){
  const list=item('ul','','market-notes');
  for(const r of f.news.rows){const li=item('li');li.append(link(r.title,r.url),' · '+r.domain+' · visto em '+r.observed);list.append(li);}
  signal.append(list);
 }
 evidence.append(item('h3','Evidências e contrapontos'),item('p','Lucas e equipe · guarde um link e classifique o que ele sustenta.','hint'));
 for(const type of Object.keys(kind)){
  const d=detail(kind[type],false),list=item('ul','','market-notes');
  for(const n of f.evidence.filter(row=>row.kind===type)){const li=item('li',n.note+' ');li.append(link(n.observed+' · abrir fonte',n.url));list.append(li);}
  d.append(list.children.length?list:item('p','Nenhuma evidência registrada nessa classe.','hint'));evidence.append(d);
 }
 const add=detail('Registrar evidência'),ef=item('form','','market-form'),select=attrs('select',{name:'kind'});
 for(const [val,title] of Object.entries(kind))select.add(new Option(title,val));
 field(ef,'Tipo de evidência',select);
 field(ef,'Data da observação',attrs('input',{name:'date',type:'date',required:true}));
 field(ef,'URL pública da fonte',attrs('input',{name:'url',type:'url',required:true,maxLength:650}));
 field(ef,'O que a fonte sustenta?',attrs('textarea',{name:'note',required:true,minLength:10,maxLength:480,rows:2}));
 ef.append(btn('Salvar evidência','submit'));
 ef.onsubmit=event=>{event.preventDefault();selected=f.id;act({action:'evidence',id:f.id,...Object.fromEntries(new FormData(ef))});};
 add.append(ef);evidence.append(add);grid.append(signal,evidence);section.append(grid);
 const check=detail('Apuração da hipótese',Boolean(f.series)||selected===f.id);
 check.append(item('p','Uma previsão fica em aberto até o prazo. Semana sem dados ou índice zero não é baixa confirmada; a hipótese fica inconclusiva.','hint'),
  link('Abrir Google Trends com os dois termos',f.trendUrl));
 const table=item('table','','market-table'),head=item('thead'),hr=item('tr');
 for(const value of ['Semana','Tema','Comparação','Razão'])hr.append(item('th',value));head.append(hr);table.append(head);
 const tbody=item('tbody');
 for(let i=0;i<4;i++){
  const r=f.series?.[i],tr=item('tr');for(const value of [day(f.start+i*week),r?.a??'—',r?.b??'—',r?.a&&r?.b?(r.a/r.b).toLocaleString('pt-BR',{maximumFractionDigits:2}):'—'])tr.append(item('td',value));tbody.append(tr);
 }
 table.append(tbody);check.append(table);
 if(f.status==='pending'||f.status==='inconclusive'){
  const upload=item('form'),file=attrs('input',{type:'file',accept:'.csv,text/csv',name:'csv',required:true});
  field(upload,'CSV de interesse ao longo do tempo: semanal, Brasil e os dois termos na mesma consulta',file);
  upload.append(btn('Adicionar série semanal','submit'));
  upload.onsubmit=async ev=>{
   ev.preventDefault();const current=file.files[0];if(!current||current.size>24000){status.textContent='Escolha um CSV do Google Trends de até 24 KB.';return;}
   selected=f.id;
   try{await act({action:'series',id:f.id,csv:await current.text()});}catch{status.textContent='Não foi possível ler o CSV.';}
  };check.append(upload);
 }
 section.append(check,item('p','Maya: um sinal sozinho pode orientar uma pauta para revisão. Nunca libera campanha, anúncio ou publicação.','hint'));
 return section;
}
function render(){
 const counts=item('div','','market-kpis');
 for(const [title,value,hint] of [
  ['Hipóteses abertas',data.forecasts.filter(f=>f.status==='pending').length,'Com prazo e critério definidos'],
  ['Apuradas com dados',data.forecasts.filter(f=>['met','not_met'].includes(f.status)).length,'Confirmadas ou refutadas pelo critério'],
  ['Dólar comercial · BCB',data.macro?.rows?.[0]?.value.toLocaleString('pt-BR',{style:'currency',currency:'BRL'})||'Sem leitura',
   (data.macro?.status?labelsSource[data.macro.status]+' · ':'')+(data.macro?.rows?.[0]?.date||'Contexto de custo, não uma previsão')],
 ]){
  const box=item('section');box.append(item('small',title),item('strong',String(value)),item('span',hint,'hint'));counts.append(box);
 }
 const discovery=item('section','','card panel market-panel');
 const ts=data.trending;
 discovery.append(item('h2','Descoberta fora do catálogo'),item('p','Google Trends · sinais de comércio e produtos em alta no Brasil. Não mede vendas.','hint'),
  item('p',ts?(labelsSource[ts.status]||ts.status)+(ts.observed?' · '+timestamp(ts.observed):''):'Aguardando a primeira coleta.'));
 if(ts?.rows?.length){
  const list=item('ul','','market-notes');
  for(const signal of ts.rows){
   const li=item('li',signal.title+' '),use=btn('Investigar');
   use.onclick=()=>{create.elements.a.value=signal.title;create.elements.title.value='O interesse por '+signal.title+' vai crescer?';create.elements.b.focus();};
   li.append(use);list.append(li);
  }discovery.append(list);
 }else if(ts?.status==='empty')discovery.append(item('p','Nenhum termo de comércio identificado nesse recorte. Você ainda pode pesquisar qualquer tema.','hint'));
 summary.replaceChildren(counts,discovery);root.replaceChildren(...data.forecasts.map(hypothesis));
 const list=item('ul','','market-notes');
 for(const r of data.sources){const li=item('li');li.append(link(r.title,r.url),' · '+r.role);list.append(li);}
 $('market-sources').replaceChildren(list);
}
create.onsubmit=event=>{event.preventDefault();act({action:'create',...Object.fromEntries(new FormData(create))});};
act();
