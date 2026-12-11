import { sidebar } from '../../lib/admin-shell.js';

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
</head><body>${sidebar('/admin/equipe')}<main>
<header class="page-header">
  <div><h1>Ecossistema de IA</h1><p>Clique em qualquer especialista para ver seus detalhes, entregas e gráfico em pizza em tempo real.</p></div>
  <div class="actions">
    <button id="team-refresh" type="button" class="btn btn-outline-secondary">Atualizar</button>
    <button id="team-run-all" type="button" class="btn btn-primary">Executar ecossistema agora</button>
  </div>
</header>
<section class="team-hero" aria-label="Status do Ecossistema de IA">
  <div class="team-hero-status">
    <span class="team-pill" id="team-provider-pill" data-state="idle"><span class="team-dot"></span><span id="team-provider-status">Verificando conexão…</span></span>
    <span class="team-pill" id="team-active-count">0/8 ativas</span>
  </div>
  <p class="hint" style="margin:0">Sincronização automática a cada 5 min via Worker · clique em uma IA abaixo para inspecionar.</p>
</section>
<p id="team-message" role="status"></p>
<div id="team-cards" class="team-grid"></div>
<section id="agent-inspector" class="agent-inspector" hidden aria-live="polite"></section>
<section class="card panel" id="team-proposals-panel">
  <div class="panel-header">
    <div><h2>Conselho Unânime de Fotos &amp; Consenso</h2><p class="hint">Edições de fotos exigem unanimidade (5/5 votos) do Conselho; novos produtos exigem maioria (3 votos). A publicação depende da aprovação da administração.</p></div>
  </div>
  <div id="team-proposals" class="team-feed"></div>
</section>
<section class="card panel" id="team-conversations-panel">
  <div class="panel-header">
    <div><h2>Ecossistema de Conversas (Agente ↔ Agente)</h2><p class="hint">Troca de recomendações, pesquisas de fotos e pareceres em tempo real entre os especialistas.</p></div>
  </div>
  <div id="team-conversations" class="team-feed"></div>
</section>
<section class="card panel">
  <div class="panel-header">
    <div><h2>Diário de trabalho do ecossistema</h2><p class="hint">Entregas recentes de pesquisa, campanhas, publicações automáticas e análises.</p></div>
  </div>
  <div class="team-filters" id="team-filters" role="group" aria-label="Filtrar por agente"></div>
  <div id="team-logs" class="team-feed"></div>
</section>
</main></body></html>`, { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
}
