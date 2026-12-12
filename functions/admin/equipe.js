import { sidebar, workspaceLinks } from '../../lib/admin-shell.js';

export function onRequestGet() {
  return new Response(`<!doctype html><html lang="pt-BR" data-bs-theme="light"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Ecossistema de IA | MECCARTPLACE</title>
<link rel="icon" href="/assets/favicon.svg">
<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/@tabler/core@1.8.2/dist/css/tabler.min.css">
<link rel="stylesheet" href="/assets/admin.css">
<link rel="stylesheet" href="/assets/team.css">
<script src="/assets/admin-theme.js"></script>
<script src="/assets/team.js" defer></script>
</head><body>${sidebar('/admin/equipe')}<main id="admin-content" class="team-page" tabindex="-1">
<header class="page-header">
  <div><h1>Agentes de IA</h1><p>Acompanhe as entregas, ajuste as rotinas e abra as ferramentas de cada especialista.</p></div>
  <div class="actions">
    <button id="team-refresh" type="button" class="btn btn-outline-secondary">Atualizar</button>
    <button id="team-run-all" type="button" class="btn btn-primary" disabled>Executar rodada</button>
  </div>
</header>
${workspaceLinks([['especialistas','Especialistas'],['team-proposals-panel','Propostas'],['team-conversations-panel','Conversas'],['diario','Diário']])}
<section class="team-hero" aria-label="Status do Ecossistema de IA">
  <div class="team-hero-status">
    <span class="team-pill" id="team-provider-pill" data-state="idle"><span class="team-dot"></span><span id="team-provider-status">Verificando conexão…</span></span>
    <span class="team-pill" id="team-active-count">Contando agentes…</span>
  </div>
  <a class="btn btn-outline-secondary" href="/admin/revisoes#propostas">Revisar propostas</a>
</section>
<p id="team-message" role="status"></p>
<section id="especialistas" aria-labelledby="specialists-title">
  <div class="panel-header specialists-toolbar">
    <div><h2 id="specialists-title">Especialistas</h2><p id="team-result-count" role="status"></p></div>
    <div class="actions">
      <input id="team-search" type="search" class="form-control" aria-label="Buscar agente por nome ou função" placeholder="Buscar agente">
      <select id="team-state" class="form-select" aria-label="Filtrar situação dos agentes">
        <option value="all">Todos</option><option value="enabled">Ativos</option><option value="paused">Pausados</option>
        <option value="attention">Com alerta</option>
      </select>
    </div>
  </div>
  <div class="team-workspace">
    <div id="team-cards" class="team-grid" role="group" aria-label="Escolher agente"></div>
    <div class="team-detail">
      <section id="agent-inspector" class="agent-inspector" hidden tabindex="-1" aria-label="Detalhes do agente"></section>
      <p id="team-detail-empty" class="team-detail-empty" hidden>Selecione um agente para ver seus indicadores e entregas.</p>
    </div>
  </div>
</section>
<section class="card panel" id="team-proposals-panel">
  <div class="panel-header">
    <div><h2>Propostas e votos do Conselho</h2><p class="hint">Edições de fotos exigem unanimidade (5/5 votos) do Conselho; novos produtos exigem maioria (3 votos). O CEO delibera depois dos votos e pareceres. A publicação depende da aprovação da administração.</p></div>
  </div>
  <div class="team-feed-toolbar">
    <select id="team-proposal-state" class="form-select" aria-label="Filtrar situação das propostas">
      <option value="">Todas as situações</option>
    </select>
    <a class="btn btn-outline-secondary" href="/admin/revisoes#propostas">Abrir fila de revisão</a>
  </div>
  <div class="team-feed-layout">
    <div id="team-proposals" class="team-feed team-entry-list" role="group" aria-label="Propostas recentes"></div>
    <section id="team-proposals-detail" class="team-entry-detail" tabindex="0" aria-label="Detalhes da proposta" hidden></section>
  </div>
</section>
<section class="card panel" id="team-conversations-panel">
  <div class="panel-header">
    <div><h2>Conversas entre agentes</h2><p class="hint">Acompanhe as mensagens recentes por assunto.</p></div>
  </div>
  <div class="team-feed-toolbar">
    <input id="team-conversation-search" type="search" class="form-control" aria-label="Buscar conversa por assunto ou agente" placeholder="Buscar assunto ou agente">
    <a class="btn btn-primary" href="/admin/sala#chat-form">Conversar com o Conselho</a>
  </div>
  <div class="team-feed-layout">
    <div id="team-conversations" class="team-feed team-entry-list" role="group" aria-label="Assuntos recentes"></div>
    <section id="team-conversations-detail" class="team-entry-detail" tabindex="0" aria-label="Mensagens da conversa" hidden></section>
  </div>
</section>
<section id="diario" class="card panel">
  <div class="panel-header">
    <div><h2>Diário de trabalho</h2><p class="hint">Entregas recentes de pesquisa, campanhas e análises.</p></div>
  </div>
  <div class="team-filters" id="team-filters" role="group" aria-label="Filtrar por agente"></div>
  <div class="team-feed-layout">
    <div id="team-logs" class="team-feed team-entry-list" role="group" aria-label="Entregas recentes"></div>
    <section id="team-logs-detail" class="team-entry-detail" tabindex="0" aria-label="Detalhes da entrega" hidden></section>
  </div>
</section>
</main></body></html>`, { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
}
