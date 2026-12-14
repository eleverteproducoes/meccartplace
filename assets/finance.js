import { choices,outcomes,subject,advice } from './strategy.js';
import { decisions } from './ceo-decisions.js';
import { commercialReport } from './commercial-model.js';
import { categories,statuses,transitions,cents,today,validDate,csvCell } from './finance-model.js';
(() => {
 const $=id=>document.getElementById(id),n=(tag,cls,txt)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(txt!==undefined)e.textContent=txt;return e};
 const labels={estimated:'Estimada',approved:'Aprovada',received:'Recebida',pending:'A pagar',paid:'Paga',cancelled:'Cancelada'};
 const currency=new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'});
 const money=v=>currency.format(v/100),date=v=>v?v.split('-').reverse().join('/'):'—';
 const fmt=v=>new Date(v).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo'});
 const button=(label,fn)=>{const b=n('button','btn btn-outline-secondary',label);b.type='button';b.onclick=fn;return b};
 let data=null,busy=false,page=0,submitAction=null,formId=null;
 const month=$('finance-month');month.value=today().slice(0,7);month.min='2000-01';month.max='2100-12';
 async function load(payload){
  if(busy)return false;busy=true;$('finance-save').disabled=true;$('finance-cancel').disabled=true;$('finance-refresh').disabled=true;month.disabled=true;
  const clearSkeleton = window.adminFeedback.skeleton('cash-metrics');
  window.adminFeedback.set('finance-message', payload ? 'Registrando operação…' : 'Buscando lançamentos…', 'loading');
  try{const r=await fetch('/admin/finance-data?month='+encodeURIComponent(month.value),payload?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload),cache:'no-store'}:{cache:'no-store'});const d=await r.json();if(!r.ok)throw Error(d.error||'Falha');data=d;render();window.adminFeedback.set('finance-message',payload?'Operação registrada.':'Dados atualizados.',payload?'success':'');for(const id of ['new-commission','new-expense','finance-export','goal-edit'])$(id).disabled=false;return true}
  catch(e){window.adminFeedback.set('finance-message',payload?'':e.message);if(payload)$('finance-error').textContent=e.message;return false}
  finally{clearSkeleton();busy=false;$('finance-save').disabled=false;$('finance-cancel').disabled=false;$('finance-refresh').disabled=false;month.disabled=false}
 }
 function stat(title,value,desc){const card=n('section','card finance-stat'),v=n('strong',value<0?'finance-negative':'',money(value));card.append(n('h2','',title),v,n('small','',desc));return card}
 function strategyForm(d,m){
  if(!dialog(m?'Avaliar resultado':'Registrar decisão'))return;
  $('finance-fields').append(n('p','text-break',d.title+' · '+d.row.label));
  const select=field(m?'Resultado observado':'Minha decisão','select','',[['','Selecione'],...Object.entries(m?outcomes:choices)]);
  const note=field(m?'O que aconteceu? Inclua o indicador observado.':'Por que escolheu essa opção? O que vai acompanhar?','text');
  note.maxLength=400;
  $('finance-fields').append(n('small','hint',m?'A avaliação encerra este registro.':'Uma decisão por sugestão no mês. Recusar encerra o registro. Nenhuma campanha será alterada.'));
  submitAction=()=>m?{action:'review',month:data.month,id:m.id,outcome:select.value,note:note.value}:
    {action:'strategy',month:data.month,subject:subject(d),baseline:JSON.stringify(d.row),choice:select.value,note:note.value};
 }
 function renderMemory(){
  if(!data)return;
  const root=$('memory-list'),filter=$('memory-filter').value;
  root.replaceChildren();
  for(const m of data.memory){
   const state=m.choice==='reject'?'reject':m.outcome?'closed':'open';
   if(filter!=='all'&&state!==filter)continue;
   const d=m.snapshot,r=d.row;
   const block=n('details','card p-3 mb-2 text-break');
   block.append(n('summary','',m.month+' · '+r.label+' · '+choices[m.choice]+(m.outcome?' · '+outcomes[m.outcome]:state==='open'?' · A avaliar':'')),
     n('h3','mt-3',d.title),n('p','',d.reason),n('p','hint','Na decisão · Recebido '+money(r.received)+' · Pago '+money(r.paid)+' · Saldo '+money(r.net)+(r.clicks!=null?' · Cliques '+r.clicks:'')),
     n('p','',fmt(m.created)+' · '+m.note));
   if(m.outcome)block.append(n('p','',fmt(m.reviewed)+' · '+m.result));
   if(state==='open')block.append(button('Avaliar resultado',()=>strategyForm(d,m)));
   root.append(block);
  }
  if(!root.children.length)root.append(n('p','hint',data.memory.length?'Nenhuma decisão neste filtro.':'Ainda não há decisões. Quando surgir uma sugestão com indicadores, escolha Registrar decisão.'));
 }
 $('memory-filter').onchange=renderMemory;
 function render(){const s=data.summary;
  renderMemory();
  $('ceo-period').textContent=data.month.split('-').reverse().join('/')+' · Sugestões para sua revisão. Nenhuma ação automática.';
  $('ceo-list').replaceChildren(...decisions(data).map(({title,row,reason})=>{
   const card=n('article','card finance-stat');
   card.append(n('h3','mb-2',title));
   if(row)card.append(n('b','text-break',row.label),n('p','hint',money(row.received)+' recebidos · '+money(row.paid)+' pagos · Saldo de '+money(row.net)+(row.clicks?' · '+row.clicks+' cliques':'')));
   card.append(n('p','mb-0',reason));
   if(row){
    const d={title,row,reason},history=advice(data.memory,d,data.month);
    if(history.text)card.append(n('p','mt-2 text-break',history.text));
    if(!history.current)card.append(button('Registrar decisão',()=>strategyForm(d)));
   }
   return card;
  }));
  renderCommercial();
  $('cash-metrics').replaceChildren(stat('Recebido no mês',s.received,'Comissões confirmadas em caixa'),stat('Pago no mês',s.paid,'Despesas efetivamente pagas'),stat('Resultado de caixa',s.net,'Recebido menos pago no mês'),stat('Saldo registrado',s.allNet,'Movimentações desde o início'));
  $('pending-metrics').replaceChildren(stat('Comissões estimadas',s.estimated,'Ainda não aprovadas'),stat('Comissões aprovadas',s.approved,'Aguardando recebimento'),stat('Despesas a pagar',s.pending,'Ainda não pagas'));
  const goal=$('goal-progress');goal.replaceChildren();if(data.goal){const ratio=s.received/data.goal;const p=n('progress');p.max=data.goal;p.value=Math.min(s.received,data.goal);p.setAttribute('aria-label','Progresso da meta de recebimentos');goal.append(n('p','hint',money(s.received)+' de '+money(data.goal)+' · '+(ratio*100).toFixed(1).replace('.',',')+'%'),p,n('p','hint',ratio>=1?'Meta atingida.':'Faltam '+money(data.goal-s.received)))}else goal.append(n('p','hint','Nenhuma meta definida para este mês.'));
  chart(s);expenses(s);rows();
  const h=$('finance-history');h.replaceChildren();for(const e of data.history){const r=n('div','finance-history-row');r.append(n('span','',(e.action==='allocate'?'Vínculo de despesa: ':e.action==='create'?'Cadastro: ':e.action==='reconcile'?'Conciliação: ':'Atualização: ')+e.snapshot.description+' · '+labels[e.snapshot.status]+' · '+money(e.snapshot.amount)),n('small','',fmt(e.changed)));h.append(r)}if(!data.history.length)h.append(n('p','hint','Nenhuma alteração registrada.'));
 }
 function chart(s){const root=$('cash-chart');root.replaceChildren();const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg');svg.setAttribute('viewBox','0 0 500 180');svg.setAttribute('role','img');svg.setAttribute('aria-label','Recebimentos e pagamentos diários em reais');const add=(tag,attrs,txt)=>{const e=document.createElementNS(ns,tag);for(const [k,v] of Object.entries(attrs))e.setAttribute(k,v);if(txt!==undefined)e.textContent=txt;svg.append(e);return e};
  const [y,m]=data.month.split('-').map(Number),days=new Date(Date.UTC(y,m,0)).getUTCDate(),max=Math.max(1,...Object.values(s.days).flatMap(d=>[d.received,d.paid])),w=450/days;
  for(let i=0;i<=2;i++){const yy=145-i*60;add('line',{x1:38,y1:yy,x2:490,y2:yy,stroke:'var(--line)'});add('text',{x:34,y:yy+3,'text-anchor':'end','font-size':'9'},String(Math.round(max*i/200)))}
  for(let day=1;day<=days;day++){const v=s.days[day]||{received:0,paid:0};for(const [i,key,color] of [[0,'received','var(--chart-clicks)'],[1,'paid','var(--accent)']]){const height=120*v[key]/max;const rect=add('rect',{x:39+(day-1)*w+i*w*.44,y:145-height,width:w*.4,height,fill:color,rx:1});const t=document.createElementNS(ns,'title');t.textContent=day+' · '+money(v[key]);rect.append(t)}if(day===1||day%5===0||day===days)add('text',{x:39+(day-.5)*w,y:161,'text-anchor':'middle','font-size':'9'},String(day))}
  root.append(svg);const key=n('div','finance-chart-key');for(const [label,color] of [['Recebimentos','var(--chart-clicks)'],['Pagamentos','var(--accent)']]){const item=n('span'),dot=n('span','finance-key-dot');dot.style.backgroundColor=color;item.append(dot,document.createTextNode(label));key.append(item)}root.append(key);if(!s.received&&!s.paid)root.append(n('p','hint','Nenhuma movimentação no mês.'));
 }
 function expenses(s){const root=$('expense-chart');root.replaceChildren();for(const [label,amount] of Object.entries(s.expenseGroups).sort((a,b)=>b[1]-a[1])){const row=n('div','finance-expense-row'),p=n('progress');p.max=s.paid;p.value=amount;p.setAttribute('aria-label',label);row.append(n('span','',label),n('strong','',money(amount)),p);root.append(row)}if(!s.paid)root.append(n('p','hint','Nenhuma despesa paga no mês.'))}
 function filtered(){const q=$('finance-search').value.toLowerCase().trim(),f=$('finance-filter').value;return data.entries.filter(e=>(e.description+' '+e.category).toLowerCase().includes(q)&&(f==='all'||f===e.kind||(f==='open'&&['estimated','approved','pending'].includes(e.status))||(f==='cash'&&e.cash_date?.startsWith(data.month+'-'))))}
 function rows(){if(!data)return;const list=filtered(),root=$('finance-rows');page=Math.min(page,Math.max(0,Math.ceil(list.length/25)-1));root.replaceChildren();for(const e of list.slice(page*25,page*25+25)){const row=n('tr'),name=n('td');name.append(n('strong','',e.description),n('small','',e.category));if(e.kind==='expense'&&(e.campaign_id||e.expense_partner))name.append(n('small','',[data.campaigns.find(c=>c.id===e.campaign_id)?.name,e.expense_partner].filter(Boolean).join(' · ')));if(e.reference)name.append(n('small','','Ref. '+e.reference+(e.campaign_id?' · '+(data.campaigns.find(c=>c.id===e.campaign_id)?.name||'Campanha registrada'):'')));const status=n('span','finance-status',labels[e.status]);status.dataset.status=e.status;const state=n('td');state.append(status);const time=n('td');time.append(n('span','',date(e.event_date)),n('small','',e.cash_date?'Caixa: '+date(e.cash_date):'Sem movimentação'));const actions=n('td');for(const next of transitions[e.status]||[]){const label={approved:'Aprovar',received:'Receber',paid:'Pagar',cancelled:'Cancelar'}[next];actions.append(button(label,()=>change(e,next)))}if(e.kind==='commission'&&e.status!=='cancelled')actions.append(button(e.reference?'Ajustar conciliação':'Conciliar',()=>reconcile(e)));if(e.kind==='expense'&&e.status!=='cancelled')actions.append(button(e.campaign_id||e.expense_partner?'Ajustar vínculo':'Atribuir despesa',()=>allocate(e)));if(!actions.children.length)actions.textContent='—';row.append(name,n('td','',money(e.amount)),state,time,actions);root.append(row)}
 if (!list.length) {
  const row = n('tr'), cell = n('td'), empty = n('div', 'admin-empty');
  cell.colSpan = 5;
  const clear = () => { $('finance-search').value = ''; $('finance-filter').value = 'all'; rows(); };
  empty.append(n('p', '', data.entries.length ? 'Nenhum lançamento corresponde aos filtros.' : 'Nenhum lançamento neste mês.'));
  empty.append(data.entries.length ? button('Limpar filtros', clear) : button('Registrar comissão', () => $('new-commission').click()));
  cell.append(empty);
  row.append(cell);
  root.append(row);
 }$('finance-count').textContent=list.length+' registros · página '+(page+1)+' de '+Math.max(1,Math.ceil(list.length/25));$('finance-prev').disabled=page===0;$('finance-next').disabled=(page+1)*25>=list.length;
 }
 function field(label,type,value='',opts=[]){const wrap=n('label','',label),input=n(type==='select'?'select':'input','form-control');if(type==='select')for(const [v,t] of opts){const o=n('option','',t);o.value=v;input.append(o)}else input.type=type;input.value=value;input.required=true;wrap.append(input);$('finance-fields').append(wrap);return input}
 function dialog(title){if(busy||!data)return false;$('finance-dialog-title').textContent=title;$('finance-fields').replaceChildren();$('finance-error').textContent='';$('finance-dialog').showModal();return true}
 function create(kind){if(!dialog(kind==='commission'?'Nova comissão':'Nova despesa'))return;formId=crypto.randomUUID();
  const category=field('Categoria','select',categories[kind][0],categories[kind].map(x=>[x,x])),description=field('Descrição','text');description.maxLength=140;
  const amount=field('Valor em reais','text');amount.inputMode='decimal';amount.placeholder='0,00';
  const dateInput=field('Data de origem','date',today()),status=field('Situação','select',statuses[kind][0],statuses[kind].filter(x=>x!=='cancelled').map(x=>[x,labels[x]]));
  const cash=field('Data efetiva de caixa','date',today());cash.max=today();
  const sync=()=>{const active=['received','paid'].includes(status.value);cash.parentElement.hidden=!active;cash.required=active;cash.disabled=!active;cash.min=dateInput.value};status.onchange=sync;dateInput.onchange=sync;sync();
  submitAction=()=>{const v=cents(amount.value);if(v===null)throw Error('Informe um valor válido, por exemplo 25,90.');return {action:'create',id:formId,entry:{kind,category:category.value,description:description.value,amount:v,status:status.value,event_date:dateInput.value,cash_date:cash.disabled?null:cash.value}}};
 }
 function allocate(e){
  if(!dialog('Atribuir despesa'))return;
  $('finance-fields').append(n('p','',e.description+' · '+money(e.amount)),n('p','hint','Vincule o valor integral somente quando a origem for conhecida. Mantenha custos compartilhados sem atribuição.'));
  const campaign=field('Campanha','select',e.campaign_id||'',[['','Sem atribuição'],...data.campaigns.map(c=>[c.id,c.name+' · '+c.id.slice(-6)])]);
  const partner=field('Plataforma','select',e.expense_partner||'',[['','Sem atribuição'],...categories.commission.map(v=>[v,v])]);
  campaign.required=partner.required=false;
  submitAction=()=>({action:'allocate',id:e.id,version:e.version,sourceVersion:e.source_version||0,campaign:campaign.value||null,partner:partner.value||null});
 }
 function reconcile(e){
  if(!dialog('Conciliar comissão'))return;
  $('finance-fields').append(n('p','',e.description+' · '+money(e.amount)),
    n('p','hint','Use uma referência única do relatório oficial. Se o relatório não confirmar uma campanha, mantenha a opção sem atribuição.'));
  const reference=field('Referência no relatório','text',e.reference||'');reference.maxLength=80;
  const campaign=field('Campanha confirmada','select',e.campaign_id||'',[['','Sem atribuição'],...data.campaigns.map(c=>[c.id,c.name+' · '+c.id.slice(-6)])]);
  campaign.required=false;
  submitAction=()=>({action:'reconcile',id:e.id,version:e.version,reference:reference.value,campaign:campaign.value||null,sourceVersion:e.source_version||0});
 }
 function change(e,next){if(!dialog(({approved:'Aprovar comissão',received:'Confirmar recebimento',paid:'Confirmar pagamento',cancelled:'Cancelar lançamento'})[next]))return;
  $('finance-fields').append(n('p','',e.description+' · '+money(e.amount)),n('p','hint',['received','paid'].includes(next)?'Confirme somente se o dinheiro já foi movimentado. O registro será definitivo nesta versão.':'A alteração ficará registrada no histórico.'));
  let d=null;if(['received','paid'].includes(next)){d=field('Data efetiva','date',today());d.min=e.event_date;d.max=today()}
  submitAction=()=>({action:'transition',id:e.id,version:e.version,status:next,date:d?.value??null});
 }
 $('goal-edit').onclick=()=>{if(!dialog('Meta de recebimentos · '+data.month))return;const input=field('Valor em reais','text',data.goal?(data.goal/100).toFixed(2).replace('.',','):'');input.inputMode='decimal';submitAction=()=>{const v=cents(input.value);if(v===null)throw Error('Informe uma meta válida.');return {action:'goal',month:data.month,amount:v}}};
 $('finance-form').onsubmit=async event=>{event.preventDefault();if(busy||!submitAction)return;try{const payload=submitAction();if(await load(payload))$('finance-dialog').close()}catch(e){$('finance-error').textContent=e.message}};
 $('finance-cancel').onclick=()=>{if(!busy)$('finance-dialog').close()};$('finance-dialog').addEventListener('cancel',e=>{if(busy)e.preventDefault()});
 $('new-commission').onclick=()=>create('commission');$('new-expense').onclick=()=>create('expense');
 $('finance-search').oninput=$('finance-filter').onchange=()=>{page=0;rows()};$('finance-prev').onclick=()=>{page--;rows()};$('finance-next').onclick=()=>{page++;rows()};
 function renderCommercial(){
  if(!data)return;
  const dim=$('profit-dimension').value;
  const label={product:'Produto',campaign:'Campanha',partner:'Plataforma'}[dim];
  const {rows:items,unassigned,traffic}=commercialReport(data,dim);
  const received=unassigned?.received||0,paid=unassigned?.paid||0;
  const best=items.find(r=>r.key&&r.net>0);
  const cards=$('profit-insights');
  cards.replaceChildren();
  if(best)cards.append(stat('Maior resultado atribuído',best.net,best.label));
  else cards.append(n('p','hint','Nenhuma origem com resultado positivo atribuído neste mês.'));
  cards.append(stat('Recebido sem atribuição',received,'Fora do ranking por '+label.toLowerCase()),stat('Pago sem atribuição',paid,'Incluído no resultado de caixa'));
  $('profit-period').textContent='Mês de caixa · '+data.month.split('-').reverse().join('/');
  $('profit-note').textContent=(paid||received?'Atribuição parcial. ':'')+
    (dim==='partner'?'A origem dos cliques por plataforma não está confirmada.':!traffic?'Métricas de campanha indisponíveis.':'Somente cliques rastreados por campanha.')+
    (dim==='product'?' Valores por produto divulgado, sem confirmação do item vendido.':'');
  const headers=[label,'Recebido','Pago','Resultado','Margem',...(traffic?['Cliques','R$/clique']:[])];
  const head=n('tr');
  headers.forEach(h=>head.append(n('th','',h)));
  $('profit-head').replaceChildren(head);
  const root=$('profit-rows');
  root.replaceChildren();
  const pct=x=>x===null?'—':x.toLocaleString('pt-BR',{maximumFractionDigits:1})+'%';
  const values=r=>[r.label,money(r.received),money(r.paid),money(r.net),pct(r.margin),...(traffic?[r.clicks??'—',r.epc===null?'—':money(r.epc)]:[])];
  for(const r of items){
    const tr=n('tr');
    values(r).forEach((v,i)=>tr.append(n('td',i===3&&r.net<0?'finance-negative':'',v)));
    root.append(tr);
  }
  if(!items.length){
    const cell=root.insertRow().insertCell();
    cell.colSpan=headers.length;
    cell.textContent='Sem movimentações ou cliques atribuídos nesta visão. Registre uma comissão ou despesa para começar.';
  }
  const exportButton=$('profit-export');
  exportButton.disabled=!items.length;
  exportButton.onclick=()=>{
    const lines=[headers,...items.map(values)].map(r=>r.map(csvCell).join(';')).join('\r\n');
    const a=n('a');
    a.href=URL.createObjectURL(new Blob(['\uFEFF',lines],{type:'text/csv;charset=utf-8'}));
    a.download='meccartplace-'+dim+'-'+data.month+'.csv';
    document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
  };
 }
 $('profit-dimension').onchange=renderCommercial;
 month.onchange=()=>{page=0;load()};$('finance-refresh').onclick=()=>load();
 $('finance-export').onclick=()=>{if(!data)return;const headers=['Descrição','Tipo','Categoria','Valor (BRL)','Situação','Data de origem','Data de caixa'];const lines=[headers,...data.entries.map(e=>[e.description,e.kind==='commission'?'Comissão':'Despesa',e.category,(e.amount/100).toFixed(2).replace('.',','),labels[e.status],e.event_date,e.cash_date||''])].map(r=>r.map(csvCell).join(';')).join('\r\n');const url=URL.createObjectURL(new Blob(['\uFEFF',lines],{type:'text/csv;charset=utf-8'}));const a=n('a');a.href=url;a.download='meccartplace-financeiro.csv';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000)};
 load();
})();