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
<script src="/assets/creative-showcase.js" defer></script>
</head><body>${sidebar('/admin/vitrine-criativos')}<main>
<header class="page-header">
  <div>
    <h1>Vitrine de Stories &amp; Reels em Tempo Real</h1>
    <p>Visualize todos os criativos produzidos pela Maya em moldura 9:16 ao vivo, filtre por gatilho ou status, reproduza os Reels e aprove ou publique com 1 clique.</p>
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

<div id="vit-grid" class="vit-grid"></div>
</main></body></html>`, { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
}
