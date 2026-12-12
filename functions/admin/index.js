import { sidebar, sectionLinks } from '../../lib/admin-shell.js';
export function onRequestGet() {
  return new Response(`<!doctype html>
<html lang="pt-BR" data-bs-theme="light">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Visão geral | MECCARTPLACE</title>
<link rel="icon" href="/assets/favicon.svg" type="image/svg+xml">
<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/@tabler/core@1.8.2/dist/css/tabler.min.css">
<link rel="stylesheet" href="/assets/admin.css">
<script src="/assets/admin.js" defer></script>
<script src="/assets/admin-theme.js"></script></head>
<body class="layout-fluid">
${sidebar('/admin')}
<main id="visao-geral" tabindex="-1">
  <header class="page-header">
    <div>
      <h1>Visão geral</h1>
      <p id="status" role="status">Carregando métricas…</p>
    </div>
    <fieldset class="periods">
      <legend>Período</legend>
      <label><input type="radio" name="period" value="1"><span>1 h</span></label>
      <label><input type="radio" name="period" value="6"><span>6 h</span></label>
      <label><input type="radio" name="period" value="24" checked><span>24 h</span></label>
    </fieldset>
  </header>
${sectionLinks([['resumo-trafego','Indicadores'],['trafego','Evolução'],['produtos','Produtos']])}
  <nav class="workspace-shortcuts" aria-label="Atalhos operacionais">
    <a href="/admin/revisoes#propostas">Revisar propostas <span aria-hidden="true">→</span></a>
    <a href="/admin/inteligencia#prioridades">Ver prioridades <span aria-hidden="true">→</span></a>
    <a href="/admin/editor#catalogo">Gerenciar catálogo <span aria-hidden="true">→</span></a>
    <a href="/admin/ofertas">Verificar situação das ofertas <span aria-hidden="true">→</span></a>
  </nav>
  <div class="quick-actions">
    <button type="button" id="refresh-now" class="btn btn-outline-secondary">Atualizar métricas</button>
    <button type="button" id="export-report" class="btn btn-outline-secondary" disabled>Exportar CSV</button>
  </div>
  <div id="resumo-trafego" class="metrics">
    <section class="card"><h2>Visualizações</h2><strong id="views">—</strong><p id="view-change">No período selecionado</p></section>
    <section class="card"><h2>Cliques em ofertas</h2><strong id="clicks">—</strong><p id="click-change">No período selecionado</p></section>
    <section class="card"><h2>Cliques por 100 visualizações</h2><strong id="click-rate">—</strong><p>Pode incluir cliques repetidos</p></section>
    <section class="card"><h2>Visualizações recentes</h2><strong id="recent">—</strong><p>Últimos 5 minutos</p></section>
  </div>
  <section class="card panel chart" id="trafego">
    <div class="panel-header">
      <div><h2>Tráfego ao longo do tempo</h2><p id="chart-period">Horário de São Paulo</p></div>
      <p class="legend"><span class="views">●</span> Visualizações <span class="clicks">●</span> Cliques</p>
    </div>
    <div class="chart-frame">
      <svg id="activity" viewBox="0 0 720 252" role="img" aria-label="Evolução de visualizações e cliques"></svg>
    </div>
    <p id="empty-chart" hidden>Nenhuma atividade registrada neste período.</p>
  </section>
  <div class="distribution">
    <section class="card panel"><h2>Cliques por produto</h2><div id="product-pie" class="pie"></div></section>
    <section class="card panel"><h2>Cliques por categoria</h2><div id="category-pie" class="pie"></div></section>
  </div>
  <section class="card panel products" id="produtos">
    <div class="panel-header"><div><h2>Desempenho por produto</h2><p>Produtos ordenados pelo número de cliques no período.</p></div></div>
    <div class="table-responsive admin-table"><table class="table table-vcenter">
      <thead><tr><th scope="col">Produto</th><th scope="col">Cliques</th><th scope="col">Participação</th></tr></thead>
      <tbody id="product-rows"></tbody>
    </table></div>
  </section>
  <footer>O painel conta visualizações e cliques registrados pelo navegador. Atualização a cada 15 segundos.</footer>
</main>
</body></html>`, { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
}
