import {approvalCategories,approvalPriorities,buildApprovalOverview,filterApprovalRows} from './approval-overview-model.js';
const root=document.getElementById('approval-overview');
const el=(tag,content,cls)=>{const n=document.createElement(tag);if(content!==undefined)n.textContent=content;if(cls)n.className=cls;return n};
const clock=new Intl.DateTimeFormat('pt-BR',{dateStyle:'short',timeStyle:'short',timeZone:'America/Sao_Paulo'});
const paths={reviews:'/admin/team-data?scope=reviews&view=pending',erp:'/admin/erp-data',ceo:'/admin/team-data?scope=council',council:'/admin/council-action-data',packages:'/admin/campaign-packages'};
const button=(content,fn)=>{const b=el('button',content,'btn btn-outline-secondary');b.type='button';b.onclick=fn;return b};
if(root){
 const get=id=>document.getElementById(id),state={},pending=new Set(Object.keys(paths));
 const counts=get('approval-priority-counts'),filters=get('approval-type-filters'),list=get('approval-overview-list'),search=get('approval-overview-search'),status=get('approval-overview-status'),refresh=get('approval-overview-refresh'),sources=get('approval-source-status');
 let category='all',term='',lastUpdate=null,serial=0,loadRequest=null;
 const limits=new Map(),step=10;
 for(const [key,label] of Object.entries(approvalCategories)){
  const b=button(label,()=>{category=key;limits.clear();render()});b.dataset.approvalCategory=key;b.setAttribute('aria-pressed',String(key===category));filters.append(b);
 }
 function item(row,versions){
  const card=el('article',undefined,'approval-record');card.dataset.approvalKey=row.key;
  const title=el('div',undefined,'approval-record-title'),head=el('div',undefined,'approval-record-heading');
  head.append(el('small',row.kind,'approval-record-kind'),el('h4',row.title));
  const badge=el('span',row.status,'clean-badge');badge.dataset.cleanTone=row.tone;title.append(head,badge);
  card.append(title);
  if(row.subtitle)card.append(el('p',row.subtitle,'approval-subtitle'));
  if(Number.isFinite(row.when))card.append(el('p','Registro: '+clock.format(row.when),'approval-caption'));
  if(versions>1)card.append(el('p',versions+' versões deste assunto na fila exibida.','approval-caption'));
  if(row.facts.length){
   const facts=el('dl',undefined,'approval-facts');
   for(const f of row.facts){const x=el('div');x.append(el('dt',f.label),el('dd',f.value));facts.append(x)}
   if(Number.isFinite(row.checked)){const x=el('div');x.append(el('dt','Conferência'),el('dd',clock.format(row.checked)));facts.append(x)}
   card.append(facts);
  }
  if(row.reason)card.append(el('p',row.reason,'approval-reason'));
  if(row.changes.length){
   const more=el('details',undefined,'approval-diff');
   more.append(el('summary','Comparar antes e depois'));
   for(const c of row.changes){
    const div=el('div',undefined,'approval-diff-row');div.append(el('strong',c.label));
    const grid=el('div',undefined,'approval-diff-grid');
    for(const [label,value] of [['Antes',c.before],['Depois',c.after]]){const x=el('div');x.append(el('small',label),el('p',value));grid.append(x)}
    div.append(grid);more.append(div);
   }
   card.append(more);
  }
  const a=el('a',row.cta,'btn btn-outline-primary approval-open');a.href=row.href;card.append(a);
  return card;
 }
 function render(){
  const model=buildApprovalOverview(state),loading=pending.size>0;
  const filtered=filterApprovalRows(model.rows,category,term),searchRows=filterApprovalRows(model.rows,'all',term);
  const groupSizes=new Map();
  for(const row of model.rows)if(row.group)groupSizes.set(row.group,(groupSizes.get(row.group)||0)+1);
  for(const b of filters.children){
   const key=b.dataset.approvalCategory;
   const total=key==='all'?searchRows.length:searchRows.filter(x=>x.category===key).length;
   const relevant=key==='price'?['reviews','erp']:key==='creative'?['reviews','packages']:key==='social'?['reviews','erp']:key==='operation'?['reviews','ceo','council']:key==='all'?Object.keys(model.sources):['reviews'];
   const unknown=relevant.some(k=>pending.has(k)||model.sources[k].state==='unavailable');
   b.textContent=approvalCategories[key]+' · '+(unknown&&total===0?'—':total+(unknown?'+':''));
   b.setAttribute('aria-pressed',String(key===category));
  }
  counts.replaceChildren();
  for(const [key,label]of Object.entries(approvalPriorities)){
   const n=model.rows.filter(x=>x.priority===key).length;
   const block=el('div',undefined,'approval-metric');block.dataset.priority=key;
   block.append(el('span',label),el('strong',n===0&&(loading||model.partial)?'—':String(n)+(loading||model.partial?'+':'')));counts.append(block);
  }
  sources.replaceChildren();
  for(const [key,source]of Object.entries(model.sources)){
   const n=el('li',source.label+': '+(pending.has(key)?'Consultando…':source.state==='disabled'?'Desativados':source.state==='unavailable'?'Indisponível':source.count+(source.count===1?' registro':' registros')),'approval-source');
   n.dataset.state=pending.has(key)?'loading':source.state;n.title=source.limit;sources.append(n);
  }
  status.textContent=loading?'Consultando fontes da fila…':(model.partial?'Consulta parcial. Os números incluem apenas as fontes disponíveis.':'Registros atualizados; contagens limitadas às listas consultadas.')+(lastUpdate?' · '+clock.format(lastUpdate):'');
  list.replaceChildren();
  for(const [priority,label] of Object.entries(approvalPriorities)){
   const rows=filtered.filter(x=>x.priority===priority),part=el('section',undefined,'approval-group');
   part.dataset.approvalPriority=priority;const heading=el('h3',label+' · '+(loading||model.partial?(rows.length?rows.length+'+':'—'):rows.length));part.append(heading);
   if(!rows.length){part.classList.add('approval-quiet');part.append(el('p',loading||model.partial?'Sem registros nas fontes consultadas até agora.':'Sem registros neste filtro.','approval-caption'));list.append(part);continue}
   const grid=el('div',undefined,'approval-records'),limit=limits.get(priority)||step;
   for(const row of rows.slice(0,limit))grid.append(item(row,groupSizes.get(row.group)||0));
   part.append(grid);
   if(rows.length>limit){const more=button('Ver mais '+Math.min(step,rows.length-limit)+' de '+(rows.length-limit),()=>{limits.set(priority,limit+step);render()});more.classList.add('approval-more');part.append(more)}
   list.append(part);
  }
  root.setAttribute('aria-busy',String(loading));
  refresh.disabled=loading;
 }
 async function read(key,signal){
  try{const r=await fetch(paths[key],{cache:'no-store',signal:AbortSignal.any([signal,AbortSignal.timeout(15000)])});return r.ok?await r.json():null}catch{return null}
 }
 function putReviews(snapshot){
  state.reviews=snapshot;pending.delete('reviews');if(!pending.size)lastUpdate=Date.now();render();
 }
 root.addEventListener('approval-review-snapshot',()=>putReviews(root.approvalReviewSnapshot));
 if(Object.hasOwn(root,'approvalReviewSnapshot'))putReviews(root.approvalReviewSnapshot);
 async function load(initial=false){
  const id=++serial;loadRequest?.abort();const controller=new AbortController();loadRequest=controller;
  const keys=Object.keys(paths).filter(key=>!initial||key!=='reviews');
  for(const key of keys){pending.add(key);state[key]=null}
  render();
  await Promise.all(keys.map(async key=>{const data=await read(key,controller.signal);if(id!==serial)return;state[key]=data;pending.delete(key);if(!pending.size)lastUpdate=Date.now();render()}));
 }
 search.addEventListener('input',()=>{term=search.value;limits.clear();render()});refresh.addEventListener('click',()=>load());
 load(true);
 // The ordinary review view already reads the pending queue; reuse the same response.
 // If its module cannot start, recover through the same GET without blocking the other sources.
 setTimeout(async()=>{if(!pending.has('reviews'))return;const current=serial;const data=await read('reviews',new AbortController().signal);if(current===serial&&pending.has('reviews'))putReviews(data)},16000);
}
