import {trafficSources,trafficLabels} from './traffic-source.js';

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
 const heading=(title,subtitle)=>{const h=el('header','obs-heading'),t=el('div');t.append(el('h1','',title),el('p','',subtitle));h.append(t);return h;};
 const link=(txt,url,cls='obs-primary')=>{const a=el('a',cls,txt);a.href=url;return a;};
 const get=async url=>{const r=await fetch(url,{credentials:'same-origin',cache:'no-store',headers:{Accept:'application/json'}});if(!r.ok)throw Error('Dados indisponíveis');return r.json();};
 const badge=(txt,tone)=>el('span','obs-badge '+tone,txt);
 const fail=n=>n.replaceChildren(el('p','obs-error','Dados indisponíveis. Atualize a página para tentar novamente.'));
 function card(title,meta,action,url,tone=''){
  const c=el('article','obs-card'),i=el('div','obs-card-info');i.append(el('h3','',title));
  if(meta)i.append(el('div','obs-meta',meta));c.append(i,link(action,url));return c;
 }
 function home(){
  ws.append(heading('Hoje','Visão geral e ações pendentes'));
  const counts=el('div','obs-counts'), labels=['Preços a conferir','Aprovação pendente','Prontos para divulgar'];
  const urls=['/admin/aprovacoes?aba=erp#erp-decisions-tab','/admin/aprovacoes','/admin/publicacao#decisoes-publicacao'];
  const nums=labels.map((label,i)=>{const a=link('',urls[i],'obs-count'),n=el('strong','','—');a.append(n,el('span','',label));counts.append(a);return n;});
  ws.append(counts,el('h2','obs-section-title','Ações do dia'));
  const list=el('div','obs-list');ws.append(list);
  list.append(card('Conferir preços','Fila de decisões do ERP','Revisar preços',urls[0]),
   card('Aprovações','Revise as decisões pendentes','Abrir aprovações',urls[1]),
   card('Publicação','Confira material e vínculos antes de divulgar','Abrir publicação',urls[2]));
  const more=el('details','obs-box');more.style.marginTop='20px';more.append(el('summary','','Outras tarefas'));
  const tools=el('div','obs-tools');
  for(const [name,url] of [['Campanhas','/admin/marketing#campanhas'],['Estúdio','/admin/criativos'],['Vitrine de prévias','/admin/criativos#previa-vitrine'],['Redes sociais','/admin/publicacao#previa-redes'],['Prévia Instagram','/admin/publicacao#previa-instagram'],['Revisões','/admin/revisoes#propostas'],['Equipe','/admin/equipe'],['Financeiro','/admin/financeiro'],['Inteligência','/admin/inteligencia']])tools.append(link(name,url,'obs-secondary'));
  more.append(tools);ws.append(more);
  get('/admin/collection-health').then(d=>{if(d.status==='available'&&Array.isArray(d.items))nums[0].textContent=d.items.filter(x=>['failed','never','unverified','over24h'].includes(x.status)).length;}).catch(()=>{});
  get('/admin/review-publication').then(d=>{if(Array.isArray(d.items))nums[2].textContent=d.items.filter(x=>x.state==='ready').length;}).catch(()=>{});
  Promise.allSettled([get('/admin/team-data?scope=reviews&view=pending'),get('/admin/erp-data'),get('/admin/team-data?scope=council')]).then(async results=>{
   const {buildApprovalOverview}=await import('./approval-overview-model.js');
   const values=results.map(r=>r.status==='fulfilled'?r.value:undefined);
   const overview=buildApprovalOverview({reviews:values[0],erp:values[1],ceo:values[2]});
   if(overview.rows.length||!overview.partial)nums[1].textContent=String(overview.rows.length)+(overview.partial?'+':'');
  }).catch(()=>{});
 }
 const safeUrl=(v,kind)=>{try{const u=new URL(v);if(u.protocol!=='https:'||u.username||u.password||u.port)return '';
  const host=u.hostname.toLowerCase();const allowed=kind==='sale'?['meli.la','shope.ee','s.shopee.com.br']:['mercadolivre.com.br','produto.mercadolivre.com.br','shopee.com.br'];
  return allowed.some(h=>host===h||host.endsWith('.'+h))?u.href:'';}catch{return '';}};
 function affiliates(){
  ws.append(heading('Links & Afiliados','Confira o vínculo e copie apenas links liberados.'));
  const tools=el('div','obs-tools');tools.append(link('Conferir ou registrar link','/admin/marketing?obsEditar=1#links-afiliado','obs-secondary'),
   link('Registrar link Shopee','/admin/marketing?obsEditar=1#links-shopee','obs-secondary'));ws.append(tools);
  const status=el('p','obs-sub','Carregando links…'),list=el('div','obs-list');status.style.margin='16px 0';ws.append(status,list);
  get('/admin/affiliate-link-guard').then(d=>{
   if(!Array.isArray(d.products)||!Array.isArray(d.shopee))throw Error();
   const rows=[...d.products.map(x=>({...x,scope:'catalog'})),...d.shopee.map(x=>({...x,scope:'shopee'}))];
   status.textContent=rows.length+' vínculo(s) no catálogo e nas campanhas.';
   for(const x of rows){
    const c=el('article','obs-card'),i=el('div','obs-card-info'),meta=el('div','obs-meta');
    i.append(el('h3','',x.name||x.id));
    const price=el('span','','Preço a conferir · validade não confirmada');meta.append(price);
    meta.append(badge(x.blocked?'Vínculo bloqueado':x.confirmed?'Vínculo conferido':'Conferência pendente',x.blocked?'error':x.confirmed?'ok':'warn'));i.append(meta);c.append(i);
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
   }
  }).catch(()=>fail(list));
 }
 function performance(){
  ws.append(heading('Cliques por canal','Últimos 7 dias · atribuição por src'));
  const box=el('div','obs-box');box.append(el('p','obs-sub','Carregando métricas…'));ws.append(box);
  get('/admin/traffic?sources=7').then(d=>{
   if(d.status!=='available'||!Array.isArray(d.channels))throw Error();
   box.replaceChildren(el('h2','obs-section-title','Cliques por canal'));
   for(const src of trafficSources){const c=d.channels.find(x=>x.src===src),r=el('div','obs-channel');r.append(el('span','',trafficLabels[src]+' · '+src),el('strong','',String(c?.clicks??0)));box.append(r);}
   const r=el('div','obs-channel');r.append(el('span','','Sem atribuição'),el('strong','',String(d.unattributed)));box.append(r);
  }).catch(()=>fail(box));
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
