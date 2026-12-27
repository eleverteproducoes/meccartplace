import { canonicalAdminHref,workspaceView } from './admin-route-model.js';
import {adminModules,PANEL_PREVIEW,oldTabAliases,previewOnlyRoutes,panelLabel,dailyGroup,previewModule,previewTaskEntries} from './panel-navigation-model.js';
(() => {
  const tabs=Object.fromEntries(Object.entries(adminModules).map(([path,m])=>[path,m.tabs]));
  const get = id => document.getElementById(id);
  const menu = get('admin-navigation');
  const dialog = get('mc-finder');
  if (!menu || !dialog) return;
  const bar = document.querySelector('.mc-bar');
  const opener = get('mc-open');
  const input = get('mc-query');
  const results = get('mc-results');
  const editorialPreview=location.origin===PANEL_PREVIEW;
  const phase1=editorialPreview&&get('mc-preview-navigation');
  if(phase1){
    const next=phase1.content.cloneNode(true);
    for(const link of next.querySelectorAll('a[data-destination]')){
      link.href=link.dataset.destination;
      link.removeAttribute('data-destination');
    }
    menu.replaceChildren(next);
  }
  const groups = [...menu.querySelectorAll('details')];
  for(const group of groups.filter(item=>item.hasAttribute('data-mc-pinned')))
    group.querySelector('summary').addEventListener('click',e=>e.preventDefault());
  const links = [...menu.querySelectorAll('a')];
  const path = location.pathname.replace(/\/$/, '');
  const view=phase1?workspaceView(new URL(location.href)):null;
  const bodyRoute=view?.[2]||path;
  const mobile = matchMedia('(max-width: 760px)');
  const footer = document.querySelector('.sidebar-bottom');
  const preview = location.hostname.endsWith('.meccartplace.pages.dev');
  const normalize=panelLabel;
  const section = a => a.closest('details').querySelector('summary').textContent;
  const owner=(route,hash='')=>links.find(a=>a.getAttribute('href')===previewModule(route,hash));
  function highlight() {
    const alias=path==='/admin/editor'?oldTabAliases[location.hash.slice(1)]:null;
    const hash=alias?'#'+alias:location.hash;
    const current=phase1?(path==='/admin/aprovacoes'?owner(path,location.hash):path==='/admin/sistema'&&view?.[0]==='aparencia'?owner('/admin/editor','#painel'):owner(bodyRoute,location.hash)):links.find(a=>a.pathname===path&&a.hash===hash)
      ||links.find(a=>a.pathname===path&&!a.hash)||links.find(a=>a.pathname===path);
    if (!current) return;
    for (const a of links) {
      if (a===current) a.setAttribute('aria-current','page');
      else a.removeAttribute('aria-current');
    }
    const group = current.closest('details');
    for (const item of groups) {
      if(item.hasAttribute('data-mc-pinned')) item.open=true;
      else if (item !== group && (item.classList.contains('mc-active') || !bar.dataset.ready)) item.open=false;
      item.classList.toggle('mc-active',item===group);
    }
    bar.dataset.ready='true';
    group.open = true;
    get('mc-area').textContent = section(current);
    if(phase1)bar.querySelector('.mc-path a').textContent='Painel';
    const tab = path==='/admin/editor'
      ? [...document.querySelectorAll('.studio-tabs a')].find(a=>a.hash===(location.hash||'#catalogo'))
      : document.querySelector('main .workspace-nav a[aria-current]');
    const title = phase1 ? current.textContent.trim()
      : path==='/admin/editor' ? 'Studio' : path==='/admin' ? 'Visão geral' : current.textContent.trim();
    get('mc-current').textContent = tab&&tab.textContent.trim()!==title ? title+' / '+tab.textContent.trim() : title;
    if (tab) {
      const nav = tab.closest('nav')||tab.parentElement;
      if (nav.scrollWidth>nav.clientWidth) nav.scrollLeft+=tab.getBoundingClientRect().left-nav.getBoundingClientRect().left-12;
    }
  }
  const rows = links.map(a=>[a.getAttribute('href'),a.textContent.trim(),section(a),false]);
  const findAliases=new Map();
  function addRow(href,title,area,sub,keys=''){
    const link=phase1?canonicalAdminHref(href):href;
    const original=findAliases.get(link)||[];
    original.push(href,title,keys);
    findAliases.set(link,original);
    if(!rows.some(r=>r[0]===link))rows.push([link,title,area,sub,keys]);
  }
  if(phase1){
    for(const [route,config] of Object.entries(adminModules)){
      const parent=owner(route);
      if(!links.some(a=>a.pathname===route))addRow(route,config.title,parent?section(parent):'Ferramentas',true);
      for(const [id,title] of config.tabs){
        const href=route+'#'+id,related=owner(route,'#'+id)||parent;
        addRow(href,title,related?section(related):'Ferramentas',true);
      }
    }
    for(const [href,title,area,keys] of previewTaskEntries)
      addRow(href,title,area,true,keys);
  }else{
    for(const [route,entries] of Object.entries(tabs)){
      const parent=links.find(a=>a.pathname===route);
      if(!parent)continue;
      for(const [id,title,onlyPreview] of entries){
        if(onlyPreview||previewOnlyRoutes.has(route))continue;
        const href=route+'#'+id;
        if(!rows.some(r=>r[0]===href))rows.push([href,title,route==='/admin/editor'?'Studio':parent.textContent.trim(),true]);
      }
    }
  }
  if(editorialPreview){
    const registry=get('mc-operation-links');
    for(const a of registry?.content.querySelectorAll('[data-op-url]')||[]){
      const href=a.dataset.opUrl;
      addRow(href,a.textContent.trim(),a.dataset.taskArea,true);
    }
  }
  const aliases = {
    '/admin/financeiro':'comissões receita despesas inteligência comercial rentabilidade',
    '/admin/equipe':'agentes especialistas',
    '/admin/marketing':'afiliados utm links',
    '/admin/marketing#editorial':'curadoria recomendação legenda sem preço',
    '/admin/editor#catalogo':'catálogo itens',
    '/admin/editor#painel':'aparência do painel login tema',
    '/admin/editor#midias':'fotos imagens',
    '/admin/seguranca':'backup histórico',
    '/admin/conexoes':'instagram facebook oauth',
    '/admin/conexoes#metricas-redes':'metricas analytics visualizacoes alcance seguidores cliques youtube whatsapp tiktok',
    '/admin/criativos':'estúdio da maya vídeo story reel',
    '/admin/publicacao':'publicar agendar liberar materiais',
    '/admin/publicacao#canais-publicacao':'instagram facebook tiktok youtube whatsapp postar',
    '/admin/previews-redes':'navegador preview feeds posts no ar instagram facebook',
    '/admin/automacoes':'worker cron sistema segurança',
    '/admin/erp#erp-sync-tab':'erp preços coleta sincronização sync',
    '/admin/erp#erp-policies-tab':'erp políticas regras',
    '/admin/erp#erp-tasks-tab':'erp ordens tarefas serviço',
    '/admin/erp#erp-decisions-tab':'erp revisão decisões preços pendentes aprovar aprovação em lote',
    '/admin/sala#fila-de-decisoes':'alertas conselho pendências sinais bloqueios',
    '/admin/publicacao#decisoes-publicacao':'sala de publicação publicar prontos peças liberadas aprovadas whatsapp',
    '/admin/revisoes#propostas':'revisões revisão aprovar propostas produto campanhas',
    '/admin/editor#conteudo':'editor site vitrine home página inicial',
    '/admin/criativos#direcao-maya':'estúdio story reel vídeo roteiro'
  };
  function search() {
    const query = normalize(input.value);
    results.replaceChildren();
    const bucket = new Map();
    const ranked=rows.slice().sort((a,b)=>{
      if(!query)return 0;
      const score=row=>normalize(row[1])===query?0:normalize(row[1]).startsWith(query)?1:normalize(row[1]).includes(query)?2:3;
      return score(a)-score(b);
    });
    for (const [href,title,area,sub,keys] of ranked) {
      if (!query && sub) continue;
      const backlinks=findAliases.get(href)||[];
      const words = normalize([title,area,href.slice(6),aliases[href]||'',keys||'',...backlinks,...backlinks.map(a=>aliases[a]||'')].join(' '));
      if (!query.split(/\s+/).every(part=>words.includes(part))) continue;
      if (!bucket.has(area)) bucket.set(area,[]);
      bucket.get(area).push([href,title]);
    }
    const active = links.find(a=>a.getAttribute('aria-current')==='page');
    for (const [area,entries] of bucket) {
      const collapsible=mobile.matches&&!query;
      const group=document.createElement(collapsible?'details':'section');
      group.className='mc-menu-group';
      const summary=document.createElement(collapsible?'summary':'h3');
      summary.textContent=area;
      group.append(summary);
      if(collapsible) {
        const pinned=phase1&&area===dailyGroup;
        group.open=Boolean(pinned||(active&&section(active)===area)||(!active&&area==='Início'));
        if(pinned){
          summary.setAttribute('aria-disabled','true');summary.addEventListener('click',e=>e.preventDefault());
          group.dataset.mcPinned='';
        }
      }
      for (const [href,title] of entries) {
        const a=document.createElement('a');
        a.href=href;a.textContent=title;
        const arrow=document.createElement('span');arrow.className='mc-result-arrow';arrow.setAttribute('aria-hidden','true');a.append(arrow);
        if(active?.getAttribute('href')===href) a.setAttribute('aria-current','page');
        else if(query&&phase1&&href===path+location.search+location.hash) a.setAttribute('aria-current','location');
        group.append(a);
      }
      results.append(group);
    }
    get('mc-empty').hidden=!!results.childElementCount;
    results.scrollTop=0;
  }
  function openMenu() {
    if (dialog.open || document.querySelector('dialog[open]')) return;
    input.value='';
    search();
    dialog.showModal();
    opener.setAttribute('aria-expanded','true');
    if (mobile.matches) dialog.querySelector('button').focus({preventScroll:true});
    else input.focus();
  }
  opener.onclick=openMenu;
  dialog.addEventListener('close',()=>{
    opener.setAttribute('aria-expanded','false');
    opener.focus({preventScroll:true});
  });
  dialog.querySelector('button').onclick=()=>dialog.close();
  dialog.addEventListener('click',e=>{
    if(e.target!==dialog)return;
    const r=dialog.getBoundingClientRect();
    if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)dialog.close();
  });
  input.oninput=search;
  results.onclick=e=>{ if(e.target.closest('a')) dialog.close(); };
  dialog.onkeydown=e=>{
    const items=[input,...[...results.querySelectorAll('a')].filter(a=>!a.closest('details')||a.closest('details').open)];
    const i=items.indexOf(e.target);
    if (i<0) return;
    if (e.key==='Enter' && i===0) { e.preventDefault(); items[1]?.click(); }
    if (['ArrowUp','ArrowDown'].includes(e.key)) {
      e.preventDefault();
      items[(i+items.length+(e.key==='ArrowDown'?1:-1))%items.length].focus();
    }
  };
  document.addEventListener('keydown',e=>{
    if ((e.ctrlKey||e.metaKey) && e.key.toLowerCase()==='k') { e.preventDefault(); openMenu(); }
  });
  function resize() {
    if (dialog.open) dialog.close();
    (mobile.matches ? get('mc-tools') : menu.parentElement).append(footer);
  }
  mobile.addEventListener('change',resize);
  resize();
  get('mc-env').hidden=!preview;
  document.documentElement.classList.toggle('mc-admin-preview',preview);
  bar.hidden=false;
  document.documentElement.classList.add('mc-ready');
  document.addEventListener('admin-workspace-change',highlight);
  window.addEventListener('hashchange',highlight);
  document.addEventListener('DOMContentLoaded',highlight);
  highlight();
})();