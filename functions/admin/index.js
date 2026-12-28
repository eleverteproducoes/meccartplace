import { PANEL_PREVIEW, previewQuickActions } from '../../assets/panel-navigation-model.js';
import { operationRail } from '../../lib/operation-nav.js';
﻿import { sidebar, workspaceLinks } from '../../lib/admin-shell.js';
const trafficPeriods=`<fieldset class="periods dashboard-periods">
      <legend>Período dos indicadores de tráfego</legend>
      <label><input type="radio" name="period" value="1"><span>1 h</span></label>
      <label><input type="radio" name="period" value="6"><span>6 h</span></label>
      <label><input type="radio" name="period" value="24" checked><span>24 h</span></label>
    </fieldset>`;
const trafficStatus='<p id="status" class="dashboard-live" role="status">Carregando indicadores…</p>';
const legacyFunnel=`    <section class="card panel funnel-card" id="funil-operacional" aria-label="Funil guiado de operação">
    <div class="panel-header">
      <div>
        <h2>Funil guiado · Da coleta à publicação</h2>
        <p id="funnel-summary" class="hint" role="status">Carregando estado das 4 etapas…</p>
      </div>
      <button type="button" id="funnel-refresh" class="btn btn-outline-secondary btn-sm">Atualizar funil</button>
    </div>
    <div class="funnel-grid">
      <article class="funnel-step" data-funnel-step="1" data-state="idle">
        <div class="funnel-step-top"><span class="funnel-num">ETAPA 01</span><span class="funnel-badge status-badge status-badge--insufficient">Verificando…</span></div>
        <h3>Coleta &amp; Histórico (D1)</h3>
        <p class="funnel-detail">Lê até 3 referências públicas por ciclo (6h) sem repetir preço no mesmo dia.</p>
        <a class="btn btn-outline-secondary btn-sm" href="/admin/ofertas#ofertas-vitrine">Consultar ofertas</a>
      </article>
      <article class="funnel-step" data-funnel-step="2" data-state="idle">
        <div class="funnel-step-top"><span class="funnel-num">ETAPA 02</span><span class="funnel-badge status-badge status-badge--insufficient">Busca paga: OFF</span></div>
        <h3>Análise Gemini (JSON)</h3>
        <p class="funnel-detail">Avalia histórico local e retorna status, faixa observada e fontes validadas no D1.</p>
        <a class="btn btn-outline-secondary btn-sm" href="/admin/inteligencia#prioridades">Ver diagnóstico</a>
      </article>
      <article class="funnel-step" data-funnel-step="3" data-state="idle">
        <div class="funnel-step-top"><span class="funnel-num">ETAPA 03</span><span class="funnel-badge status-badge status-badge--insufficient">Verificando…</span></div>
        <h3>Aprovação do Conselho</h3>
        <p class="funnel-detail">Revisão humana antes de liberar produto ou criativo (trava se dados insuficientes).</p>
        <a class="btn btn-outline-secondary btn-sm" href="/admin/revisoes#propostas">Abrir revisões</a>
      </article>
      <article class="funnel-step" data-funnel-step="4" data-state="idle">
        <div class="funnel-step-top"><span class="funnel-num">ETAPA 04</span><span class="funnel-badge status-badge status-badge--insufficient">Aguardando 1–3</span></div>
        <h3>Criativo &amp; Publicação</h3>
        <p class="funnel-detail">Libera material da Maya e Sala de Publicação após aprovação das etapas anteriores.</p>
        <a class="btn btn-primary btn-sm" href="/admin/publicacao">Ir para publicação</a>
      </article>
    </div>
  </section>
`;
const steps=[
 ['Coleta','/admin/ofertas#ofertas-vitrine','O histórico registra checagens de ofertas, sem repetir a mesma cotação no mesmo dia.'],
 ['Análise','/admin/financeiro?aba=inteligencia#prioridades','O parecer usa os registros disponíveis. A busca paga não é usada neste fluxo.'],
 ['Aprovação','/admin/aprovacoes#propostas','Cada proposta requer revisão e, quando aplicável, dados do anúncio conferidos.'],
 ['Publicação','/admin/publicacao#decisoes-publicacao','Só versões liberadas seguem para a escolha de canal.'],
];
const compactFunnel=()=>`<section class="dashboard-funnel" id="funil-operacional" aria-label="Funil guiado de operação">
 <div class="panel-header"><div><h2>Funil da operação</h2><p id="funnel-summary" class="hint" role="status">Verificando…</p></div>
 <button type="button" id="funnel-refresh" class="btn btn-outline-secondary btn-sm">Atualizar funil</button></div>
 <ol class="dashboard-funnel-strip">${steps.map(([label,href],i)=>`<li data-funnel-step="${i+1}" data-state="idle">
 <a href="${href}"><strong>${label}</strong><span class="funnel-badge clean-badge" data-clean-tone="waiting">Verificando…</span></a></li>`).join('')}</ol>
 <details class="clean-card-details"><summary>Como funciona</summary><ul>
 ${steps.map(([label,,hint],i)=>`<li><strong>${label}:</strong> <span id="funnel-note-${i+1}">${hint}</span></li>`).join('')}</ul></details>
</section>`;

export function onRequestGet({request}={}) {
  const preview = request?.url && new URL(request.url).origin === PANEL_PREVIEW;
  return new Response(`<!doctype html>
<html lang="pt-BR" data-bs-theme="light">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${preview?'Comando':'Painel de controle'} | MECCARTPLACE</title>
<link rel="icon" href="/assets/favicon.svg" type="image/svg+xml">
<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/@tabler/core@1.8.2/dist/css/tabler.min.css">
<link rel="stylesheet" href="/assets/admin.css">
<link rel="stylesheet" href="/assets/executive.css">
<link rel="stylesheet" href="/assets/dashboard.css">
${preview ? '<link rel="stylesheet" href="/assets/affiliate-overview.css"><script type="module" src="/assets/affiliate-overview.js"></script>' : ''}
${preview ? '<script type="module" src="/assets/admin-workdesk.js"></script>' : ''}
<script src="/assets/operation-audit.js" type="module"></script>
<script src="/assets/admin.js" defer></script>
<script type="module" src="/assets/traffic-sources-panel.js"></script><link rel="stylesheet" href="/assets/traffic-sources-panel.css">
<script src="/assets/operator-queue.js" type="module"></script>
<script src="/assets/admin-funnel.js" defer></script><script src="/assets/admin-theme.js"></script></head>
<body class="layout-fluid">
${sidebar('/admin',{appPreview:preview})}
<main id="visao-geral"${preview?' class="dashboard-clean"':''}>
  <header class="page-header dashboard-header">
    <div class="dashboard-title">
      <p class="dashboard-eyebrow">MECCARTPLACE · CENTRAL DE GESTÃO</p>
      <h1>${preview?'Comando':'Painel de controle'}</h1>
${preview?'':'<p class="dashboard-intro">Acompanhe operação, aprovações, tráfego e ações pendentes em um só lugar.</p>'}
      ${preview?'':trafficStatus}
    </div>
    ${preview?'':trafficPeriods}
  </header>
${preview?`<nav class="command-quick" id="command-quick" aria-label="Ações rápidas do Comando">
 ${previewQuickActions.map(({key,title,href,detail})=>`<a class="command-action clean-card" href="${href}" data-quick-action="${key}">
  <span class="command-action-label clean-card-top"><strong>${title}</strong><span class="clean-badge" data-quick-state data-clean-tone="waiting">Carregando</span></span>
  <span class="command-count clean-card-value" data-quick-count aria-live="polite">…</span>
  <span class="command-action-detail" data-quick-detail>${detail}</span></a>`).join('')}
 </nav>`:''}
${preview?compactFunnel():''}
${preview?`<section id="affiliate-overview" class="affiliate-overview" aria-labelledby="affiliate-overview-title">
 <header class="affiliate-overview-heading"><div><h2 id="affiliate-overview-title">Resultados dos afiliados</h2><p id="affiliate-overview-status" role="status">Consultando relatórios.</p></div>
 <div class="affiliate-controls"><label for="affiliate-period">Período</label><select id="affiliate-period" class="form-select" disabled aria-label="Período dos relatórios"><option>Carregando</option></select><button id="affiliate-overview-refresh" type="button" class="btn btn-outline-secondary">Atualizar</button></div></header>
 <div class="affiliate-graphs">
 <article class="affiliate-graph"><h3>Visualizações</h3><div id="affiliate-views"></div></article>
 <article class="affiliate-graph"><h3>Cliques nos links</h3><div id="affiliate-clicks"></div></article>
 <article class="affiliate-graph"><h3>Comissões recebidas · últimos 7 dias</h3><div id="affiliate-week"></div></article>
 <article class="affiliate-graph"><h3>Comissões recebidas · mês atual</h3><div id="affiliate-month"></div></article>
 </div><div class="affiliate-links"><a href="/admin/conexoes#metricas-redes">Relatórios das redes</a><a href="/admin/financeiro#lancamentos">Lançamentos financeiros</a><a href="/admin/publicacao?aba=campanhas#conciliacao">Conciliar vendas e comissões</a></div>
 </section>`:''}
${workspaceLinks([...(preview ? [['acoes','O que fazer agora']] : []),['comando','Comando'],['auditoria','Auditoria'],['visao-operacional', 'Operação'], ['trafego', 'Tráfego'], ['produtos', 'Produtos']])}

${preview ? `<section id="acoes" class="desk-panel" aria-labelledby="desk-title">
  <header class="desk-heading"><div><p class="dashboard-eyebrow">CENTRAL DE AÇÕES</p><h2 id="desk-title">O que fazer agora</h2>
  <p id="desk-status" role="status" class="hint">Buscando evidências e revisões…</p></div>
  <button type="button" id="desk-refresh" class="btn btn-outline-secondary">Atualizar fila</button></header>
  <div class="desk-grid">
   <section class="card panel desk-section"><h3>O que revisar</h3><div id="desk-review"><p class="hint">Carregando…</p></div></section>
   <section class="card panel desk-section"><h3>O que está bloqueado</h3><div id="desk-blocked"><p class="hint">Carregando…</p></div></section>
   <section class="card panel desk-section"><h3>O que mudou</h3><div id="desk-changes"><p class="hint">Carregando…</p></div></section>
  </div>
  <p class="hint"><a class="desk-link" href="/admin/sala#fila-de-decisoes">Ver todas as decisões no Conselho</a></p>
 </section>` : ''}
${preview?'':legacyFunnel}
  <section id="comando" aria-label="Centro de comando executivo">
    <div class="exec-top dashboard-command-head">
      <div><h2>Resumo da operação</h2><p id="exec-status" class="hint" role="status">Consolidando indicadores…</p></div>
      <div class="dashboard-command-actions">
        <a class="btn btn-outline-danger" data-intent="critical" href="#piloto-automatico">⚠ Freio de emergência</a>
        <button id="exec-refresh" type="button" class="btn btn-outline-secondary">Atualizar resumo</button>
      </div>
    </div>
    <nav class="dashboard-shortcuts" aria-label="Atalhos de análise">

      <a class="btn btn-outline-secondary" href="/admin/inteligencia#previsoes">Previsões de cliques</a>
      <a class="btn btn-outline-secondary" href="/admin/inteligencia#simulador">Simular cenários</a>
    </nav>
    <div id="exec-cards" class="exec-kpi-grid admin-skeleton" role="group" aria-label="Indicadores da operação"></div>
    <div class="exec-columns dashboard-exec-columns">
    <section class="card panel"><h2>O que precisa de atenção</h2><div id="exec-actions"></div></section>
    <section class="card panel"><h2>Oportunidades e decisões</h2><div id="exec-next"></div></section>
    </div>
    <p class="hint mt-3">O período de tráfego não altera o mês de caixa em São Paulo.</p>
  </section>
  <section id="auditoria">
   ${preview?'<div class="card panel" id="editorial-cycle"></div><script type="module" src="/assets/editorial-cycle.js"></script>':''}
    <div class="exec-top"><div><h2>Auditoria interna</h2><p class="hint" role="status" id="audit-status">Consultando verificações…</p><p class="hint" id="audit-summary"></p></div><button type="button" id="audit-refresh" class="btn btn-outline-secondary">Verificar agora</button></div>
    <div class="exec-columns">
     <section class="card panel"><h2>Diagnóstico</h2><div id="audit-results"></div></section>
     <section class="card panel">
      <h2>Recuperação de métricas</h2>
      <p id="audit-state" class="mt-2"></p>
${preview?`      <div class="clean-card-actions"><button id="audit-toggle" class="btn btn-outline-secondary" disabled>Configurar recuperação</button><button id="audit-repair" class="btn btn-primary" disabled>Recuperar agora</button></div>
      <details class="clean-card-details"><summary>Como funciona</summary><p>Recupera até 10 registros ausentes por ciclo a partir do diário de 80 execuções. Preserva avaliações existentes. O diário não recupera avaliações nem a orientação usada pelo agente.</p>
      <p>O freio de emergência bloqueia reparos. As demais ocorrências exigem revisão humana.</p></details>
      <details class="clean-card-details"><summary>Histórico de ações</summary><div id="audit-history"></div></details>
`:`      <p>Recupera até 10 registros ausentes por ciclo a partir do diário de 80 execuções. Preserva avaliações existentes. Uma avaliação perdida ou a orientação usada pelo agente não podem ser reconstruídas pelo diário.</p>
      <div class="d-flex flex-wrap gap-2"><button id="audit-toggle" class="btn btn-primary" disabled>Configurar recuperação</button><button id="audit-repair" class="btn btn-outline-secondary" disabled>Recuperar agora</button></div>
      <p class="hint mt-3">O freio de emergência bloqueia reparos. As demais ocorrências exigem revisão humana.</p>
      <h3 class="mt-4">Histórico de ações</h3><div id="audit-history"></div>
`}
    </section>
    </div>
  </section>
  ${preview?`<details class="clean-card-details dashboard-operation-rail" data-workspace-for="visao-operacional"><summary>Etapas da operação</summary>${operationRail('')}</details>`:''}
  <nav class="mc-flow" aria-label="Da oferta à divulgação" data-workspace-for="visao-operacional">
    <a href="/admin/editor#catalogo"><small>01</small>Produtos</a>
    <a href="/admin/ofertas#comparar"><small>02</small>Comparar ofertas</a>
    <a href="/admin/marketing#campanhas"><small>03</small>Campanhas</a>
    <a href="/admin/criativos#criar-criativo"><small>04</small>Criar conteúdo</a>
    <a href="/admin/publicacao#editar-criativo"><small>05</small>Preparar publicação</a>
  </nav>
  <div class="quick-actions dashboard-quick-actions" ${preview ? 'data-workspace-for="trafego"' : ''} role="group" aria-label="Ações rápidas"><button type="button" id="refresh-now" class="btn btn-outline-secondary">Atualizar métricas</button><button type="button" id="export-report" class="btn btn-outline-secondary" disabled>Exportar CSV</button></div>
  <section data-workspace-for="visao-operacional" id="piloto-automatico" class="card panel" style="margin-bottom:18px">
    <div class="panel-header">
      <div><h2>Piloto automático</h2><p id="autopilot-status" class="hint" role="status">Carregando configuração…</p></div>
      <button type="button" id="autopilot-stop" class="btn btn-danger" disabled>Freio de Emergência</button>
    </div>
    <form id="autopilot-form">
      <fieldset id="autopilot-fields" disabled>
        <div class="quick-actions">
          <label class="form-check form-switch"><input class="form-check-input" type="checkbox" name="auto_approve_low_risk"><span class="form-check-label">Aprovar baixo risco</span></label>
          <label class="form-check form-switch"><input class="form-check-input" type="checkbox" name="auto_schedule_creatives"><span class="form-check-label">Preparar lembrete de criativo</span></label>
          <label class="form-check form-switch"><input class="form-check-input" type="checkbox" name="auto_pause_broken_offers"><span class="form-check-label">Pausar campanhas e criativos de ofertas com falha confirmada</span></label>
        </div>
        <details>
          <summary>Regras da Loja</summary>
          <div class="row g-2 mb-3">
            <label class="col-sm-6 col-lg-3">Limite diário de ações automáticas<input class="form-control" type="number" name="max_daily_posts" min="0" max="20" required></label>
            <label class="col-sm-6 col-lg-3">Ticket mínimo (R$)<input class="form-control" inputmode="decimal" name="minTicket" maxlength="10"></label>
            <label class="col-sm-6 col-lg-3">Plataforma preferida<select class="form-select" name="preferredPlatform"><option value="">Sem preferência</option><option value="magalu">Magalu</option><option value="facebook">Facebook</option><option value="instagram">Instagram</option><option value="mercadolivre">Mercado Livre</option><option value="amazon">Amazon</option><option value="shopee">Shopee</option><option value="tiktok">TikTok</option><option value="youtube">YouTube</option></select></label>
            <label class="col-sm-6 col-lg-3">Tom de voz<input class="form-control" name="voice" maxlength="240"></label>
          </div>
        </details>
        <button type="submit" class="btn btn-primary">Salvar regras</button>
      </fieldset>
    </form>
  </section>
  <section data-workspace-for="visao-operacional" class="card panel" style="margin-bottom:18px" aria-labelledby="bulletin-title">
    <h2 id="bulletin-title">Boletim Único Diário</h2>
    <div id="operator-bulletin" aria-live="polite"><p class="hint">Carregando atividade de hoje…</p></div>
  </section>
  <section id="visao-operacional" class="card panel" style="margin-bottom:18px">
    <div class="panel-header">
      <div><h2>Visão operacional</h2><p id="operator-status" class="hint" role="status">Carregando sequência operacional…</p></div>
      <button type="button" id="operator-refresh" class="btn btn-outline-secondary btn-sm">Atualizar operação</button>
    </div>
    <div id="operator-pipeline" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(175px,1fr));gap:10px;margin-bottom:14px"></div>
    <div id="operator-queue" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:12px"></div>
  </section>
  <div class="metrics" data-workspace-for="trafego">
    <section class="card"><h2>Visualizações</h2><strong id="views">—</strong><p id="view-change">No período selecionado</p></section>
    <section class="card"><h2>Cliques em ofertas</h2><strong id="clicks">—</strong><p id="click-change">No período selecionado</p></section>
    <section class="card"><h2>Cliques por 100 visualizações</h2><strong id="click-rate">—</strong><p>Pode incluir cliques repetidos</p></section>
    <section class="card"><h2>Visualizações recentes</h2><strong id="recent">—</strong><p>Últimos 5 minutos</p></section>
  </div>
  <section class="card panel chart" id="trafego">
    <div class="panel-header">
      <div><h2>Tráfego ao longo do tempo</h2><p id="chart-period">Horário de São Paulo</p>${preview?trafficStatus:''}</div>
      <p class="legend"><span class="views">●</span> Visualizações <span class="clicks">●</span> Cliques</p>
    </div>
    ${preview?trafficPeriods:''}
    <div class="chart-frame">
      <svg id="activity" viewBox="0 0 720 252" role="img" aria-label="Evolução de visualizações e cliques"></svg>
    </div>
    <p id="empty-chart" hidden>Nenhuma atividade registrada neste período.</p>
  </section>
  <section class="card panel" id="traffic-sources-panel" data-workspace-for="trafego" aria-labelledby="traffic-sources-title">
    <div class="panel-header"><div><h2 id="traffic-sources-title">Origem dos cliques · últimos 7 dias</h2><p>Cliques de saída em ofertas, não vendas nem pessoas únicas.</p></div><button class="btn btn-outline-secondary" type="button" id="traffic-sources-refresh">Atualizar canais</button></div>
    <p id="traffic-sources-status" role="status">Atribuição ainda não consultada.</p>
    <div id="traffic-sources-grid" class="traffic-sources-grid"></div>
  </section>
  <div class="distribution" data-workspace-for="produtos">
    <section class="card panel"><h2>Cliques por produto</h2><div id="product-pie" class="pie"></div></section>
    <section class="card panel"><h2>Cliques por categoria</h2><div id="category-pie" class="pie"></div></section>
  </div>
  <section class="card panel products" id="produtos">
    <div class="panel-header"><div><h2>Desempenho por produto</h2><p>Produtos ordenados pelo número de cliques no período.</p></div></div>
    <table class="table table-vcenter">
      <thead><tr><th scope="col">Produto</th><th scope="col">Cliques</th><th scope="col">Participação</th></tr></thead>
      <tbody id="product-rows"></tbody>
    </table>
  </section>
  <footer>O tráfego atualiza a cada 15 segundos. O resumo operacional é atualizado ao abrir esta página ou clicar em “Atualizar resumo”.</footer>
</main>
</body></html>`, { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
}


