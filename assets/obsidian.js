import {trafficSources,trafficLabels} from './traffic-source.js';
import {normalize,attributionHealth,linkAlerts,prioritize,completedSince} from './obsidian-insights-model.js';

const root=document.documentElement;
if(root.classList.contains('obs-theme')&&!root.classList.contains('obs-embedded')) start();

function start(){
 const main=document.querySelector('body>main');
 if(!main)return;
 const groups={
  Loja:[['Produtos','/admin/editor#catalogo','box'],['Links & Afiliados','/admin/marketing#links-afiliado','link'],['Vitrine & SEO','/admin/editor#conteudo','store']],
  Dados:[['Cliques por canal','/admin/marketing#desempenho','chart'],['Histórico','/admin/marketing#historico-dados','history']],
  Sistema:[['Saúde da coleta','/admin/infraestrutura#diagnostico-ofertas','activity'],['Consumo Gemini','/admin/infraestrutura#consumo-gemini','spark'],['Auditoria ERP / V4','/admin/erp','shield'],['Configurações','/admin/infraestrutura#servicos','settings']]
 };
 const paths={
  home:'M3 10l9-7 9 7v11h-6v-7H9v7H3z',
  box:'M3 7l9-4 9 4v10l-9 4-9-4z M3 7l9 4 9-4 M12 11v10',
  link:'M10 13a4 4 0 0 0 6 0l4-4a4 4 0 0 0-6-6l-2 2 M14 11a4 4 0 0 0-6 0l-4 4a4 4 0 0 0 6 6l2-2',
  store:'M3 9l2-6h14l2 6 M4 10v11h16V10 M3 9q3 5 6 0 3 5 6 0 3 5 6 0',
  chart:'M3 21h18 M6 17v-6 M12 17V4 M18 17V8',
  history:'M3 12a9 9 0 1 0 3-7L3 8 M3 3v5h5 M12 7v5l4 2',
  activity:'M2 12h5l3-8 4 16 3-8h5',
  spark:'M12 2l2.5 7.5L22 12l-7.5 2.5L12 22l-2.5-7.5L2 12l7.5-2.5z',
  shield:'M12 2l9 4v6c0 5-5 9-9 10-4-1-9-5-9-10V6z M8 12l3 3 5-6',
  settings:'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8 M12 2v3 M12 19v3 M2 12h3 M19 12h3 M5 5l2 2 M17 17l2 2 M5 19l2-2 M17 7l2-2',
  search:'M10 3a7 7 0 1 0 0 14 7 7 0 0 0 0-14 M15 15l6 6',
  more:'M4 12h.1 M12 12h.1 M20 12h.1'
 };
 const icon=k=>'<svg class="obs-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="'+(paths[k]||paths.more)+'"/></svg>';
 const el=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n;};
 const current=()=>location.pathname.replace(/\/$/,'')+(location.hash||'');
 const matches=url=>{const u=new URL(url,location.origin);return current()===u.pathname+u.hash;};
 function navLink(label,url,key){
  const a=el('a','obs-navlink');a.href=url;a.innerHTML=icon(key);a.append(document.createTextNode(label));
  if(matches(url))a.setAttribute('aria-current','page');return a;
 }
 const side=el('aside','obs-sidebar');side.setAttribute('aria-label','Menu administrativo');
 const brand=el('a','obs-brand','MECCARTPLACE');brand.href='/admin';brand.append(el('small','','Central de gestão'));side.append(brand);
 const searchButton=()=>{const b=el('button','obs-search-trigger');b.type='button';b.innerHTML=icon('search');b.append(document.createTextNode('Buscar'));b.onclick=openSearch;b.setAttribute('aria-label','Buscar no painel (Ctrl ou Command + K)');return b;};
 side.append(searchButton());
 const nav=el('nav');side.append(nav);
 const homeNav=el('div','obs-group');homeNav.append(navLink('Hoje','/admin','home'));nav.append(homeNav);
 for(const group of ['Loja','Dados','Sistema']){
  if(group==='Sistema'){
   const d=el('details','obs-system obs-group');const s=el('summary','','Sistema');s.append(el('span','obs-chevron','⌄'));d.append(s);
   for(const [label,url,key] of groups[group])d.append(navLink(label,url,key));
   if(groups[group].some(x=>matches(x[1])))d.open=true;nav.append(d);
  }else{
   const g=el('div','obs-group');g.append(el('p','obs-group-label',group==='Dados'?'Desempenho':group));
   for(const [label,url,key] of groups[group])g.append(navLink(label,url,key));nav.append(g);
  }
 }
 const foot=el('div','obs-sidebar-footer');foot.append(navLink('Sair','/admin/logout','shield'));side.append(foot);
 const mobile=el('nav','obs-mobile');mobile.setAttribute('aria-label','Navegação móvel');
 const pop=el('div','obs-popover');pop.id='obs-mobile-menu';pop.hidden=true;
 let opened='';
 const close=()=>{opened='';pop.hidden=true;for(const b of mobile.querySelectorAll('button'))b.setAttribute('aria-expanded','false');};
 const mh=el('a');mh.href='/admin';mh.innerHTML=icon('home');mh.append(document.createTextNode('Hoje'));if(matches('/admin'))mh.setAttribute('aria-current','page');mobile.append(mh);
 for(const [label,key,items] of [['Loja','store',groups.Loja],['Dados','chart',groups.Dados],['Mais','more',groups.Sistema]]){
  const b=el('button');b.type='button';b.innerHTML=icon(key);b.append(document.createTextNode(label));
  b.dataset.group=label;
  b.setAttribute('aria-expanded','false');b.setAttribute('aria-controls',pop.id);
  b.onclick=()=>{if(opened===label){close();return;}close();opened=label;pop.replaceChildren(el('p','obs-group-label',label==='Dados'?'Desempenho':label));
   for(const [name,url,k] of items)pop.append(navLink(name,url,k));
   pop.hidden=false;b.setAttribute('aria-expanded','true');};mobile.append(b);
 }
 document.addEventListener('click',e=>{if(!pop.contains(e.target)&&!mobile.contains(e.target))close();});
 document.addEventListener('keydown',e=>{if(e.key==='Escape'&&opened){const b=[...mobile.querySelectorAll('button')].find(x=>x.getAttribute('aria-expanded')==='true');close();b?.focus();}});
 document.body.append(side,mobile,pop);
 const ws=el('section','obs-workspace');
 let mounted='';
 const heading=(title,subtitle)=>{const h=el('header','obs-heading'),t=el('div');t.append(el('h1','',title),el('p','',subtitle));h.append(t,searchButton());return h;};
 const link=(txt,url,cls='obs-primary')=>{const a=el('a',cls,txt);a.href=url;return a;};
 const get=async url=>{const r=await fetch(url,{credentials:'same-origin',cache:'no-store',headers:{Accept:'application/json'}});if(!r.ok)throw Error('Dados indisponíveis');return r.json();};
 const badge=(txt,tone)=>el('span','obs-badge '+tone,txt);
 const fail=n=>n.replaceChildren(el('p','obs-error','Dados indisponíveis. Atualize a página para tentar novamente.'));
 const groupForLocation=()=>{
  const exact=Object.entries(groups).find(([,items])=>items.some(([,url])=>matches(url)));
  if(exact)return exact[0]==='Sistema'?'Mais':exact[0]==='Dados'?'Dados':'Loja';
  const path=location.pathname;
  if(['/admin/editor','/admin/marketing','/admin/criativos','/admin/publicacao'].includes(path))return 'Loja';
  if(['/admin/financeiro','/admin/inteligencia'].includes(path))return 'Dados';
  return path==='/admin'?'Hoje':'Mais';
 };
 // Preserve each visited page's position on back/forward navigation.
 const scrollKey=()=> 'obs-scroll:'+location.pathname+location.search+location.hash;
 const saveScroll=()=>{try{sessionStorage.setItem(scrollKey(),String(window.scrollY));}catch{}};
 const restoreScroll=()=>{try{const y=Number(sessionStorage.getItem(scrollKey()));if(Number.isFinite(y)&&y>0){
  requestAnimationFrame(()=>requestAnimationFrame(()=>window.scrollTo(0,y)));
  setTimeout(()=>{if(window.scrollY<y-4)window.scrollTo(0,y);},700);
 }}catch{}};
 let scrollTimer;
 window.addEventListener('scroll',()=>{clearTimeout(scrollTimer);scrollTimer=setTimeout(saveScroll,120);},{passive:true});
 window.addEventListener('pagehide',saveScroll);
 window.addEventListener('pageshow',e=>{if(e.persisted||performance.getEntriesByType?.('navigation')?.[0]?.type==='back_forward')restoreScroll();});
 window.addEventListener('popstate',()=>{setTimeout(restoreScroll,0);});
 function card(title,meta,action,url,tone=''){
  const c=el('article','obs-card'),i=el('div','obs-card-info');i.append(el('h3','',title));
  if(meta)i.append(el('div','obs-meta',meta));c.append(i,link(action,url));return c;
 }
 const cache=new Map();
 function read(url){
  const old=cache.get(url);if(old&&Date.now()-old.at<60000)return old.promise;
  const promise=get(url).catch(e=>{cache.delete(url);throw e;});cache.set(url,{at:Date.now(),promise});return promise;
 }
 const sources=['/admin/collection-health','/admin/team-data?scope=reviews&view=pending','/admin/erp-data',
  '/admin/team-data?scope=council','/admin/review-publication','/admin/affiliate-link-guard','/admin/traffic?sources=7'];
 async function operations(){
  const settled=await Promise.allSettled(sources.map(read));
  return settled.map(r=>r.status==='fulfilled'?r.value:undefined);
 }
 const productUrl=name=>'/admin/marketing?'+new URLSearchParams({busca:name||''})+'#links-afiliado';
 function home(){
  ws.append(heading('Hoje','Visão geral e ações pendentes'));
  const counts=el('div','obs-counts'),labels=['Preços a conferir','Aprovação pendente','Prontos para divulgar'];
  const urls=['/admin/ofertas#comparativo','/admin/aprovacoes','/admin/publicacao#decisoes-publicacao'];
  const nums=labels.map((label,i)=>{const a=link('',urls[i],'obs-count'),n=el('strong','','—');a.append(n,el('span','',label));counts.append(a);return n;});
  const next=el('section','obs-next'),other=el('div','obs-list'),alerts=el('section','obs-box obs-insights-box'),daily=el('section','obs-box obs-insights-box');
  next.append(el('p','obs-sub','Carregando prioridades…'));ws.append(counts,next,el('h2','obs-section-title','Outras ações do dia'),other,alerts,daily);
  let since=null;
  try{
   const key='obs-last-visit',session='obs-visit-baseline';
   const day=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
   if(sessionStorage.getItem(session)!==day){
    const previous=Number(localStorage.getItem(key))||0;
    sessionStorage.setItem(session,day);sessionStorage.setItem(session+':since',String(previous));localStorage.setItem(key,String(Date.now()));
   }
   since=Number(sessionStorage.getItem(session+':since'))||null;
  }catch{}
  operations().then(async values=>{
   const {buildApprovalOverview}=await import('./approval-overview-model.js');
   const overview=buildApprovalOverview({reviews:values[1],erp:values[2],ceo:values[3]});
   const prices=values[0]?.status==='available'&&Array.isArray(values[0].items)?values[0].items.filter(x=>['failed','never','unverified','over24h'].includes(x.status)):null;
   const pubs=Array.isArray(values[4]?.items)?values[4].items:null;
   const ready=pubs?.filter(x=>x.state==='ready')??null;
   if(prices)nums[0].textContent=prices.length;
   if(ready)nums[2].textContent=ready.length;
   if(overview.rows.length||!overview.partial)nums[1].textContent=String(overview.rows.length)+(overview.partial?'+':'');
   const tasks=[];
   for(const x of prices||[])tasks.push({rank:x.status==='failed'?0:2,title:x.name||x.id,meta:'Preço a conferir · '+(x.status==='failed'?'Falha na coleta':'Sem conferência recente'),url:urls[0]});
   const rank={urgent:0,today:1,blocked:2,later:3};
   for(const x of overview.rows)tasks.push({rank:rank[x.priority]??3,title:x.title,meta:x.kind+' · '+x.status,url:x.href});
   for(const x of ready||[])if(/^[a-z0-9_-]{1,128}$/i.test(x.id||''))tasks.push({rank:3,title:x.title||'Material pronto',meta:'Pronto para divulgar',url:'/admin/publicacao?'+new URLSearchParams({revisao:x.id})+'#decisoes-publicacao'});
   const ordered=prioritize(tasks);
   next.replaceChildren(el('p','obs-eyebrow','Próxima ação'));
   if(ordered.length){const x=ordered[0];next.append(el('h2','',x.title),el('p','obs-sub',x.meta),link('Abrir ação',x.url));}
   else next.append(el('p','obs-sub',overview.partial||!prices||!ready?'Algumas fontes estão indisponíveis.':'Nenhuma pendência encontrada.'));
   other.replaceChildren(...ordered.slice(1,6).map(x=>card(x.title,x.meta,'Abrir ação',x.url)));
   if(!other.children.length)other.append(el('p','obs-sub','Nenhuma outra ação disponível.'));
   if(ordered.length>6)other.append(link('Ver aprovações','/admin/aprovacoes','obs-secondary'));
   const notices=[];
   if(prices)for(const x of prices)notices.push({title:x.name||x.id,reason:'Preço sem conferência recente',url:urls[0],urgent:x.status==='failed'});
   const links=values[5];
   if(Array.isArray(links?.products)&&Array.isArray(links?.shopee)){
    for(const x of linkAlerts([...links.products,...links.shopee]))notices.push({title:x.title,reason:x.reason,urgent:x.urgent,url:productUrl(x.title)});
   }
   for(const x of pubs||[])if(x.state==='hold')notices.push({title:x.title||'Publicação',reason:x.reason||'Publicação bloqueada',url:urls[2],urgent:true});
   const traffic=attributionHealth(values[6]);
   if(traffic?.unattributed)notices.push({title:'Cliques sem atribuição',reason:traffic.unattributed+' nos últimos 7 dias',url:'/admin/marketing#desempenho',urgent:false});
   notices.sort((a,b)=>Number(b.urgent)-Number(a.urgent));
   alerts.replaceChildren(el('h2','','Alertas inteligentes'));
   if(!notices.length)alerts.append(el('p','obs-sub',values.some(v=>v===undefined)?'Algumas fontes estão indisponíveis.':'Nenhum alerta encontrado nas fontes consultadas.'));
   for(const x of notices.slice(0,6)){const row=el('div','obs-insight-row');row.append(el('strong','',x.title),el('span','obs-sub',x.reason),link('Conferir',x.url,'obs-secondary'));alerts.append(row);}
   if(notices.length>6)alerts.append(el('p','obs-sub','Mais '+(notices.length-6)+' alerta(s). Consulte as respectivas áreas do painel.'));
   if(values.some(v=>v===undefined))alerts.append(el('p','obs-sub','Parte das fontes está indisponível.'));
   daily.replaceChildren(el('h2','','Resumo diário'));
   if(!since)daily.append(el('p','obs-sub','Primeira visita registrada neste navegador. O resumo de novos envios aparecerá na próxima visita.'));
   else{
    const n=completedSince(pubs,since);
    daily.append(el('p','obs-sub','Desde '+new Date(since).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo'})+' (Brasília)'));
    daily.append(el('p','',n===null?'Registros de envio indisponíveis.':n+' envio(s) registrado(s) nas decisões consultadas.'));
   }
   if(traffic)daily.append(el('p','obs-sub','Contexto dos últimos 7 dias · '+traffic.total+' clique(s), '+traffic.unattributed+' sem atribuição.'));
   daily.append(link('Ver desempenho','/admin/marketing#desempenho','obs-secondary'));
  }).catch(()=>{fail(next);});
 }
 let searchDialog;
 function openSearch(){
  if(!searchDialog){
   const d=el('dialog','obs-search-dialog');searchDialog=d;
   const top=el('div','obs-dialog-top'),title=el('h2','','Buscar no painel');title.id='obs-search-title';
   d.setAttribute('aria-labelledby',title.id);
   const closeButton=el('button','obs-secondary','Fechar');closeButton.type='button';closeButton.onclick=()=>d.close();top.append(title,closeButton);
   const input=el('input','obs-search');input.type='search';input.placeholder='Produto, campanha ou área';input.setAttribute('aria-label','Buscar produto, campanha ou área');
   const status=el('p','obs-sub');status.setAttribute('role','status');
   const results=el('div','obs-search-results');d.append(top,input,status,results);document.body.append(d);
   let entries=[];
   const fixed=[['Hoje','/admin'],...Object.values(groups).flat().map(([name,url])=>[name,url]),
    ['Aprovações','/admin/aprovacoes'],['Publicações','/admin/publicacao#decisoes-publicacao'],['Campanhas','/admin/marketing#campanhas']];
   const renderResults=()=>{
    const q=normalize(input.value),words=q.split(/\s+/).filter(Boolean);
    const matches=entries.filter(x=>words.every(w=>normalize(x.title+' '+x.type).includes(w))).slice(0,15);
    results.replaceChildren(...matches.map(x=>{const a=link('',x.url,'obs-search-result');a.append(el('strong','',x.title),el('small','',x.type));return a;}));
    status.textContent=matches.length?'Selecione um resultado.':'Nenhum resultado encontrado.';
   };
   d._load=async()=>{
    entries=fixed.map(([title,url])=>({title,url,type:'Área do painel'}));renderResults();status.textContent='Carregando produtos e decisões…';
    const data=await Promise.allSettled([read('/admin/affiliate-link-guard'),read('/admin/marketing-data?days=30'),read('/admin/review-publication')]);
    if(data[0].status==='fulfilled')for(const x of [...(data[0].value.products||[]),...(data[0].value.shopee||[])])if(x.name)entries.push({title:x.name,type:'Link & afiliado',url:productUrl(x.name)});
    if(data[1].status==='fulfilled')for(const x of data[1].value.items||[])if(x.title||x.name)entries.push({title:x.title||x.name,type:'Campanha',url:'/admin/marketing?'+new URLSearchParams({campanha:x.id})+'#campanhas'});
    if(data[2].status==='fulfilled')for(const x of data[2].value.items||[])if(x.title&&/^[a-z0-9_-]{1,128}$/i.test(x.id||''))entries.push({title:x.title,type:'Decisão de publicação',url:'/admin/publicacao?'+new URLSearchParams({revisao:x.id})+'#decisoes-publicacao'});
    renderResults();if(data.some(r=>r.status==='rejected'))status.append(document.createTextNode(' Algumas fontes estão indisponíveis.'));
   };
   input.addEventListener('input',renderResults);
   d.addEventListener('click',e=>{if(e.target.closest('a'))d.close();});
   d._input=input;
  }
  if(!searchDialog.open){searchDialog.showModal();searchDialog._input.focus();searchDialog._load();}
 }
 document.addEventListener('keydown',e=>{if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'){e.preventDefault();openSearch();}});
 const safeUrl=(v,kind)=>{try{const u=new URL(v);if(u.protocol!=='https:'||u.username||u.password||u.port)return '';
  const host=u.hostname.toLowerCase();const allowed=kind==='sale'?['meli.la','shope.ee','s.shopee.com.br']:['mercadolivre.com.br','produto.mercadolivre.com.br','shopee.com.br'];
  return allowed.some(h=>host===h||host.endsWith('.'+h))?u.href:'';}catch{return '';}};
 function affiliates(){
  ws.append(heading('Links & Afiliados','Confira o vínculo e copie apenas links liberados.'));
  const tools=el('div','obs-tools');tools.append(link('Conferir ou registrar link','/admin/marketing?obsEditar=1#links-afiliado','obs-secondary'),
   link('Registrar link Shopee','/admin/marketing?obsEditar=1#links-shopee','obs-secondary'));ws.append(tools);
  const search=el('input','obs-search');search.type='search';search.value=new URLSearchParams(location.search).get('busca')||'';search.placeholder='Buscar produto ou campanha';search.setAttribute('aria-label','Buscar produto ou campanha');
  const status=el('p','obs-sub','Carregando links…'),list=el('div','obs-list');status.style.margin='16px 0';status.setAttribute('role','status');ws.append(search,status,list);
  let entries=[];
  const filter=()=>{const term=normalize(search.value);let count=0;
   for(const {node,text} of entries){node.hidden=!text.includes(term);if(!node.hidden)count++;}
   status.textContent=term?count+' de '+entries.length+' vínculo(s).':entries.length+' vínculo(s) no catálogo e nas campanhas.';
  };
  search.addEventListener('input',filter);
  get('/admin/affiliate-link-guard').then(d=>{
   if(!Array.isArray(d.products)||!Array.isArray(d.shopee))throw Error();
   const rows=[...d.products.map(x=>({...x,scope:'catalog'})),...d.shopee.map(x=>({...x,scope:'shopee'}))];
   entries=[];
   for(const x of rows){
    const c=el('article','obs-card'),i=el('div','obs-card-info'),meta=el('div','obs-meta');
    i.append(el('h3','',x.name||x.id));
    const price=el('span','','Preço a conferir · validade não confirmada');meta.append(price);
    const expired=Number.isSafeInteger(x.expiresAt)&&x.expiresAt<=Date.now();
    meta.append(badge(x.blocked?'Vínculo bloqueado':x.confirmed?'Vínculo conferido':expired?'Conferência vencida':'Conferência pendente',x.blocked?'error':x.confirmed?'ok':'warn'));
    if(x.confirmed&&Number.isSafeInteger(x.expiresAt))meta.append(el('span','obs-expiry','Válido até '+new Date(x.expiresAt).toLocaleDateString('pt-BR',{timeZone:'America/Sao_Paulo'})));
    i.append(meta);c.append(i);
    if(x.scope==='catalog'){
     const load=()=>get('/admin/offer-history?'+new URLSearchParams({product:x.id})).then(data=>{
      const h=data.history?.[0];
      if(Number.isSafeInteger(h?.amount)&&h.amount>0&&Number.isFinite(h.checked_at)){
       price.textContent=new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'}).format(h.amount/100)+' · registro de '+new Date(h.checked_at).toLocaleDateString('pt-BR');
      }
     }).catch(()=>{});
     if('IntersectionObserver' in window){
      const observer=new IntersectionObserver(entries=>{if(entries.some(e=>e.isIntersecting)){observer.disconnect();load();}});observer.observe(c);
     }else load();
    }
    const sale=safeUrl(x.link,'sale'),listing=safeUrl(x.listing,'listing');
    const edit=new URL('/admin/marketing',location.origin);edit.searchParams.set('obsEditar','1');edit.searchParams.set(x.scope==='shopee'?'campanha':'produto',x.id);edit.hash='links-afiliado';
    if(x.confirmed&&!x.blocked&&sale){
     const copy=el('button','obs-primary','Copiar link');copy.type='button';
     copy.onclick=async()=>{try{await navigator.clipboard.writeText(sale);copy.textContent='Copiado';}catch{copy.textContent='Não foi possível copiar';}};c.append(copy);
    }else c.append(link('Conferir vínculo',edit.pathname+edit.search+edit.hash));
    const details=el('details');details.append(el('summary','','Ver detalhes'));
    const r=el('div','obs-detail-row');
    if(sale){r.append(el('span','obs-sub',x.scope==='catalog'?'Link de venda (meli.la)':'Link de venda (Shopee)'),el('span','obs-sub',new URL(sale).hostname));}
    if(listing){const a=link('Anúncio direto (conferência) ↗',listing,'obs-secondary');a.target='_blank';a.rel='noopener noreferrer';r.append(a);}
    r.append(link('Abrir conferência',edit.pathname+edit.search+edit.hash,'obs-secondary'));details.append(r);c.append(details);list.append(c);
    entries.push({node:c,text:normalize([x.name,x.id,x.scope].join(' '))});
   }
   filter();
  }).catch(()=>fail(list));
 }
 function performance(){
  ws.append(heading('Desempenho','Cliques registrados por canal, dia e produto'));
  const periods=el('div','obs-periods');periods.setAttribute('role','group');periods.setAttribute('aria-label','Período');
  const report=el('div','obs-report');report.setAttribute('aria-live','polite');ws.append(periods,report);
  const format=n=>new Intl.NumberFormat('pt-BR').format(n);
  const chartBox=(title,note)=>{const box=el('section','obs-box obs-report-box');box.append(el('h2','',title),el('p','obs-sub',note));return box;};
  const track=(value,max,cls='')=>{const t=el('div','obs-chart-track '+cls),b=el('div','obs-chart-bar');
   t.setAttribute('aria-hidden','true');b.style.width=(100*value/Math.max(1,max))+'%';t.append(b);return t;};
  const dayLabel=day=>{const [y,m,d]=day.split('-');return d+'/'+m;};
  function renderReport(d,days){
   const total=Number(d.total),attributed=Number(d.attributed),unknown=Number(d.unattributed);
   const kpis=el('div','obs-report-kpis');
   for(const [label,n] of [['Cliques totais',total],['Com canal identificado',attributed],['Sem atribuição',unknown]]){
    const k=el('div','obs-report-kpi');k.append(el('span','',label),el('strong','',format(n)));kpis.append(k);
   }
   const channels=chartBox('Cliques por canal','Distribuição dos cliques com src registrado');
   const rows=[...d.channels].sort((a,b)=>b.clicks-a.clicks||trafficSources.indexOf(a.src)-trafficSources.indexOf(b.src));
   const max=Math.max(1,...rows.map(c=>c.clicks));
   if(!attributed)channels.append(el('p','obs-chart-note','Nenhum clique com canal identificado neste período.'));
   const channelList=el('div','obs-report-list');
   for(const c of rows){
    const r=el('div','obs-report-row'),label=el('div','obs-report-label');
    label.append(el('span','',trafficLabels[c.src]||c.src),el('small','',c.src));
    r.append(label,track(c.clicks,max),el('strong','obs-report-value',format(c.clicks)));channelList.append(r);
   }
   if(attributed)channels.append(channelList);
   else{
    const details=el('details','obs-chart-details');details.append(el('summary','','Ver canais disponíveis'),channelList);channels.append(details);
   }
   const split=chartBox('Atribuição','Proporção de cliques com e sem identificação de canal');
   const ratio=total?attributed/total:0,visual=el('div','obs-split');
   const ring=el('div','obs-ring');ring.setAttribute('aria-hidden','true');
   ring.style.background=total?'conic-gradient(var(--accent-gold) '+(ratio*100)+'%, var(--accent-copper) 0)':'#29282d';
   const center=el('div','obs-ring-center',total?new Intl.NumberFormat('pt-BR',{style:'percent',maximumFractionDigits:1}).format(ratio):'—');
   ring.append(center);visual.append(ring);
   const legend=el('div','obs-legend');
   for(const [label,n,cls] of [['Atribuídos',attributed,'gold'],['Sem atribuição',unknown,'copper']]){
    const l=el('div','obs-legend-row'),dot=el('i','obs-dot '+cls);dot.setAttribute('aria-hidden','true');
    l.append(dot,el('span','',label),el('strong','',format(n)));legend.append(l);
   }
   visual.append(legend);split.append(visual);
   const health=attributionHealth(d);
   if(health){const guide=el('details','obs-chart-details');guide.append(el('summary','','Como melhorar a atribuição'),el('p','obs-sub','Use src=ig_reels, src=ig_stories, src=whatsapp ou outro canal válido nos links internos de novas divulgações. Dados antigos sem origem permanecem sem atribuição.'),link('Abrir campanhas','/admin/marketing#campanhas','obs-secondary'));split.append(guide);}
   if(!total)split.append(el('p','obs-chart-note','Sem cliques registrados neste período.'));
   const grid=el('div','obs-report-grid');grid.append(channels,split);
   const trend=chartBox('Evolução diária','Cliques por dia em horário de Brasília');
   const ranking=chartBox('Produtos mais clicados','Até 8 produtos com mais cliques no período');
   if(d.charts?.status==='available'){
    const daily=new Map(d.charts.daily.map(x=>[x.day,x]));
    const dateAt=m=>new Date(m*60000-10800000).toISOString().slice(0,10);
    const first=Date.parse(dateAt(d.start)+'T00:00:00Z'),last=Date.parse(dateAt(d.end)+'T00:00:00Z');
    const points=[];
    for(let t=first;t<=last;t+=86400000){
     const day=new Date(t).toISOString().slice(0,10);points.push(daily.get(day)||{day,clicks:0,attributed:0,unattributed:0});
    }
    const peak=Math.max(1,...points.map(p=>p.clicks));
    trend.append(el('p','obs-chart-scale',points.some(p=>p.clicks)?'Pico diário · '+format(peak)+' cliques':'Nenhum clique neste período.'));
    const bars=el('div','obs-daily-bars');bars.setAttribute('aria-hidden','true');
    for(const p of points){
     const col=el('div','obs-day-col'),bar=el('div','obs-day-bar');bar.style.height=(100*p.clicks/peak)+'%';
     col.title=dayLabel(p.day)+' · '+format(p.clicks)+' cliques';col.append(bar);bars.append(col);
    }
    trend.append(bars);
    const axis=el('div','obs-axis');for(const i of [...new Set([0,Math.floor((points.length-1)/2),points.length-1])])if(points[i])axis.append(el('span','',dayLabel(points[i].day)));
    trend.append(axis);
    const detail=el('details','obs-chart-details');detail.append(el('summary','','Dados diários'));
    const table=el('table','obs-data-table'),head=el('thead'),hr=el('tr');
    for(const label of ['Dia','Cliques','Atribuídos','Sem atribuição']){const th=el('th','',label);th.scope='col';hr.append(th);}head.append(hr);
    const body=el('tbody');for(const p of points){const row=el('tr');for(const v of [dayLabel(p.day),format(p.clicks),format(p.attributed),format(p.unattributed)])row.append(el('td','',v));body.append(row);}
    table.append(head,body);detail.append(table);trend.append(detail);
    const names=new Map((d.products||[]).map(p=>[p.id,p.name]));
    const products=d.charts.products.filter(p=>names.has(p.id)).slice(0,8),pmax=Math.max(1,...products.map(p=>p.clicks));
    const list=el('div','obs-report-list');
    for(const p of products){const r=el('div','obs-report-row');r.append(el('span','obs-product-label',names.get(p.id)),track(p.clicks,pmax),el('strong','obs-report-value',format(p.clicks)));list.append(r);}
    ranking.append(products.length?list:el('p','obs-chart-note','Nenhum clique de produto identificado no catálogo.'));
   }else{
    trend.append(el('p','obs-chart-note','Evolução diária indisponível.'));
    ranking.append(el('p','obs-chart-note','Ranking indisponível.'));
   }
   report.replaceChildren(...(attributed?[kpis,grid,trend,ranking]:[kpis,trend,ranking,grid]));
  }
  let request=0;
  function load(days){
   const id=++request;
   for(const b of periods.children)b.setAttribute('aria-pressed',String(Number(b.dataset.days)===days));
   report.replaceChildren(el('p','obs-sub','Carregando métricas…'));
   get('/admin/traffic?sources='+days+'&charts=1').then(d=>{
   if(id!==request)return;
   if(d.status!=='available'||!Array.isArray(d.channels))throw Error();
   renderReport(d,days);
  }).catch(()=>{if(id===request)fail(report);});
  }
  for(const days of [7,30]){const b=el('button','obs-secondary',days+' dias');b.type='button';b.dataset.days=days;b.onclick=()=>load(days);periods.append(b);}
  load(7);
 }
 function history(){
  ws.append(heading('Histórico','Consultas e registros da operação'));
  const l=el('div','obs-list');
  for(const [title,desc,url] of [['Publicações','Envios registrados e decisões','/admin/publicacao#historico-publicacao'],['Preços','Conferências anteriores','/admin/ofertas#historico-precos'],['Automações','Execuções e resultados','/admin/automacoes#execucoes']])l.append(card(title,desc,'Abrir histórico',url));
  ws.append(l);
 }
 async function surface(path){
  const pane=el('div','obs-surface');ws.append(pane);
  pane.append(el('p','obs-sub','Carregando prévia…'));
  const u=new URL(path,location.origin);
  for(const [k,v] of new URLSearchParams(location.search))if(!['surfaceAnchor','__surface'].includes(k))u.searchParams.append(k,v);
  u.searchParams.set('__surface','1');
  const anchor=new URLSearchParams(location.search).get('surfaceAnchor');
  try{
   const response=await fetch(u,{credentials:'same-origin',cache:'no-store'});
   if(!response.ok)throw Error();
   const doc=new DOMParser().parseFromString(await response.text(),'text/html'),body=doc.querySelector('main');
   if(!body)throw Error();
   for(const n of body.querySelectorAll('script,link,style,nav.panel-guide'))n.remove();
   if(!pane.isConnected)return;
   pane.replaceChildren(...Array.from(body.childNodes,n=>document.importNode(n,true)));
   const resources=path.endsWith('vitrine-criativos')?['creative-showcase.css','creative-showcase.js']:
    path.endsWith('previews-redes')?['social-browser.css','social-browser.js']:['instagram-feed-preview.css','instagram-one-click-ui.js'];
   const css=resources[0];
   if(!document.querySelector('link[href="/assets/'+css+'"]')){
    const l=el('link');l.rel='stylesheet';l.href='/assets/'+css;document.head.append(l);
   }
   await import('./'+resources[1]+'?obs='+Date.now());
   if(anchor)document.getElementById(anchor)?.scrollIntoView();
  }catch{
   if(pane.isConnected){u.searchParams.delete('__surface');pane.replaceChildren(el('p','obs-error','Não foi possível carregar a prévia integrada.'),link('Abrir prévia original',u.pathname+u.search+'&__surface=1','obs-secondary'));}
  }
 }
 function render(){
  for(const a of document.querySelectorAll('.obs-navlink,.obs-mobile a')){
   if(matches(a.getAttribute('href')))a.setAttribute('aria-current','page');else a.removeAttribute('aria-current');
  }
  const activeGroup=groupForLocation();
  for(const b of mobile.querySelectorAll('button')){
   const active=b.dataset.group===activeGroup;b.classList.toggle('is-active',active);
   b.setAttribute('aria-label',b.dataset.group+(active?', grupo atual':''));
  }
  close();const p=location.pathname.replace(/\/$/,'');const hash=location.hash;const key=p+hash+location.search;
  if(key===mounted)return;mounted=key;ws.replaceChildren();ws.remove();document.body.classList.remove('obs-focus');
  let fn;
  if(p==='/admin'&&!hash)fn=home;
  if(p==='/admin/marketing'&&!new URLSearchParams(location.search).has('obsEditar')){
   if(hash==='#links-afiliado')fn=affiliates;
   if(hash==='#desempenho')fn=performance;
   if(hash==='#historico-dados')fn=history;
  }
  const surfaces={'#previa-vitrine':'/admin/vitrine-criativos','#previa-redes':'/admin/previews-redes','#previa-instagram':'/admin/instagram-feed-preview'};
  if(['/admin/criativos','/admin/publicacao'].includes(p)&&surfaces[hash])fn=()=>surface(surfaces[hash]);
  if(fn){document.body.classList.add('obs-focus');main.prepend(ws);fn();}
  else if(new URLSearchParams(location.search).has('obsEditar')){
   const back=link('← Voltar a Links & Afiliados','/admin/marketing#links-afiliado','obs-secondary');back.style.marginBottom='16px';ws.append(back);main.prepend(ws);
  }
 }
 render();window.addEventListener('hashchange',render);
}
