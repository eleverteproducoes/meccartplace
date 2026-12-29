import {publishedImagePath} from './published-catalog.js';
import {approvalCategories,approvalPriorities,buildApprovalOverview,filterApprovalRows} from './approval-overview-model.js';
const root=document.getElementById('approval-overview');
const preview=location.origin==='https://feature-control-theme.meccartplace.pages.dev';
const el=(tag,content,cls)=>{const n=document.createElement(tag);if(content!==undefined)n.textContent=content;if(cls)n.className=cls;return n};
const clock=new Intl.DateTimeFormat('pt-BR',{dateStyle:'short',timeStyle:'short',timeZone:'America/Sao_Paulo'});
const paths={reviews:'/admin/team-data?scope=reviews&view=pending',erp:'/admin/erp-data',ceo:'/admin/team-data?scope=council'};
const button=(content,fn)=>{const b=el('button',content,'btn btn-outline-secondary');b.type='button';b.onclick=fn;return b};
if(root){
 const get=id=>document.getElementById(id),state={},pending=new Set(Object.keys(paths));
 const counts=get('approval-priority-counts'),filters=get('approval-type-filters'),list=get('approval-overview-list'),search=get('approval-overview-search'),status=get('approval-overview-status'),refresh=get('approval-overview-refresh'),sources=get('approval-source-status');
 let category='all',term='',lastUpdate=null,serial=0,loadRequest=null,priorityFilter='all',visibility=['active','outside','all'].includes(new URLSearchParams(location.search).get('vitrine'))?new URLSearchParams(location.search).get('vitrine'):'active',showDeferred=false,previewSnapshot=null;
 const limits=new Map(),deferred=new Set(),step=10;
 for(const [key,label] of Object.entries(approvalCategories)){
  const b=button(label,()=>{category=key;limits.clear();render()});b.dataset.approvalCategory=key;b.setAttribute('aria-pressed',String(key===category));filters.append(b);
 }
 function versionKey(row){return row.key+'|'+(row.identity?.fingerprint??row.identity?.version??'registro');}
 const deferStore='mc-decisions-preview:overview-deferred';
 if(preview)try{const saved=JSON.parse(sessionStorage.getItem(deferStore)||'[]');for(const key of Array.isArray(saved)?saved.filter(x=>typeof x==='string'&&x.length<270).slice(-150):[])deferred.add(key)}catch{}
 const saveDeferred=()=>{if(preview)try{sessionStorage.setItem(deferStore,JSON.stringify([...deferred].slice(-150)));}catch{}};
 function pruneDeferred(rows){if(!preview)return;let changed=false;for(const row of rows)for(const key of deferred)if(key.startsWith(row.key+'|')&&key!==versionKey(row)){deferred.delete(key);changed=true;}if(changed)saveDeferred();}

 const isDeferred=row=>deferred.has(preview?versionKey(row):row.key);
 const textValue=v=>typeof v==='string'&&v.trim()?v:'Não informado';
 const fmtDate=v=>Number.isFinite(v)&&v>=0&&v<=8640000000000000?clock.format(v):'Não informado';
 function identity(row){
  const dl=el('dl',undefined,'decision-identity');
  const add=(label,value,wide=false,code=false)=>{const div=el('div');if(wide)div.classList.add('decision-wide');const dd=el('dd');dd.append(code?el('code',textValue(value)):document.createTextNode(textValue(value)));div.append(el('dt',label),dd);dl.append(div)};
  const x=row.identity||{};
  add('Registro exato',String(x.id||'Não informado'),false,true);
  add('Estado informado',row.status);
  add('Revisão da vitrine',Number.isSafeInteger(x.version)?String(x.version):'Não informada');
  if(row.evidence?.listingId)add('Anúncio',String(row.evidence.listingId));
  if(Number.isFinite(row.evidence?.checkedAt))add('Evidência conferida',fmtDate(row.evidence.checkedAt));
  if(Number.isFinite(row.evidence?.expiresAt))add('Validade da evidência',fmtDate(row.evidence.expiresAt));
  if(row.evidence?.source)add('Fonte',String(row.evidence.source));
  if(row.evidence?.link){try{const u=new URL(row.evidence.link);if(u.protocol==='https:'&&!u.username&&!u.password)add('Link relacionado',u.href,true)}catch{}}
  if(x.fingerprint)add('Impressão da versão',x.fingerprint,true,true);
  return dl;
 }
 function imagePreview(images){
  const pane=el('div',undefined,'decision-diff-images');
  const urls=Array.isArray(images)?images:[];
  for(const raw of urls){
   try{const u=new URL(raw,location.origin);if(u.origin!==location.origin||!(publishedImagePath(u.pathname)||/^\/media\/[a-f0-9]{64}\.webp$/.test(u.pathname))||u.search||u.hash)continue;
    const img=el('img');img.src=u.pathname;img.alt='Imagem da comparação registrada';img.loading='lazy';img.decoding='async';img.onerror=()=>img.replaceWith(el('p','Imagem indisponível.'));pane.append(img);
   }catch{}
  }
  if(!pane.children.length)pane.append(el('p','Prévia de imagem não disponível nesta fonte.'));
  return pane;
 }
 if(preview){
  const tools=root.querySelector('.approval-tools'),row=el('div',undefined,'decision-filter-row');
  const label=el('label'),select=el('select');select.className='form-select';select.setAttribute('aria-label','Filtrar por prioridade');
  label.append(el('span','Prioridade'),select);
  for(const [value,title] of [['all','Todas as prioridades'],...Object.entries(approvalPriorities)]){const opt=el('option',title);opt.value=value;select.append(opt);}
  select.addEventListener('change',()=>{priorityFilter=select.value;limits.clear();render()});
  const toggle=button('Ver adiados (0)',()=>{showDeferred=!showDeferred;limits.clear();render();});toggle.id='approval-toggle-deferred';toggle.setAttribute('aria-pressed','false');
  const scopeLabel=el('label'),scope=el('select');scope.className='form-select';scope.id='approval-visibility';scope.setAttribute('aria-label','Vitrine vigente');scopeLabel.append(el('span','Vitrine vigente'),scope);
  for(const [value,title] of [['active','Publicados e tarefas independentes'],['outside','Fora da vitrine'],['all','Todos os registros']]){const opt=el('option',title);opt.value=value;scope.append(opt)}scope.value=visibility;
  scope.addEventListener('change',()=>{visibility=scope.value;limits.clear();load()});
  row.append(scopeLabel,label,toggle);tools.append(row);
  const scopeNote=el('p','Fora da vitrine: pendências comerciais de produtos ocultos ou removidos. Novas candidaturas, tarefas independentes e SEO permanecem na fila principal.','decision-filter-note');scopeNote.id='approval-visibility-note';root.querySelector('.approval-top').after(scopeNote);
  const disclosure=el('details',undefined,'decision-filter-disclosure'),summary=el('summary','Buscar e filtrar decisões');disclosure.append(summary);
  const mobile=matchMedia('(max-width:760px)');disclosure.open=!mobile.matches;
  tools.before(disclosure);disclosure.append(tools);
  mobile.addEventListener('change',()=>{disclosure.open=!mobile.matches;});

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
  if(preview)card.append(identity(row));
  if(row.changes.length){
   const more=el('details',undefined,'approval-diff');
   more.append(el('summary','Comparar antes e depois'));
   for(const c of row.changes){
    const div=el('div',undefined,'approval-diff-row');div.append(el('strong',c.label));
    const grid=el('div',undefined,'approval-diff-grid');
    for(const [label,value,images] of [['Antes',c.before,c.beforeImages],['Depois',c.after,c.afterImages]]){const x=el('div');x.append(el('small',label),el('p',value));if(preview&&c.type==='images')x.append(imagePreview(images));grid.append(x)}
    div.append(grid);more.append(div);
   }
   card.append(more);
  }
  const a=el('a',row.cta,'btn btn-outline-primary approval-open');a.href=row.href;
  if(preview){
   const actions=el('div',undefined,'decision-row-actions'),skip=button(isDeferred(row)?'Retomar revisão':'Pular / adiar',()=>{
    const key=versionKey(row);
    isDeferred(row)?deferred.delete(key):deferred.add(key);saveDeferred();
    render();const target=list.querySelector('.approval-record');if(target){target.setAttribute('tabindex','-1');target.focus({preventScroll:true});}else search.focus({preventScroll:true});
   });
   actions.append(a,skip);card.append(actions);
  }else card.append(a);
  return card;
 }
 function render(){
  const model=preview?buildApprovalOverview(previewSnapshot||{},previewSnapshot?.now||Date.now(),{preview:true}):buildApprovalOverview(state),loading=pending.size>0;
  pruneDeferred(model.rows);
  const filtered=filterApprovalRows(model.rows,category,term).filter(r=>preview?isDeferred(r)===showDeferred&&(priorityFilter==='all'||r.priority===priorityFilter):!deferred.has(r.key)),searchRows=filterApprovalRows(model.rows,'all',term);
  if(preview){const b=get('approval-toggle-deferred'),n=model.rows.filter(isDeferred).length;b.textContent=showDeferred?'Voltar à fila ('+n+' adiados)':'Ver adiados ('+n+')';b.setAttribute('aria-pressed',String(showDeferred));}
  const groupSizes=new Map();
  for(const row of model.rows)if(row.group)groupSizes.set(row.group,(groupSizes.get(row.group)||0)+1);
  for(const b of filters.children){
   const key=b.dataset.approvalCategory;
   const total=key==='all'?searchRows.length:searchRows.filter(x=>x.category===key).length;
   const relevant=key==='price'?['reviews','erp']:key==='creative'?['reviews']:key==='social'?['reviews','erp']:key==='operation'?['reviews','ceo']:key==='all'?Object.keys(model.sources):['reviews'];
   const unknown=relevant.some(k=>pending.has(k)||['unavailable','partial'].includes(model.sources[k].state));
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
   const n=el('li',source.label+': '+(pending.has(key)?'Consultando…':source.state==='disabled'?'Desativados':source.state==='unavailable'?'Indisponível':(source.count===null?'—':source.count+(source.count===1?' registro':' registros'))+(source.state==='partial'?' · parcial':'')),'approval-source');
   n.dataset.state=pending.has(key)?'loading':source.state;n.title=[source.limit,source.reason].filter(Boolean).join(' · ');if(preview)n.setAttribute('aria-label',n.textContent+(n.title?' · '+n.title:''));sources.append(n);
  }
  status.textContent=loading?'Consultando fontes da fila…':(model.partial?'Consulta parcial. Os números incluem apenas as fontes disponíveis.':'Registros atualizados; contagens limitadas às listas consultadas.')+(lastUpdate?' · '+clock.format(lastUpdate):'');
  list.replaceChildren();
  for(const [priority,label] of Object.entries(approvalPriorities)){
   const rows=filtered.filter(x=>x.priority===priority),part=el('section',undefined,'approval-group');
   part.dataset.approvalPriority=priority;const heading=el('h3',label+' · '+(loading||model.partial?(rows.length?rows.length+'+':'—'):rows.length));part.append(heading);
   if(!rows.length){if(preview&&priorityFilter==='all'&&filtered.length)continue;part.classList.add('approval-quiet');part.append(el('p',loading||model.partial?'Sem registros nas fontes consultadas até agora.':'Sem registros neste filtro.','approval-caption'));if(!preview||priorityFilter==='all'||priorityFilter===priority)list.append(part);continue}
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
  const keys=Object.keys(paths);
  for(const key of keys){pending.add(key);state[key]=null}
  if(preview)previewSnapshot=null;
  render();
  if(preview){
   try{const response=await fetch('/admin/decision-center-data'+(visibility==='active'?'':'?'+new URLSearchParams({vitrine:visibility})),{cache:'no-store',headers:{Accept:'application/json'},signal:AbortSignal.any([controller.signal,AbortSignal.timeout(15000)])});if(!response.ok)throw Error();const data=await response.json();if(id!==serial)return;previewSnapshot=data;}
   catch{if(id!==serial)return;previewSnapshot=null;}
   if(id===serial){pending.clear();lastUpdate=Date.now();render();}return;
  }
  await Promise.all(keys.map(async key=>{const data=await read(key,controller.signal);if(id!==serial)return;state[key]=data;pending.delete(key);if(!pending.size)lastUpdate=Date.now();render()}));
 }
 search.addEventListener('input',()=>{term=search.value;limits.clear();render()});refresh.addEventListener('click',()=>load());
 load();
 // The ordinary review view already reads the pending queue; reuse the same response.
 // If its module cannot start, recover through the same GET without blocking the other sources.
 if(!preview)setTimeout(async()=>{if(!pending.has('reviews'))return;const current=serial;const data=await read('reviews',new AbortController().signal);if(current===serial&&pending.has('reviews'))putReviews(data)},16000);
}
