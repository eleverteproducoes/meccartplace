// Shared navigation for the Control workspace. Labels and routes are static.
const sections = [
 ['Início', [['/admin','Visão geral','layout'],['/admin/inteligencia','Prioridades','activity']]],
 ['Loja', [['/admin/editor#catalogo','Produtos e importação','box'],['/admin/editor#conteudo','Editor do site','edit'],['/admin/editor#marca','Identidade visual','layout'],['/admin/editor#midias','Biblioteca de imagens','box']]],
 ['Negócio', [['/admin/marketing','Marketing','activity'],['/admin/financeiro','Financeiro','chart'],['/admin/ofertas','Monitor de ofertas','tag']]],
 ['Painel Admin', [['/admin/equipe','Time de IA','bolt'],['/admin/recomendacoes','Recomendações','activity'],['/admin/conexoes','Redes e Mídias','tag'],['/admin/editor#painel','Visual e tela de login','layout']]],
 ['Sistema', [['/admin/automacoes','Automações','bolt'],['/admin/seguranca','Segurança e backups','server'],['/admin/infraestrutura','Infraestrutura','server']]]
];
const paths = {layout:'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',chart:'M3 3v18h18 M7 15l4-5 4 3 6-7',activity:'M3 12h4l3-7 4 14 3-7h4',box:'M3 7l9-4 9 4v10l-9 4-9-4z M3 7l9 4 9-4 M12 11v10',edit:'M12 20H4V4h8 M16 4l4 4-9 9H7v-4z',tag:'M3 3h9l9 9-9 9-9-9z M7.5 7.5h.01',bolt:'M13 2L4 14h7l-1 8 10-12h-7z',server:'M4 4h16v7H4z M4 13h16v7H4z M8 7.5h.01 M8 16.5h.01'};
function icon(name){return '<svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+paths[name]+'"/></svg>';}
export function sidebar(active){
  const nav=sections.map(([label,links])=>'<div class="nav-group"><small>'+label+'</small>'+links.map(([url,title,kind])=>'<a href="'+url+'"'+(url===active?' aria-current="page"':'')+'>'+icon(kind)+'<span>'+title+'</span></a>').join('')+'</div>').join('');
  return '<aside class="sidebar navbar" aria-label="Central de controle"><a class="brand navbar-brand" href="/admin"><span class="control-mark">M</span><span class="control-brand"><strong>MECCARTPLACE</strong><small>Control workspace</small></span></a><nav aria-label="Administração">'+nav+'</nav><div class="sidebar-bottom"><label class="theme-label" for="control-theme">Aparência</label><select id="control-theme" class="form-select" aria-label="Tema do painel"><option value="light">Claro</option><option value="dark">Escuro</option><option value="system">Sistema</option></select><a class="store" href="/">Abrir vitrine <span aria-hidden="true">↗</span></a><a class="store logout" href="/admin/logout">Sair <span aria-hidden="true">→</span></a></div></aside>';
}
