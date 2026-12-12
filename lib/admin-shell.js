// Shared navigation for the Control workspace. Labels and routes are static.
const sections = [
 ['Gestão', [
  ['/admin','Visão geral','layout'],
  ['/admin/inteligencia','Central de decisões','activity'],
 ]],
 ['Vitrine', [
  ['/admin/editor','Studio da vitrine','edit'],
  ['/admin/ofertas','Saúde das ofertas','tag'],
 ]],
 ['Agentes e Conselho', [
  ['/admin/equipe','Agentes de IA','sparkles'],
  ['/admin/revisoes','Revisões dos agentes','shield'],
  ['/admin/recomendacoes','Ações recomendadas','compass'],
  ['/admin/sala','Sala do Conselho','message'],
 ]],
 ['Comercial', [
  ['/admin/marketing','Marketing e campanhas','megaphone'],
  ['/admin/conexoes','Redes sociais e mídias','share'],
  ['/admin/financeiro','Financeiro','chart'],
 ]],
 ['Sistema', [
  ['/admin/automacoes','Automações','bolt'],
  ['/admin/seguranca','Segurança e backups','shield'],
  ['/admin/infraestrutura','Infraestrutura','server'],
 ]],
];
const paths = {
  layout:'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
  chart:'M3 3v18h18 M7 15l4-5 4 3 6-7',
  activity:'M3 12h4l3-7 4 14 3-7h4',
  edit:'M12 20H4V4h8 M16 4l4 4-9 9H7v-4z',
  tag:'M3 3h9l9 9-9 9-9-9z M7.5 7.5h.01',
  bolt:'M13 2L4 14h7l-1 8 10-12h-7z',
  server:'M4 4h16v7H4z M4 13h16v7H4z M8 7.5h.01 M8 16.5h.01',
  sparkles:'M12 3l1.9 4.6L18.5 9.5l-4.6 1.9L12 16l-1.9-4.6L5.5 9.5l4.6-1.9z M5 17l.9 2.1L8 20l-2.1.9L5 23l-.9-2.1L2 20l2.1-.9z M19 2l.7 1.6L21.3 4.3l-1.6.7L19 6.6l-.7-1.6-1.6-.7 1.6-.7z',
  compass:'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20z M16.2 7.8l-2.1 6.3-6.3 2.1 2.1-6.3z',
  share:'M18 8a3 3 0 1 0-2.8-4 M6 14a3 3 0 1 0 2.8-2 M18 20a3 3 0 1 0-2.8-4 M8.6 13.5l6.8 3.9 M15.4 6.5l-6.8 3.9',
  megaphone:'M3 11v2a1 1 0 0 0 1 1h2l5 4V6L6 10H4a1 1 0 0 0-1 1z M15 8.5a5 5 0 0 1 0 7 M18.5 6a8.5 8.5 0 0 1 0 12',
  shield:'M12 2l8 4v6c0 5.5-3.8 10.7-8 12-4.2-1.3-8-6.5-8-12V6z M9 12l2 2 4-4',
  message:'M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z'
};
function icon(name){return '<svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+(paths[name]||paths.layout)+'"/></svg>';}
export function sectionLinks(items) {
  return '<nav class="section-links" aria-label="Nesta página">'+items.map(([id,label])=>
    '<a href="#'+id+'">'+label+'</a>').join('')+'</nav>';
}

export function sidebar(active) {
  const group = sections.find(([,links]) => links.some(([url]) => url === active));
  const current = group?.[1].find(([url]) => url === active)?.[1] || 'Painel';
  const links = sections.map(([label,items]) => '<div class="nav-group"><small>'+label+'</small>'+
    items.map(([url,title,kind]) => '<a href="'+url+'"'+(url===active?' aria-current="page"':'')+'>'+
      icon(kind)+'<span>'+title+'</span></a>').join('')+'</div>').join('');
  const results = sections.flatMap(([label,items]) => items.map(([url,title,kind]) =>
    '<li data-module><a href="'+url+'">'+icon(kind)+'<strong>'+title+'</strong><small>'+label+'</small></a></li>')).join('');
  const location = active === '/admin' ? current : group?.[0]+' <span aria-hidden="true">/</span> '+current;
  return `<a href="#${active === "/admin" ? "visao-geral" : "admin-content"}" class="admin-skip">Pular para o conteúdo</a>
<aside class="sidebar navbar" aria-label="Central de controle">
  <div class="sidebar-head">
    <a class="brand navbar-brand" href="/admin"><span class="control-mark" aria-hidden="true">M</span><span class="control-brand"><strong>MECCARTPLACE</strong><small>Central de controle</small></span></a>
    <button type="button" class="sidebar-toggle btn btn-outline-secondary" aria-controls="admin-navigation" aria-expanded="true" hidden>Menu</button>
  </div>
  <nav id="admin-navigation" aria-label="Administração">${links}</nav>
  <div class="sidebar-bottom">
    <label class="theme-label" for="control-theme">Aparência</label>
    <select id="control-theme" class="form-select" aria-label="Tema do painel"><option value="light">Claro</option><option value="dark">Escuro</option><option value="system">Sistema</option></select>
    <a class="store logout" href="/admin/logout">Sair <span aria-hidden="true">→</span></a>
  </div>
</aside>
<header class="control-bar">
  <p class="control-location">${location}</p>
  <div class="actions">
    <button id="module-search-open" type="button" class="btn btn-outline-secondary" aria-haspopup="dialog" hidden>Buscar no painel <kbd>/</kbd></button>
    <a class="btn btn-outline-secondary" href="/">Abrir vitrine <span aria-hidden="true">↗</span></a>
  </div>
</header>
<dialog id="module-search" class="control-dialog" aria-labelledby="module-search-title">
  <div class="panel-header"><h2 id="module-search-title">Buscar no painel</h2><form method="dialog"><button class="btn btn-outline-secondary">Fechar</button></form></div>
  <label class="form-label" for="module-query">Nome da aba ou área</label>
  <input id="module-query" type="search" class="form-control" autocomplete="off" placeholder="Ex.: ofertas, agentes ou financeiro">
  <p id="module-empty" role="status" hidden>Nenhuma aba encontrada.</p>
  <ul class="module-results">${results}</ul>
</dialog>
<dialog id="agent-urgent" aria-labelledby="agent-urgent-title">
  <h2 id="agent-urgent-title">Alerta urgente dos agentes</h2><ul></ul>
  <div class="actions"><a class="btn btn-primary" href="/admin/revisoes#ocorrencias">Abrir revisões</a><form method="dialog"><button class="btn btn-outline-secondary">Fechar</button></form></div>
</dialog>`;
}
