import { sidebar } from '../../lib/admin-shell.js';

export function onRequestGet() {
  return new Response(`<!doctype html><html lang="pt-BR" data-bs-theme="light"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Vitrine Story &amp; Reel | MECCARTPLACE</title>
<link rel="icon" href="/assets/favicon.svg">
<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/@tabler/core@1.8.2/dist/css/tabler.min.css">
<link rel="stylesheet" href="/assets/admin.css">
<link rel="stylesheet" href="/assets/team.css">
<link rel="stylesheet" href="/assets/creative-showcase.css">
<script src="/assets/admin-theme.js"></script>
<script type="module" src="/assets/creative-showcase.js"></script>
</head><body>${sidebar('/admin/vitrine-criativos')}<main class="workspace-page">
<header class="page-header">
  <div>
    <h1>Vitrine de Stories &amp; Reels em Tempo Real</h1>
    <p>Veja todos os Stories e Reels em 9:16 ao vivo, dê Play e aprove em 1 clique.</p>
  </div>
  <div class="actions">
    <a href="/admin/criativos" class="btn btn-primary">+ Pedir à Maya</a>
    <a href="/admin/publicacao" class="btn btn-outline-primary">Sala de Publicação</a>
  </div>
</header>
<p id="vit-status" role="status"></p>

<section class="card panel" style="margin-bottom:18px">
  <div class="vit-toolbar">
    <select id="vit-view-mode" class="form-select" aria-label="Modo da vitrine">
      <option value="reel">Pré-visualização: Reel animado (9:16)</option>
      <option value="story">Pré-visualização: Story PNG (9:16)</option>
    </select>
    <select id="vit-filter-status" class="form-select" aria-label="Filtrar por status">
      <option value="">Todos os status</option>
      <option value="pending_review">Em revisão</option>
      <option value="approved">Aprovados</option>
      <option value="published">Publicados</option>
    </select>
    <select id="vit-filter-trigger" class="form-select" aria-label="Filtrar por gatilho">
      <option value="">Todos os gatilhos</option>
      <option value="urgencia">Urgência &amp; Escassez</option>
      <option value="prova_social">Prova Social &amp; Autoridade</option>
      <option value="curiosidade">Curiosidade &amp; Gancho</option>
      <option value="beneficio">Benefício Direto</option>
      <option value="custo_beneficio">Custo-Benefício</option>
      <option value="reteste">Experimento A/B</option>
    </select>
    <button id="vit-play-all" type="button" class="btn btn-outline-primary">▶ Reproduzir todos</button>
    <button id="vit-stop-all" type="button" class="btn btn-outline-secondary">⏸ Pausar todos</button>
  </div>
</section>

<div class="vit-workspace">
  <div class="vit-picker">
    <label class="form-label" for="vit-entry">Criativo</label>
    <select id="vit-entry" class="form-select" disabled><option value="">Aguardando criativos</option></select>
  </div>
  <div id="vit-grid" class="vit-grid"></div>
</div>
</main></body></html>`, { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
}
