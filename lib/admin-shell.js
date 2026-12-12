// Shared navigation for the Control workspace. Labels and routes are static.
const sections = [
 ['Visão Geral', [
   ['/admin', 'Visão Operacional', 'layout'],
   ['/admin/inteligencia', 'Prioridades & Métricas', 'activity'],
   ['/admin/financeiro', 'Financeiro & Comissões', 'chart'],
 ]],
 ['Ecossistemas', [
   ['/admin/equipe', 'Ecossistema de IA', 'sparkles'],
   ['/admin/parceiros', 'Plataformas & Estoque', 'compass'],
   ['/admin/sala', 'Sala do Conselho', 'message'],
   ['/admin/revisoes', 'Revisões & Aprovações', 'message'],
   ['/admin/recomendacoes', 'Recomendações', 'compass'],
 ]],
 ['Marketing & Conteúdo', [
   ['/admin/criativos', 'Estúdio da Maya', 'image'],
   ['/admin/vitrine-criativos', 'Vitrine Story & Reel', 'play'],
   ['/admin/publicacao', 'Sala de Publicação', 'megaphone'],
   ['/admin/marketing', 'Campanhas & Links', 'tag'],
   ['/admin/conexoes', 'Redes Sociais (OAuth)', 'share'],
 ]],
 ['Vitrine & Ofertas', [
   ['/admin/editor#catalogo', 'Produtos e Importação', 'box'],
   ['/admin/ofertas', 'Ofertas & Comparativo', 'tag'],
   ['/admin/editor#conteudo', 'Editor do Site', 'edit'],
   ['/admin/editor#marca', 'Identidade Visual', 'palette'],
   ['/admin/editor#midias', 'Biblioteca de Imagens', 'image'],
 ]],
 ['Sistema & Operação', [
   ['/admin/automacoes', 'Automações & Worker', 'bolt'],
   ['/admin/seguranca', 'Segurança & Backups', 'shield'],
   ['/admin/infraestrutura', 'Infraestrutura', 'server'],
   ['/admin/editor#painel', 'Aparência & Login', 'lock'],
 ]]
];
const paths = {
  layout:'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
  chart:'M3 3v18h18 M7 15l4-5 4 3 6-7',
  activity:'M3 12h4l3-7 4 14 3-7h4',
  box:'M3 7l9-4 9 4v10l-9 4-9-4z M3 7l9 4 9-4 M12 11v10',
  edit:'M12 20H4V4h8 M16 4l4 4-9 9H7v-4z',
  tag:'M3 3h9l9 9-9 9-9-9z M7.5 7.5h.01',
  bolt:'M13 2L4 14h7l-1 8 10-12h-7z',
  server:'M4 4h16v7H4z M4 13h16v7H4z M8 7.5h.01 M8 16.5h.01',
  sparkles:'M12 3l1.9 4.6L18.5 9.5l-4.6 1.9L12 16l-1.9-4.6L5.5 9.5l4.6-1.9z M5 17l.9 2.1L8 20l-2.1.9L5 23l-.9-2.1L2 20l2.1-.9z M19 2l.7 1.6L21.3 4.3l-1.6.7L19 6.6l-.7-1.6-1.6-.7 1.6-.7z',
  compass:'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20z M16.2 7.8l-2.1 6.3-6.3 2.1 2.1-6.3z',
  share:'M18 8a3 3 0 1 0-2.8-4 M6 14a3 3 0 1 0 2.8-2 M18 20a3 3 0 1 0-2.8-4 M8.6 13.5l6.8 3.9 M15.4 6.5l-6.8 3.9',
  megaphone:'M3 11v2a1 1 0 0 0 1 1h2l5 4V6L6 10H4a1 1 0 0 0-1 1z M15 8.5a5 5 0 0 1 0 7 M18.5 6a8.5 8.5 0 0 1 0 12',
  palette:'M12 2a10 10 0 0 0 0 20h1.5a2.5 2.5 0 0 0 0-5H12a2 2 0 0 1-2-2c0-1.1.9-2 2-2h3a5 5 0 0 0 5-5A8 8 0 0 0 12 2z M7.5 10.5h.01 M10.5 7.5h.01 M14.5 7.5h.01',
  image:'M3 5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z M8.5 10a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3z M21 15l-5-5L5 21',
  play:'M6 4l14 8-14 8V4z',
  lock:'M5 11h14v10H5z M7 11V7a5 5 0 0 1 10 0v4',
  shield:'M12 2l8 4v6c0 5.5-3.8 10.7-8 12-4.2-1.3-8-6.5-8-12V6z M9 12l2 2 4-4',
  message:'M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z'
};
function icon(name){return '<svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+(paths[name]||paths.layout)+'"/></svg>';}
export function sidebar(active){
  const nav=sections.map(([label,links])=>{
    const isOpen=label==='Visão Geral'||label==='Ecossistemas'||links.some(([url])=>url===active||url.split('#')[0]===active);
    return '<details class="nav-group"'+(isOpen?' open':'')+'><summary>'+label+'</summary><div class="nav-links">'+links.map(([url,title,kind])=>'<a href="'+url+'"'+(url===active?' aria-current="page"':'')+'>'+icon(kind)+'<span>'+title+'</span></a>').join('')+'</div></details>';
  }).join('');
  return '<aside class="sidebar" aria-label="Central de controle"><a class="brand navbar-brand" href="/admin"><span class="control-mark">M</span><span class="control-brand"><strong>MECCARTPLACE</strong><small>Control workspace</small></span></a><nav id="admin-navigation" aria-label="Administração">'+nav+'</nav><div class="sidebar-bottom"><div class="sidebar-theme-row"><label class="theme-label" for="control-theme">Tema</label><select id="control-theme" class="form-select" aria-label="Tema do painel"><option value="light">Claro</option><option value="dark">Escuro</option><option value="system">Sistema</option></select></div><div class="sidebar-footer-actions"><a class="store" href="/" target="_blank" rel="noopener noreferrer">Vitrine <span aria-hidden="true">↗</span></a><a class="store logout" href="/admin/logout">Sair <span aria-hidden="true">→</span></a></div></div></aside><dialog id="agent-urgent" aria-labelledby="agent-urgent-title">   <h2 id="agent-urgent-title">Alerta urgente dos agentes</h2><ul></ul>   <div class="actions"><a class="btn btn-primary" href="/admin/revisoes#ocorrencias">Abrir revisões</a><form method="dialog"><button class="btn btn-outline-secondary">Fechar</button></form></div> </dialog>';
}
export function sectionLinks(items) {
  return '<nav class="section-links" aria-label="Nesta página">'+items.map(([id,label])=>
    '<a href="#'+id+'">'+label+'</a>').join('')+'</nav>';
}

// Local workspaces keep the original anchors so links continue to work without JavaScript.
export function workspaceLinks(items) {
  return '<nav class="workspace-nav" data-workspace-nav aria-label="Áreas desta página">'+items.map(([id,label])=>
    '<a href="#'+id+'">'+label+'</a>').join('')+'</nav>';
}
