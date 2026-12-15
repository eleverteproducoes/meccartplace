import { renderAdminWorkspace } from '../../lib/admin-views.js';
import { onRequestGet as renderConselho } from './sala.js';
import { onRequestGet as renderRecomendacoes } from './recomendacoes.js';
import { MARKET_PREVIEW } from '../../lib/market-radar.js';
﻿import { sidebar, workspaceLinks } from '../../lib/admin-shell.js';

function renderOwn({request}={}) {
  const marketPreview=Boolean(request&&new URL(request.url).origin===MARKET_PREVIEW);
  return new Response(`<!doctype html><html lang="pt-BR" data-bs-theme="light"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Ecossistema de IA | MECCARTPLACE</title>
<link rel="icon" href="/assets/favicon.svg">
<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/@tabler/core@1.8.2/dist/css/tabler.min.css">
<link rel="stylesheet" href="/assets/admin.css">
<link rel="stylesheet" href="/assets/team.css">
<script src="/assets/admin-theme.js"></script>
<script type="module" src="/assets/commercial-trials.js"></script><script type="module" src="/assets/performance.js"></script><script src="/assets/team.js" defer></script>
</head><body>${sidebar('/admin/equipe',{marketPreview})}<main id="admin-content" class="team-page" ${marketPreview?'data-role-radars':''} tabindex="-1">
<header class="page-header">
  <div><h1>Agentes de IA</h1><p>Acompanhe as entregas, ajuste as rotinas e abra as ferramentas de cada especialista.</p></div>
  <div class="actions">
    ${marketPreview?'<a href="/admin/radares-agentes" class="btn btn-outline-primary">Radares por função</a> <a href="/admin/bases-agentes" class="btn btn-outline-primary">Bases dos Agentes</a>':''}
    <button id="team-refresh" type="button" class="btn btn-outline-secondary">Atualizar</button>
    <button id="team-run-all" type="button" class="btn btn-primary" disabled>Executar rodada</button>
  </div>
</header>
${workspaceLinks([['especialistas','Especialistas'],['desempenho','Metas e aprendizado'],['laboratorio','Testes comerciais'],['team-proposals-panel','Propostas'],['team-conversations-panel','Conversas'],['diario','Diário']])}
<section class="team-hero" aria-label="Status do Ecossistema de IA">
  <div class="team-hero-status">
    <span class="team-pill" id="team-provider-pill" data-state="idle"><span class="team-dot"></span><span id="team-provider-status">Verificando conexão…</span></span>
    <span class="team-pill" id="team-active-count">Contando agentes…</span>
  </div>
  
</section>
<p id="team-message" role="status"></p>
<section class="card panel" id="laboratorio">
<div class="panel-header"><h2>Testes comerciais</h2><button id="trial-refresh" class="btn btn-outline-secondary">Atualizar resultados</button></div>
<p>Compare dois links exclusivos. Mantenha produto, canal, meio e data iguais. Distribua as versões em condições semelhantes e altere um elemento por vez.</p>
<div class="d-flex gap-2 flex-wrap mb-3"><a href="/admin/marketing#campanhas" class="btn btn-primary">Preparar campanhas</a><a href="/admin/marketing#experimentos" class="btn btn-outline-secondary">Caderno de Experimentos</a><a href="/admin/financeiro#lancamentos" class="btn btn-outline-secondary">Conciliar receitas e custos</a></div>
<p id="trial-msg" role="status"></p>
<form id="trial-form">
<div class="row g-2"><label class="col-md-6">Agente responsável<select class="form-select" id="trial-agent" required></select></label>
<label class="col-md-6">Elemento em teste<select class="form-select" id="trial-kind" required></select></label></div>
<div class="border rounded p-3 my-3" id="trial-tip" aria-live="polite"></div>
<div class="row g-2"><label class="col-md-6">A · Controle<select class="form-select" id="trial-a" required></select></label><label class="col-md-6">B · Variação<select class="form-select" id="trial-b" required></select></label></div>
<p id="trial-help" class="hint"></p>
<label class="d-block">Hipótese e diferença entre A e B<textarea class="form-control" id="trial-text" maxlength="400" required></textarea></label>
<button class="btn btn-primary my-3" id="trial-create" disabled>Aprovar comparação</button></form>
<details><summary>Critérios do CEO e limites da análise</summary><p>A aprovação reserva os dois links para este teste. Ative e encerre as campanhas em Marketing. Interromper a comparação mantém as campanhas intactas. Confira as condições e os custos antes de aceitar.</p>
<p>O saldo por visita considera comissões recebidas menos despesas pagas vinculadas. Cada lado precisa de 100 visitas, 20 cliques e 3 comissões recebidas, sem pendências. A exposição pode variar até duas vezes. Exigimos saldo positivo no melhor lado e diferença mínima de 10% desse saldo por visita. São critérios exploratórios, sem garantia estatística ou atribuição causal.</p>
<p>O modelo por agente e categoria estima a frequência de vantagem de B somando uma vitória e uma derrota ao histórico aceito. Muda a orientação após três testes válidos. Não treina o Gemini nem altera campanhas.</p></details>
<h3 class="mt-4">Revisão do CEO</h3><div id="trial-list"></div></section>
<section id="desempenho" class="card panel">
<div class="panel-header"><h2>Metas e aprendizado</h2><button type="button" class="btn btn-outline-secondary" id="perf-refresh">Atualizar indicadores</button></div>
<p id="perf-msg" role="status"></p><p class="hint" id="perf-summary"></p>
<div class="table-responsive"><table class="table"><thead><tr><th>Agente</th><th>Execuções OK / meta</th><th>Utilidade / meta</th><th>Avaliações</th></tr></thead><tbody id="perf-body"></tbody></table></div>
<label>Ver agente<select id="perf-agent" class="form-select"></select></label>
<div id="perf-info" class="mt-3"></div><div id="trial-performance" class="border rounded p-3"></div>
<form id="perf-settings" class="d-flex flex-wrap gap-3 align-items-end my-3">
<label>Meta em 30 dias<input required id="perf-target" type="number" min="1" max="10000" class="form-control"></label>
<label>Utilidade mínima (%)<input required id="perf-quality" type="number" min="1" max="100" class="form-control"></label>
<label><input id="perf-learning" type="checkbox"> Aprendizado ativo</label>
<button class="btn btn-primary">Salvar metas e aprendizado</button></form>
<details><summary>Como funciona o treinamento?</summary><p>As metas iniciais são 5 execuções OK e 80% de avaliações úteis. Uma execução OK pode ser uma verificação sem nova entrega. Avalie o resumo somente se houver evidência suficiente.</p>
<p>O modelo local usa até 200 avaliações por agente. A partir de 10 com ambas as respostas, prioriza revisões por situação, duração e orientação. Nas rotinas compatíveis, alterna duas orientações até obter ao menos 5 avaliações por opção e um sinal de preferência. Depois reserva 10% para explorar a alternativa. Pausar preserva o histórico e retoma as instruções originais nas próximas execuções compatíveis.</p></details>
<h3 class="mt-3">Revisar execuções recentes</h3><div id="perf-logs"></div></section>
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


export function onRequestGet(context={}){
 return renderAdminWorkspace(context,'/admin/equipe',{equipe:renderOwn,conselho:(context)=>renderConselho({...context,hideApprovalQueue:true}),recomendacoes:renderRecomendacoes},renderOwn);
}
