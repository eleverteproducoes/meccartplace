import {trafficSources,trafficLabels} from './traffic-source.js';
import {normalize,attributionHealth,prioritize} from './obsidian-insights-model.js';
import {renderCommercial} from './command-center-metrics-ui.js';
import {adminModules,PANEL_PREVIEW,panelLabel} from './panel-navigation-model.js';

const root=document.documentElement;
if(location.origin===PANEL_PREVIEW&&root.classList.contains('obs-theme')&&!root.classList.contains('obs-embedded')) start();

function start(){
 const main=document.querySelector('body>main');
 if(!main)return;
 // One registry for desktop, Android and global search. The existing page/anchor
 // modules remain authoritative; no endpoint or permission changes.
 const daily=[
  ['Hoje','/admin','home'],
  ['Aprovações','/admin/aprovacoes','check'],
  ['Publicação','/admin/publicacao','send']
 ];
 const groups={
  'Loja e ofertas':[['Produtos','/admin/editor#catalogo','box'],['Ofertas e comparador','/admin/ofertas','tag'],['Links & Afiliados','/admin/marketing#links-afiliado','link'],['Parceiros e estoque','/admin/parceiros','store'],['Vitrine & SEO','/admin/editor#conteudo','store'],['Radar de Mercado','/admin/mercado-radar','compass'],['Recomendações','/admin/recomendacoes','spark']],
  'Conteúdo':[['Estúdio da Maya','/admin/criativos','image'],['Campanhas','/admin/marketing#campanhas','send'],['Redes e conexões','/admin/conexoes','share'],['Prévia de Stories e Reels','/admin/criativos#previa-vitrine','play']],
  'Resultados':[['Desempenho','/admin/marketing#desempenho','chart'],['Histórico','/admin/marketing#historico-dados','history'],['Métricas das redes','/admin/conexoes#metricas-redes','chart'],['Inteligência','/admin/inteligencia','activity']],
  'Equipe e IA':[['Equipe de IA','/admin/equipe','spark'],['Laboratório multiagente','/admin/equipe#multiagent-pilot','spark'],['Conselho','/admin/sala','message'],['Revisões detalhadas','/admin/revisoes','check'],['Radares dos Agentes','/admin/radares-agentes','compass'],['Bases dos Agentes','/admin/bases-agentes','box']],
  'Financeiro':[['Receitas e despesas','/admin/financeiro','wallet'],['Conciliação de afiliados','/admin/marketing#conciliacao','link']],
  'Sistema':[['Saúde da coleta','/admin/infraestrutura#diagnostico-ofertas','activity'],['Consumo Gemini','/admin/infraestrutura#consumo-gemini','spark'],['Auditoria ERP / V4','/admin/erp','shield'],['Automações','/admin/automacoes','bolt'],['Segurança e backups','/admin/seguranca','shield'],['Identidade visual','/admin/editor#marca','image'],['Biblioteca de mídias','/admin/editor#midias','image'],['Aparência do painel','/admin/editor#painel','settings'],['Aplicativo do painel','/admin/aplicativo','box'],['Infraestrutura','/admin/infraestrutura#servicos','settings']]
 };
 const groupIcons={'Loja e ofertas':'store','Conteúdo':'image','Resultados':'chart','Equipe e IA':'spark','Financeiro':'wallet','Sistema':'settings'};
 const extra=[['Integrações','/admin/conexoes#canais','share'],['Fila de Hoje e preços','/admin/aprovacoes?aba=erp#fila-hoje','check'],['Decisões de preço','/admin/aprovacoes?aba=erp#erp-decisions-tab','check'],['Prévia de redes','/admin/publicacao#previa-redes','play'],['Prévia do Instagram','/admin/publicacao#previa-instagram','play']];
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
  check:'M12 2l10 10-10 10L2 12z M8 12l3 3 5-6',
  send:'M4 20L20 4 M8 4h12v12',
  tag:'M3 3h9l9 9-9 9-9-9z M7.5 7.5h.01',
  compass:'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20z M16 8l-2 6-6 2 2-6z',
  image:'M3 4h18v16H3z M3 17l5-5 4 4 3-3 6 7 M10 8h.01',
  play:'M7 4l14 8-14 8z',
  share:'M18 5h.01 M6 12h.01 M18 19h.01 M6 12l12-7 M6 12l12 7',
  wallet:'M3 6h18v13H3z M15 11h6v5h-6z M3 6l15-3v3',
  bolt:'M13 2L4 14h7l-1 8 10-12h-7z',
  message:'M3 3h18v13H8l-5 5z',
  moon:'M20 14A9 9 0 0 1 10 4a9 9 0 1 0 10 10z',
  search:'M10 3a7 7 0 1 0 0 14 7 7 0 0 0 0-14 M15 15l6 6',
  more:'M4 12h.1 M12 12h.1 M20 12h.1'
 };
 const icon=k=>'<svg class="obs-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="'+(paths[k]||paths.more)+'"/></svg>';
 const el=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n;};
 const pathname=()=>location.pathname.replace(/\/$/,'')||'/';
 const dailyGroup='Operação diária';
 const allEntries=[...daily.map(row=>({row,group:dailyGroup})),...Object.entries(groups).flatMap(([group,rows])=>rows.map(row=>({row,group}))),...extra.map(row=>({row,group:row[0]==='Integrações'?'Sistema':dailyGroup}))];
 function routeMatches(url,exactHash=true){
  const u=new URL(url,location.origin);
  return pathname()===u.pathname&&(!exactHash||u.hash===location.hash);
 }
 // Resolve exact route and anchor, then the owner of a nested anchor. A single
 // desktop link is active even when filters/query parameters change.
 function activeEntry(){
  const p=pathname(),hash=location.hash;
  const exact=allEntries.find(({row})=>routeMatches(row[1]));
  if(exact)return exact;
  if(p==='/admin/aprovacoes')return allEntries[1];
  if(p==='/admin/publicacao')return allEntries[2];
  if(p==='/admin/revisoes')return allEntries.find(x=>x.row[1]===p);
  const target=hash&&document.getElementById(hash.slice(1));
  const nested=target&&allEntries.find(({row})=>{
   const u=new URL(row[1],location.origin),section=u.hash&&document.getElementById(u.hash.slice(1));
   return u.pathname===p&&section&&section.contains(target);
  });
  if(nested)return nested;
  if(p==='/admin/marketing'){
   const fallback=hash==='#links-shopee'?'/admin/marketing#links-afiliado':'/admin/marketing#campanhas';
   return allEntries.find(x=>x.row[1]===fallback);
  }
  if(p==='/admin/editor'){
   const h=['#marca','#midias','#painel'].includes(hash)?hash:hash==='#seo'||hash==='#aparencia'||hash==='#versoes'?'#conteudo':'#catalogo';
   return allEntries.find(x=>x.row[1]===p+h);
  }
  if(p==='/admin/conexoes'&&hash==='#canais')return {row:['Integrações','/admin/conexoes#canais','share'],group:'Sistema'};
  if(p==='/admin/infraestrutura')return allEntries.find(x=>x.row[1]==='/admin/infraestrutura#servicos');
  return allEntries.find(({row})=>routeMatches(row[1],false));
 }
 // Legacy detail pages remain directly accessible and searchable. Only the
 // existing presentation aliases redirect; preserve all queries and hashes.
 function primaryEntry(){
  const entry=activeEntry();if(!entry)return null;
  const p=pathname();
  if(p==='/admin/aprovacoes')return allEntries[1];
  if(p==='/admin/publicacao')return allEntries[2];
  return entry;
 }
 const navLink=(label,url,key,{mobile=false}={})=>{
  const a=el('a',mobile?'obs-mobile-link':'obs-navlink');a.href=url;a.innerHTML=icon(key);a.append(el('span','obs-link-label',label));return a;
 };
 const searchButton=()=>{const b=el('button','obs-search-trigger');b.type='button';b.innerHTML=icon('search');
  b.append(el('span','obs-search-text','Buscar módulos'),el('kbd','','Ctrl K'));b.onclick=()=>openSearch(b);
  b.setAttribute('aria-label','Buscar no painel (Ctrl ou Command + K)');b.setAttribute('aria-haspopup','dialog');return b;};
 const brand=el('a','obs-brand');brand.href='/admin';
 const logo=el('span','obs-logo');logo.innerHTML='<svg width="35" height="35" viewBox="0 0 44 44" aria-hidden="true"><rect width="44" height="44" rx="13" fill="none"/><path fill="#efd195" d="M22 9a13 13 0 1 0 0 26A15 15 0 0 1 22 9"/><path fill="#e0e8f7" d="M35 9a13 13 0 1 0 0 26A15 15 0 0 1 35 9"/></svg>';
 const brandText=el('span','obs-brand-text');brandText.append(el('strong','','MECCARTPLACE'),el('small','','Central de gestão'));brand.append(logo,brandText);
 const side=el('aside','obs-sidebar');side.setAttribute('aria-label','Menu administrativo');side.append(brand);
 const nav=el('nav','obs-nav');nav.setAttribute('aria-label','Administração');side.append(nav);
 const homeNav=el('div','obs-group obs-daily');
 homeNav.append(el('p','obs-group-label','Operação diária'));
 for(const row of daily)homeNav.append(navLink(...row));nav.append(homeNav);
 function makeGroups(container,names){
  for(const group of names){
   const d=el('details','obs-system obs-group');d.dataset.obsGroup=group;
   const summary=el('summary');summary.innerHTML=icon(groupIcons[group]);
   summary.append(el('span','obs-link-label',group),el('span','obs-chevron','⌄'));d.append(summary);
   const children=el('div','obs-subnav');for(const row of groups[group])children.append(navLink(...row));d.append(children);
   container.append(d);
  }
 }
 const manage=el('div','obs-nav-cluster');manage.append(el('p','obs-group-label','Áreas de gestão'));
 makeGroups(manage,['Loja e ofertas','Conteúdo','Resultados','Equipe e IA','Financeiro']);nav.append(manage);
 const settings=el('div','obs-nav-cluster');settings.append(el('p','obs-group-label','Configuração'));
 makeGroups(settings,['Sistema']);settings.append(navLink('Integrações','/admin/conexoes#canais','share'));nav.append(settings);
 // The existing admin-theme runtime owns persistence, system preference and
 // updates. Reuse its bound select rather than maintaining a second theme state.
 const themeControls=[];
 function themeControl(){
  const label=el('label','obs-theme-control');
  const text=el('span');text.innerHTML=icon('moon');text.append(el('span','','Tema'));label.append(text);
  const select=el('select');select.setAttribute('aria-label','Tema do painel');
  for(const [value,name] of [['dark','Escuro'],['light','Claro'],['system','Sistema']]){
   const option=el('option','',name);option.value=value;select.append(option);
  }
  const original=document.getElementById('control-theme');
  const sync=()=>{const stored=original?.value,mode=root.dataset.bsTheme||'dark';select.value=['dark','light','system'].includes(stored)?stored:mode;};
  sync();themeControls.push(sync);select.addEventListener('change',()=>{
   if(original){original.value=select.value;original.dispatchEvent(new Event('change',{bubbles:true}));}
   else{
    try{localStorage.setItem('meccartplace:control-theme:v1',select.value);}catch{}
    root.dataset.bsTheme=select.value==='system'?(matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light'):select.value;
   }
   for(const refresh of themeControls)refresh();
  });
  label.append(select);return label;
 }
 document.addEventListener('DOMContentLoaded',()=>themeControls.forEach(sync=>sync()),{once:true});
 document.addEventListener('control-theme-change',()=>themeControls.forEach(sync=>sync()));
 const foot=el('div','obs-sidebar-footer');
 foot.append(themeControl(),navLink('Vitrine','/','send'),navLink('Sair','/admin/logout','shield'));
 side.append(foot);
 const topbar=el('header','obs-topbar');
 const crumb=el('nav','obs-crumb');crumb.setAttribute('aria-label','Localização');
 const crumbHome=el('a','','Painel');crumbHome.href='/admin';
 const crumbCurrent=el('strong','','Hoje');crumbCurrent.setAttribute('aria-current','page');crumb.append(crumbHome,el('span','','/'),crumbCurrent);
 const topActions=el('div','obs-top-actions'),envBadge=el('span','obs-env-badge','Preview');envBadge.setAttribute('aria-label','Ambiente Preview de testes');
 topActions.append(envBadge,searchButton());topbar.append(crumb,topActions);
 const mobile=el('nav','obs-mobile');mobile.setAttribute('aria-label','Navegação móvel');
 const pop=el('section','obs-popover');pop.id='obs-mobile-menu';pop.hidden=true;pop.setAttribute('aria-label','Mais áreas de gestão');
 const more=el('button','obs-mobile-more');more.type='button';more.innerHTML=icon('more');more.append(el('span','','Mais'));more.setAttribute('aria-expanded','false');more.setAttribute('aria-controls',pop.id);
 const close=({restore=false}={})=>{pop.hidden=true;more.setAttribute('aria-expanded','false');if(restore)more.focus({preventScroll:true});};
 function openMore(){
  if(!pop.hidden){close();return;}pop.hidden=false;more.setAttribute('aria-expanded','true');
  const active=primaryEntry()?.group;for(const d of pop.querySelectorAll('details'))d.open=d.dataset.obsGroup===active;
  pop.querySelector('button')?.focus({preventScroll:true});
 }
 const popHeader=el('div','obs-popover-head');popHeader.append(el('strong','','Áreas de gestão'));
 const popClose=el('button','obs-secondary','Fechar');popClose.type='button';popClose.onclick=()=>close({restore:true});popHeader.append(popClose);
 pop.append(popHeader);makeGroups(pop,Object.keys(groups));pop.append(navLink('Integrações','/admin/conexoes#canais','share'),themeControl(),navLink('Vitrine','/','send'),navLink('Sair','/admin/logout','shield'));
 more.onclick=openMore;
 for(const [label,url,key] of [['Hoje','/admin','home'],['Aprovar','/admin/aprovacoes','check'],['Publicar','/admin/publicacao','send'],['Resultados','/admin/marketing#desempenho','chart']])mobile.append(navLink(label,url,key,{mobile:true}));
 mobile.append(more);
 document.addEventListener('click',e=>{if(!pop.hidden&&!pop.contains(e.target)&&!mobile.contains(e.target))close();});
 pop.addEventListener('click',e=>{if(e.target.closest('a'))close();});
 document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!pop.hidden){e.preventDefault();close({restore:true});}});
 matchMedia('(max-width:760px)').addEventListener('change',()=>close());
 document.body.append(side,mobile,pop);main.before(topbar);
 // Do not hide the previous navigation until the replacement is mounted.
 // Existing menu and its controls are the fallback on module failure.
 const ws=el('section','obs-workspace');
 let mounted='';
 const heading=(title,subtitle)=>{const h=el('header','obs-heading'),t=el('div');t.append(el('p','obs-eyebrow','MECCARTPLACE · CENTRO DE COMANDO'),el('h1','',title),el('p','obs-sub',subtitle));h.append(t);return h;};
 const link=(txt,url,cls='obs-primary')=>{const a=el('a',cls,txt);a.href=url;return a;};
 const get=async url=>{const r=await fetch(url,{credentials:'same-origin',cache:'no-store',headers:{Accept:'application/json'}});if(!r.ok)throw Error('Dados indisponíveis');return r.json();};
 const badge=(txt,tone)=>el('span','obs-badge '+tone,txt);
 const fail=n=>n.replaceChildren(el('p','obs-error','Dados indisponíveis. Atualize a página para tentar novamente.'));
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
 const productUrl=name=>'/admin/marketing?'+new URLSearchParams({busca:name||''})+'#links-afiliado';
 function home(){
  ws.append(heading('O que importa hoje.','Decida rápido. Tudo que precisa da sua atenção, em um lugar.'));
  const counts=el('div','obs-counts'),labels=['Coletas críticas','Itens na fila consultada','Materiais aptos à conferência final'];
  const descriptions=['Falha, sem conferência ou >24h','Inclui ocorrências e bloqueios','Liberação revalidada no envio'];
  const urls=['/admin/aprovacoes?aba=erp#fila-hoje','/admin/aprovacoes','/admin/publicacao#decisoes-publicacao'];
  const keys=['criticalPrices','reviewItems','publications'];
  const tiles=labels.map((label,i)=>{const a=link('',urls[i],'obs-count'),n=el('strong','','—'),note=el('small','obs-count-note',descriptions[i]);const title=el('div','obs-count-title');title.innerHTML=icon(['tag','check','send'][i]);title.append(el('span','',label));a.append(title,n,note);counts.append(a);return {n,note};});
  const commercial=el('section','obs-commercial');commercial.setAttribute('aria-label','Resultados comerciais');
  const next=el('section','obs-next'),other=el('div','obs-list'),alerts=el('section','obs-box obs-insights-box'),daily=el('section','obs-box obs-insights-box');
  next.append(el('p','obs-sub','Carregando prioridades…'));const queueBox=el('section','obs-queue-box');const qHead=el('header','obs-queue-head');const qTitle=el('div');qTitle.append(el('h2','','Fila de Hoje'),el('p','obs-sub','As decisões que desbloqueiam a operação.'));qHead.append(qTitle,link('Ver aprovações ↗','/admin/aprovacoes','obs-text-link'));queueBox.append(qHead,next,el('h3','obs-section-title','Outras ações do dia'),other);
  const homeGrid=el('div','obs-home-grid'),aside=el('div','obs-home-side');aside.append(alerts,daily);homeGrid.append(queueBox,aside);
  ws.append(counts,homeGrid,commercial);
  const metricUrl='/admin/command-center-metrics',queueUrl='/admin/command-center-queue';
  function metrics(refresh=false){
   if(refresh)cache.delete(metricUrl);
   renderCommercial(commercial,null,{refresh:()=>metrics(true),icon,loading:true});
   read(metricUrl).then(d=>renderCommercial(commercial,d,{refresh:()=>metrics(true),icon})).catch(()=>renderCommercial(commercial,null,{refresh:()=>metrics(true),icon}));
  }
  metrics();
  const internal=(url)=>typeof url==='string'&&url.startsWith('/admin/')&&!url.includes('\\')&&!url.includes('//');
  function queue(refresh=false){
   if(refresh)cache.delete(queueUrl);
   read(queueUrl).then(d=>{
    if(d?.version!==1||!d.counts||!Array.isArray(d.tasks)||!Array.isArray(d.alerts)||typeof d.partial!=='boolean')throw Error();
    const partial=d.partial;
    for(const [i,key] of keys.entries()){
     const c=d.counts[key];
     tiles[i].n.textContent=c?.state==='available'&&Number.isSafeInteger(c.value)&&c.value>=0?String(c.value):'—';
     tiles[i].note.textContent=typeof c?.note==='string'&&c.note?c.note:descriptions[i];
    }
    const ordered=prioritize(d.tasks.filter(x=>Number.isSafeInteger(x.rank)&&typeof x.title==='string'&&typeof x.meta==='string'&&internal(x.url)));
    let cursor=0;
    function renderQueue(){
     next.replaceChildren(el('p','obs-eyebrow','Próxima ação'));
     if(ordered.length){
      const x=ordered[cursor],body=el('div','obs-next-body'),content=el('div');
      content.append(el('h2','',x.title),el('p','obs-sub',x.meta));
      const actions=el('div','obs-next-actions');
      actions.append(link('Abrir ação ↗',x.url));
      if(ordered.length>1){
       const skip=el('button','obs-text-link','Pular por agora');skip.type='button';skip.onclick=()=>{cursor=(cursor+1)%ordered.length;renderQueue();next.querySelector('button')?.focus({preventScroll:true});};actions.append(skip);
      }
      body.append(content,actions);next.append(body);
     }else next.append(el('p','obs-sub',partial?'Algumas fontes estão indisponíveis.':'Nenhuma pendência encontrada nas fontes consultadas.'));
     const others=ordered.filter((_,i)=>i!==cursor);
     other.replaceChildren(...others.slice(0,5).map(x=>card(x.title,x.meta,'Abrir ação',x.url)));
     if(!other.children.length)other.append(el('p','obs-sub',partial?'Não foi possível confirmar outras ações.':'Nenhuma outra ação encontrada nas fontes consultadas.'));
     if(others.length>5)other.append(link('Ver aprovações','/admin/aprovacoes','obs-secondary'));
    }
    renderQueue();
    const notices=d.alerts.filter(x=>typeof x.title==='string'&&typeof x.reason==='string'&&internal(x.url));
    alerts.replaceChildren(el('h2','','Alertas inteligentes'));
    if(!notices.length)alerts.append(el('p','obs-sub',partial?'Algumas fontes estão indisponíveis.':'Nenhum alerta adicional encontrado nas fontes consultadas.'));
    for(const x of notices.slice(0,6)){const row=el('div','obs-insight-row');row.append(el('strong','',x.title),el('span','obs-sub',x.reason),link('Conferir',x.url,'obs-secondary'));alerts.append(row);}
    daily.replaceChildren(el('h2','','Resumo da consulta'));
    if(Number.isSafeInteger(d.observedAt)&&d.observedAt>0&&d.observedAt<=8640000000000000)daily.append(el('p','obs-sub','Consulta em '+new Date(d.observedAt).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo'})+' · Brasília'));
    if(partial)daily.append(el('p','obs-sub','Fontes parcialmente disponíveis. O resumo não garante liberação ou ausência de pendências.'));
    for(const note of Array.isArray(d.notes)?d.notes.filter(n=>typeof n==='string').slice(0,8):[])daily.append(el('p','obs-sub',note));
    if(d.outsideReviews){const count=d.outsideReviews.state==='available'&&Number.isSafeInteger(d.outsideReviews.value)?' ('+d.outsideReviews.value+')':'';daily.append(link('Fora da vitrine'+count,'/admin/aprovacoes?vitrine=outside#approval-overview','obs-secondary'));}
    const reload=el('button','obs-secondary','Atualizar fila');reload.type='button';reload.onclick=()=>{reload.disabled=true;queue(true);};daily.append(reload);
   }).catch(()=>{
    for(const [i,t] of tiles.entries()){t.n.textContent='—';t.note.textContent=descriptions[i]+' · indisponível';}
    fail(next);other.replaceChildren(el('p','obs-sub','Não foi possível confirmar outras ações.'));alerts.replaceChildren(el('h2','','Alertas inteligentes'),el('p','obs-sub','Fontes indisponíveis.'));
    const retry=el('button','obs-secondary','Atualizar fila');retry.type='button';retry.onclick=()=>{retry.disabled=true;queue(true);};daily.replaceChildren(el('h2','','Resumo da consulta'),retry);
   });
  }
  queue();
 }
 let searchDialog,searchOpenedBy;
 const staticSearch=()=>{
  const entries=new Map();
  const add=(title,url,type,keywords='')=>{
   if(!entries.has(url))entries.set(url,{title,url,type,keywords});
  };
  for(const {row,group} of allEntries)add(row[0],row[1],group);
  // Discover all existing module tabs, including advanced tools. Their original
  // hrefs stay canonical and do not depend on API responses for discoverability.
  for(const [route,m] of Object.entries(adminModules)){
   add(m.title,route,'Área do painel',m.summary);
   for(const [id,title] of m.tabs||[])add(title,route+'#'+id,m.title,route);
  }
  for(const a of document.querySelectorAll('#admin-navigation a[href^="/admin"]')){
   const href=a.getAttribute('href');if(href==='/admin/logout')continue;
   add(a.textContent.trim(),href,'Área do painel');
  }
  for(const a of document.getElementById('mc-operation-links')?.content.querySelectorAll('[data-op-url]')||[]){
   add(a.textContent.trim(),a.dataset.opUrl,a.dataset.taskArea||'Operação');
  }
  const aliases={
   '/admin/equipe#multiagent-pilot':'orquestrador modelos GPT Qwen Muse Claude agentes IA',
   '/admin/publicacao':'publicar postar agendar liberar conteúdo', '/admin/marketing#desempenho':'tráfego cliques canais visualizações métricas analytics',
   '/admin/editor#catalogo':'catálogo produto SKU', '/admin/aprovacoes?aba=erp#fila-hoje':'cotação preços revisar fila',
   '/admin/marketing#links-afiliado':'vínculos link Mercado Livre Shopee afiliados',
   '/admin/conexoes#canais':'integrações oauth meta instagram facebook conexões',
   '/admin/financeiro':'comissões receita despesas rentabilidade dinheiro'
  };
  return [...entries.values()].map(x=>({...x,keywords:[x.keywords,aliases[x.url]].filter(Boolean).join(' ')}));
 };
 function openSearch(opener){
  if(!searchDialog){
   const d=el('dialog','obs-search-dialog');searchDialog=d;
   const top=el('div','obs-dialog-top'),title=el('h2','','Buscar no painel');title.id='obs-search-title';
   d.setAttribute('aria-labelledby',title.id);
   const closeButton=el('button','obs-secondary','Fechar');closeButton.type='button';closeButton.onclick=()=>d.close();top.append(title,closeButton);
   const input=el('input','obs-search');input.type='search';input.placeholder='Produto, campanha ou área';input.setAttribute('aria-label','Buscar produto, campanha ou área');
   const status=el('p','obs-sub');status.setAttribute('role','status');
   const results=el('div','obs-search-results');d.append(top,input,status,results);document.body.append(d);
   let entries=[],partial=false,pending=false,sequence=0;
   const renderResults=()=>{
    const q=panelLabel(input.value),words=q.split(/\s+/).filter(Boolean);
    const matches=entries.filter(x=>words.every(w=>panelLabel(x.title+' '+x.type+' '+x.url+' '+(x.keywords||'')).includes(w)));
    const rank=x=>panelLabel(x.title)===q?0:panelLabel(x.title).startsWith(q)?1:panelLabel(x.title).includes(q)?2:3;
    if(q)matches.sort((a,b)=>rank(a)-rank(b));
    results.replaceChildren(...matches.map(x=>{const a=link('',x.url,'obs-search-result');a.append(el('strong','',x.title),el('small','',x.type));return a;}));
    status.textContent=matches.length?matches.length+' resultado(s).':'Nenhum resultado encontrado.';
    if(pending)status.append(document.createTextNode(' Consultando produtos e decisões…'));
    else if(partial)status.append(document.createTextNode(' Algumas fontes estão indisponíveis; atalhos continuam disponíveis.'));
   };
   d._load=async()=>{
    const seq=++sequence;entries=staticSearch();partial=false;pending=true;renderResults();
    if(pathname()==='/admin'&&!location.hash){pending=false;renderResults();status.append(document.createTextNode(' Para buscar registros, abra a área correspondente.'));return;}
    const data=await Promise.allSettled([read('/admin/affiliate-link-guard'),read('/admin/marketing-data?days=30'),read('/admin/review-publication')]);
    if(seq!==sequence)return;
    if(data[0].status==='fulfilled')for(const x of [...(Array.isArray(data[0].value?.products)?data[0].value.products:[]),...(Array.isArray(data[0].value?.shopee)?data[0].value.shopee:[])])if(x.name)entries.push({title:x.name,type:'Link & afiliado',url:productUrl(x.name)});
    if(data[1].status==='fulfilled')for(const x of Array.isArray(data[1].value?.items)?data[1].value.items:[])if((x.title||x.name)&&/^[a-z0-9_-]{1,128}$/i.test(x.id||''))entries.push({title:x.title||x.name,type:'Campanha',url:'/admin/marketing?'+new URLSearchParams({campanha:x.id})+'#campanhas'});
    if(data[2].status==='fulfilled')for(const x of Array.isArray(data[2].value?.items)?data[2].value.items:[])if(x.title&&/^[a-z0-9_-]{1,128}$/i.test(x.id||''))entries.push({title:x.title,type:'Decisão de publicação',url:'/admin/publicacao?'+new URLSearchParams({revisao:x.id})+'#decisoes-publicacao'});
    const seen=new Set();entries=entries.filter(x=>{const key=x.title+'|'+x.url;if(seen.has(key))return false;seen.add(key);return true;});
    partial=data.some(r=>r.status==='rejected'||['unavailable','migration_pending','inconsistent'].includes(r.value?.status));pending=false;renderResults();
   };
   input.addEventListener('input',renderResults);
   d.addEventListener('click',e=>{if(e.target.closest('a'))d.close();});
   d.addEventListener('close',()=>searchOpenedBy?.focus({preventScroll:true}));
   d.addEventListener('keydown',e=>{
    const items=[input,...results.querySelectorAll('a')],i=items.indexOf(e.target);
    if(i<0)return;
    if(e.key==='Enter'&&i===0){e.preventDefault();items[1]?.click();}
    if(['ArrowUp','ArrowDown'].includes(e.key)){e.preventDefault();items[(i+items.length+(e.key==='ArrowDown'?1:-1))%items.length]?.focus();}
   });
   d._input=input;
  }
  if(!searchDialog.open&&!document.querySelector('dialog[open]')){
   searchOpenedBy=opener||document.activeElement;close();searchDialog._input.value='';
   searchDialog.showModal();searchDialog._input.focus();searchDialog._load();
  }
 }
 // Capture avoids the hidden legacy Ctrl+K handler opening a second dialog.
 document.addEventListener('keydown',e=>{
  if(root.classList.contains('obs-ready')&&(e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'){e.preventDefault();e.stopImmediatePropagation();openSearch();}
 },true);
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
   if(!attributionHealth(d)||!Array.isArray(d.channels))throw Error();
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
  const active=primaryEntry(),activeUrl=active?.row[1],activeGroup=active?.group;
  const links=[...side.querySelectorAll('.obs-navlink'),...pop.querySelectorAll('.obs-navlink')];
  for(const a of links){
   if(a.getAttribute('href')===activeUrl)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current');
  }
  // Exact subsections belong to their domain; preserve explicit local tabs and
  // filters, and expose the current group through text and the active indicator.
  for(const details of side.querySelectorAll('details[data-obs-group]')){
   const isCurrent=details.dataset.obsGroup===activeGroup;details.toggleAttribute('data-active',isCurrent);
   if(isCurrent)details.open=true;
  }
  const pth=pathname();
  const mobileUrl=pth==='/admin'?'/admin':pth==='/admin/aprovacoes'||pth==='/admin/revisoes'?'/admin/aprovacoes':
   pth==='/admin/publicacao'||pth==='/admin/previews-redes'||pth==='/admin/instagram-feed-preview'?'/admin/publicacao':
   activeGroup==='Resultados'||activeGroup==='Financeiro'?'/admin/marketing#desempenho':'';
  for(const a of mobile.querySelectorAll('.obs-mobile-link')){
   if(a.getAttribute('href')===mobileUrl)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current');
  }
  more.classList.toggle('is-active',!mobileUrl);more.setAttribute('aria-label',mobileUrl?'Mais áreas':'Mais áreas, grupo atual');
  const exact=activeEntry();crumbCurrent.textContent=exact?.row[0]||adminModules[pth]?.title||'Área de gestão';
  close();const p=location.pathname.replace(/\/$/,'');const hash=location.hash;const key=p+hash+location.search;
  if(key===mounted)return;mounted=key;ws.replaceChildren();ws.remove();document.body.classList.remove('obs-focus');
  let fn;
  if(p==='/admin'&&!hash)fn=home;
  const marketingParams=new URLSearchParams(location.search);
  const exactAffiliate=p==='/admin/marketing'&&hash==='#links-afiliado'&&['produto','campanha','revisao','parceiro'].some(k=>marketingParams.has(k));
  if(p==='/admin/marketing'&&!marketingParams.has('obsEditar')&&!exactAffiliate){
   if(hash==='#links-afiliado')fn=affiliates;
   if(hash==='#desempenho')fn=performance;
   if(hash==='#historico-dados')fn=history;
  }
  const surfaces={'#previa-vitrine':'/admin/vitrine-criativos','#previa-redes':'/admin/previews-redes','#previa-instagram':'/admin/instagram-feed-preview'};
  if(['/admin/criativos','/admin/publicacao'].includes(p)&&surfaces[hash])fn=()=>surface(surfaces[hash]);
  if(fn){document.body.classList.add('obs-focus');main.prepend(ws);fn();}
  else if(marketingParams.has('obsEditar')||exactAffiliate){
   const back=link('← Voltar a Links & Afiliados','/admin/marketing#links-afiliado','obs-secondary');back.style.marginBottom='16px';ws.append(back);main.prepend(ws);
  }
 }
 render();root.classList.add('obs-ready');window.addEventListener('hashchange',render);
 window.addEventListener('popstate',render);document.addEventListener('admin-workspace-change',render);
}
