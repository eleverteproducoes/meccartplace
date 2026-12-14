(() => {
  const tabs = {
    '/admin': [["comando","Comando"],["auditoria","Auditoria"],["visao-operacional","Operação"],["trafego","Tráfego"],["produtos","Produtos"]],
    '/admin/inteligencia': [["prioridades","Prioridades"],["previsoes","Previsões"],["simulador","Simulador"],["resumo-executivo","Resumo executivo"],["relatorios-executivos","Relatórios"]],
    '/admin/financeiro': [["pendencias","Pendências"],["ceo","Decisões do CEO"],["rentabilidade","Rentabilidade"],["caixa","Fluxo de caixa"],["meta","Meta mensal"],["lancamentos","Lançamentos"],["historico","Histórico"]],
    '/admin/equipe': [["especialistas","Especialistas"],["desempenho","Metas e aprendizado"],["laboratorio","Testes comerciais"],["team-proposals-panel","Propostas"],["team-conversations-panel","Conversas"],["diario","Diário"]],
    '/admin/parceiros': [["plataformas","Plataformas & Mídias"],["estoque","Catálogo & Estoque Futuro"],["interacoes","Interações dos Agentes"]],
    '/admin/sala': [["conversa-conselho","Conversar"],["mudancas-vitrine","Mudanças aplicadas"],["deliberacoes","Deliberações"]],
    '/admin/revisoes': [["propostas","Fila de revisão"],["ocorrencias","Ocorrências"]],
    '/admin/recomendacoes': [["acoes-recomendadas","Recomendações"],["importar-link","Importar produto"]],
    '/admin/criativos': [["editor-video","Editor 9:16"],["criar-criativo","Criar"],["cr-requests-panel","Pedidos dos agentes"],["criativos-salvos","Criativos"],["referencias","Referências"]],
    '/admin/publicacao': [["editar-criativo","Editor e prévia"],["resultado-publicacao","Simulação"],["agendamentos","Agendamentos"]],
    '/admin/marketing': [["campanhas","Campanhas"],["experimentos","Experimentos"],["oferta-instagram","Oferta para Instagram"],["desempenho","Desempenho"],["calendario","Calendário"]],
    '/admin/conexoes': [["agentes-sociais","Equipe de redes"],["instagram","Instagram"],["canais","Canais e conexões"]],
    '/admin/editor': [["catalogo","Produtos"],["importar","Importar"],["conteudo","Página inicial"],["aparencia","Aparência"],["marca","Identidade visual"],["painel","Visual do painel"],["seo","SEO e contato"],["midias","Mídias"],["versoes","Versões"]],
    '/admin/ofertas': [["comparar","Comparador inteligente"],["comparativo","Cotações"],["historico-precos","Histórico de preços"],["score","MECCARTPLACE Score"],["ofertas-vitrine","Ofertas da vitrine"]],
    '/admin/automacoes': [["rotinas","Rotinas"],["saude-worker","Saúde do Worker"],["execucoes","Histórico"],["copias-programadas","Cópias programadas"]],
    '/admin/seguranca': [["saude-plataforma","Saúde"],["backup-conteudo","Backup"],["publicacoes","Histórico de publicações"],["protecao","Proteção de acesso"]],
    '/admin/infraestrutura': [["diagnostico-ofertas","Automação de ofertas"],["servicos","Serviços do painel"]],
  };
  const get = id => document.getElementById(id);
  const menu = get('admin-navigation');
  const dialog = get('mc-finder');
  if (!menu || !dialog) return;
  const bar = document.querySelector('.mc-bar');
  const opener = get('mc-open');
  const input = get('mc-query');
  const results = get('mc-results');
  const groups = [...menu.querySelectorAll('details')];
  const editorialPreview=location.origin==='https://feature-control-theme.meccartplace.pages.dev';
  if(editorialPreview){
    const campaigns=menu.querySelector('a[href="/admin/marketing"]');
    if(campaigns){
      const editorial=campaigns.cloneNode(true);
      editorial.href='/admin/marketing#editorial';
      editorial.removeAttribute('aria-current');
      editorial.querySelector('span').textContent='Editorial orgânico';
      campaigns.before(editorial);
    }
  }
  const links = [...menu.querySelectorAll('a')];
  const path = location.pathname.replace(/\/$/, '');
  const mobile = matchMedia('(max-width: 760px)');
  const footer = document.querySelector('.sidebar-bottom');
  const preview = location.hostname.endsWith('.meccartplace.pages.dev');
  if (preview) {
    tabs['/admin'].unshift(['acoes','O que fazer agora']);
    tabs['/admin/marketing'].unshift(['conciliacao','Conciliação de afiliados']);
    tabs['/admin/ofertas'].unshift(['fontes-alternativas','Fontes alternativas']);
    tabs['/admin/sala'].unshift(['fila-de-decisoes','Fila de decisões']);
  }
  const normalize = s => s.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().trim();
  const section = a => a.closest('details').querySelector('summary').textContent;
  function highlight() {
    const alias = {'#importar':'#catalogo','#aparencia':'#conteudo','#seo':'#conteudo','#versoes':'#conteudo'};
    const hash = path==='/admin/editor' ? alias[location.hash] || location.hash : location.hash;
    const current = links.find(a=>a.pathname===path && a.hash===hash)
      || links.find(a=>a.pathname===path);
    if (!current) return;
    for (const a of links) {
      if (a===current) a.setAttribute('aria-current','page');
      else a.removeAttribute('aria-current');
    }
    const group = current.closest('details');
    for (const item of groups) {
      if (item !== group && (item.classList.contains('mc-active') || !bar.dataset.ready)) item.open=false;
      item.classList.toggle('mc-active',item===group);
    }
    bar.dataset.ready='true';
    group.open = true;
    get('mc-area').textContent = section(current);
    const tab = path==='/admin/editor'
      ? [...document.querySelectorAll('.studio-tabs a')].find(a=>a.hash===(location.hash||'#catalogo'))
      : document.querySelector('main .workspace-nav a[aria-current]');
    const title = path==='/admin/editor' ? 'Studio' : path==='/admin' ? 'Visão geral' : current.textContent.trim();
    get('mc-current').textContent = tab&&tab.textContent.trim()!==title ? title+' / '+tab.textContent.trim() : title;
    if (tab) {
      const nav = tab.parentElement;
      if (nav.scrollWidth>nav.clientWidth) nav.scrollLeft+=tab.getBoundingClientRect().left-nav.getBoundingClientRect().left-12;
    }
  }
  const rows = links.map(a=>[a.getAttribute('href'),a.textContent.trim(),section(a),false]);
  for (const [route,entries] of Object.entries(tabs)) {
    const parent = links.find(a=>a.pathname===route);
    if (!parent) continue;
    for (const [id,title] of entries) {
      const href = route+'#'+id;
      if (!rows.some(r=>r[0]===href)) rows.push([href,title,route==='/admin/editor'?'Studio':parent.textContent.trim(),true]);
    }
  }
  if(location.origin==='https://feature-control-theme.meccartplace.pages.dev'){
    const registry=get('mc-operation-links');
    for(const a of registry?.content.querySelectorAll('[data-op-url]')||[]){
      const href=a.dataset.opUrl;
      const i=rows.findIndex(row=>row[0]===href);
      if(i>=0)rows.splice(i,1);
      rows.push([href,a.textContent.trim(),a.dataset.taskArea,false]);
    }
  }
  const aliases = {
    '/admin/financeiro':'comissões receita despesas inteligência comercial rentabilidade',
    '/admin/equipe':'agentes especialistas',
    '/admin/marketing':'afiliados utm links',
    '/admin/marketing#editorial':'curadoria recomendação legenda sem preço',
    '/admin/editor#catalogo':'catálogo itens',
    '/admin/editor#painel':'login tema',
    '/admin/editor#midias':'fotos imagens',
    '/admin/seguranca':'backup histórico',
    '/admin/conexoes':'instagram facebook oauth',
    '/admin/criativos':'vídeo story reel',
    '/admin/publicacao':'publicar agendar',
    '/admin/automacoes':'worker cron'
  };
  function search() {
    const query = normalize(input.value);
    results.replaceChildren();
    const bucket = new Map();
    for (const [href,title,area,sub] of rows) {
      if (!query && sub) continue;
      const words = normalize([title,area,href.slice(6),aliases[href]||''].join(' '));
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
      if(collapsible) group.open=(active&&section(active)===area)||(!active&&area==='Início');
      for (const [href,title] of entries) {
        const a=document.createElement('a');
        a.href=href;a.textContent=title;
        if(active?.getAttribute('href')===href) a.setAttribute('aria-current','page');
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