import { dailyGroup, previewNavigation } from '../assets/panel-navigation-model.js';
import { operationFinder } from './operation-nav.js';
// Shared navigation for the Central de gestão. Labels and routes are static.
const sections = [
 ["Início", [
  ["/admin","Visão geral","layout"],
  ["/admin/inteligencia","Prioridades","activity"],
  ["/admin/erp","Operação ERP","sparkles"],
 ]],
 ["Produtos e Preços", [
  ["/admin/editor#catalogo","Produtos","box"],
  ["/admin/ofertas","Ofertas e comparador","tag"],
  ["/admin/parceiros","Parceiros e estoque","compass"],
  ["/admin/editor#conteudo","Página inicial do site","edit"],
  ["/admin/editor#marca","Identidade visual","palette"],
  ["/admin/editor#midias","Biblioteca de mídias","image"],
 ]],
 ["Marketing", [
  ["/admin/marketing","Campanhas e links","tag"],
  ["/admin/criativos","Estúdio da Maya","image"],
  ["/admin/vitrine-criativos","Stories e Reels","play"],
  ["/admin/publicacao","Sala de Publicação","megaphone"],
 ]],
 ["Conselho", [
  ["/admin/sala","Sala do Conselho","message"],
  ["/admin/revisoes","Revisões e aprovações","message"],
  ["/admin/recomendacoes","Recomendações","compass"],
 ]],
 ["Financeiro", [
  ["/admin/financeiro","Receitas e despesas","chart"],
 ]],
 ["Configurações", [
  ["/admin/equipe","Equipe de IA","sparkles"],
  ["/admin/conexoes","Redes e conexões","share"],
  ["/admin/editor#painel","Aparência do painel","palette"],
  ["/admin/automacoes","Automações","bolt"],
  ["/admin/seguranca","Segurança e backups","shield"],
  ["/admin/infraestrutura","Infraestrutura","server"],
 ]],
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
export function sidebar(active,{marketPreview=false,socialPreview=false,appPreview=false}={}){
  const nav=sections.map(([label,original])=>{
    let links=marketPreview&&label==='Início'?[...original,['/admin/mercado-radar','Radar de Mercado','compass'],['/admin/radares-agentes','Radares dos Agentes','activity'],['/admin/bases-agentes','Bases dos Agentes','box']]:socialPreview&&label==='Marketing'?[...original,['/admin/previews-redes','Redes: prévia e no ar','share']]:original;
    if(appPreview&&label==='Início')links=[...links,['/admin/aplicativo','Aplicativo do painel','box']];
    const isOpen=links.some(([url])=>url===active);
    return '<details class="nav-group"'+(isOpen?' open':'')+'><summary>'+label+'</summary><div class="nav-links">'+links.map(([url,title,kind])=>'<a href="'+url+'"'+(url===active?' aria-current="page"':'')+'>'+icon(kind)+'<span>'+title+'</span></a>').join('')+'</div></details>';
  }).join('');
  const phase1 = '<template id="mc-preview-navigation">'+previewNavigation.map(([label,links])=>
    '<details class="nav-group"'+(label===dailyGroup?' open data-mc-pinned':'')+'><summary'+
    (label===dailyGroup?' aria-disabled="true"':'')+'>'+label+'</summary><div class="nav-links">'+
    links.map(([url,title,kind])=>'<a data-destination="'+url+'">'+icon(kind)+'<span>'+title+'</span></a>').join('')+
    '</div></details>').join('')+'</template>';
  const bar = `${operationFinder()}${phase1}<link rel="stylesheet" href="/assets/control-nav.css">
  <script src="/assets/admin-route-compat.js" type="module"></script>
  <script src="/assets/control-nav.js" type="module"></script>
  <script src="/assets/panel-areas.js" type="module"></script><link rel="stylesheet" href="/assets/panel-areas.css">
  <script src="/assets/panel-ux.js" type="module"></script><link rel="stylesheet" href="/assets/panel-ux.css">
  <header class="mc-bar" hidden>
    <nav aria-label="Localização" class="mc-path"><a href="/admin">Início</a><span id="mc-area"></span><strong id="mc-current"></strong></nav>
    <span id="mc-env" hidden>Preview</span>
    <button id="mc-open" type="button" aria-label="Menu de módulos" aria-haspopup="dialog" aria-controls="mc-finder" aria-expanded="false">
      <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/></svg>
      <span>Buscar módulos</span><b>Menu</b><kbd>Ctrl K</kbd>
    </button>
  </header>
  <dialog id="mc-finder" aria-label="Menu de módulos">
    <div class="mc-input"><input type="search" id="mc-query" aria-label="Buscar módulos" placeholder="Buscar por tarefa ou módulo" autocomplete="off"><button type="button" aria-label="Fechar menu">×</button></div>
    <nav id="mc-results" aria-label="Módulos do painel"></nav><p id="mc-empty" role="status" hidden>Nenhum resultado. Tente “produtos” ou “Maya”.</p>
    <div id="mc-tools"></div>
  </dialog>`;
  return bar+'<aside class="sidebar" aria-label="Central de controle"><a class="brand navbar-brand" href="/admin"><svg width="40" height="40" viewBox="0 0 44 44" aria-hidden="true"><rect width="44" height="44" rx="13" fill="#141e32"/><path fill="#efd195" d="M22 9a13 13 0 1 0 0 26A15 15 0 0 1 22 9"/><path fill="#e0e8f7" d="M35 9a13 13 0 1 0 0 26A15 15 0 0 1 35 9"/></svg><span class="control-brand"><strong>MECCARTPLACE</strong><small>Central de gestão</small></span></a><nav id="admin-navigation" aria-label="Administração">'+nav+'</nav><div class="sidebar-bottom"><div class="sidebar-theme-row"><label class="theme-label" for="control-theme">Tema</label><select id="control-theme" class="form-select" aria-label="Tema do painel"><option value="light">Claro</option><option value="dark">Escuro</option><option value="system">Sistema</option></select></div><div class="sidebar-footer-actions"><a class="store" href="/" target="_blank" rel="noopener noreferrer">Vitrine <span aria-hidden="true">↗</span></a><a class="store logout" href="/admin/logout">Sair <span aria-hidden="true">→</span></a></div></div></aside><dialog id="agent-urgent" aria-labelledby="agent-urgent-title">   <h2 id="agent-urgent-title">Alerta urgente dos agentes</h2><ul></ul>   <div class="actions"><a class="btn btn-primary" href="/admin/revisoes#ocorrencias">Abrir revisões</a><form method="dialog"><button class="btn btn-outline-secondary">Fechar</button></form></div> </dialog>';
}
export function sectionLinks(items) {
  return '<nav class="section-links" aria-label="Nesta página">'+items.map(([id,label])=>
    '<a href="#'+id+'">'+label+'</a>').join('')+'</nav>';
}

// Local workspaces keep the original anchors so links continue to work without JavaScript.
export function workspaceLinks(items,{primary=items.length}={}) {
  const anchors=entries=>entries.map(([id,label])=>'<a href="#'+id+'">'+label+'</a>').join('');
  return '<nav class="workspace-nav" data-workspace-nav aria-label="Áreas desta página">'+anchors(items.slice(0,primary))+
    (items.length>primary?'<details class="workspace-more" data-workspace-more><summary>Mais ferramentas</summary><div class="workspace-more-links">'+anchors(items.slice(primary))+'</div></details>':'')+'</nav>';
}
