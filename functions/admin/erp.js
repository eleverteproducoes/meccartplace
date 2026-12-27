import { sidebar, workspaceLinks } from '../../lib/admin-shell.js';

export function onRequestGet() {
  return new Response(`<!doctype html><html lang="pt-BR" data-bs-theme="light"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Operação ERP | MECCARTPLACE</title>
<link rel="icon" href="/assets/favicon.svg">
<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/@tabler/core@1.8.2/dist/css/tabler.min.css">
<link rel="stylesheet" href="/assets/admin.css">
<script src="/assets/admin-theme.js"></script>
<script src="/assets/erp.js?v=erp-selection-1" defer></script>
</head><body>${sidebar('/admin/erp')}<main id="admin-content" tabindex="-1">
<header class="page-header">
  <div><h1>Operação ERP</h1><p>Controle técnico de sincronização D1, regras operacionais, ordens de serviço e decisões. Aprovar aqui não publica nas redes.</p></div>
  <div class="actions">
    <button id="erp-cycle" class="btn btn-primary" type="button">Conferir até 2 ofertas</button>
    <button id="erp-refresh" type="button" class="btn btn-outline-secondary">Atualizar</button>
  </div>
</header>
${workspaceLinks([['erp-sync-tab', 'Preços e sync'], ['erp-policies-tab', 'Regras'], ['erp-tasks-tab', 'Ordens de serviço'], ['erp-decisions-tab', 'Decisões']])}
<div id="erp-msg" role="status" class="alert alert-info d-none mb-3"></div>

<section id="erp-sync-tab" class="card panel">
  <div class="panel-header"><div><h2>Sincronização de preços</h2><p class="hint">Estado atual dos registros no D1. Para comparador completo, use Ofertas.</p></div></div>
  <div id="erp-sync" class="grid mb-3" aria-live="polite">Consultando registros…</div>
  <details open>
    <summary>Confirmar preço do anúncio atual</summary>
    <div class="grid mt-3">
      <label for="erp-prod">Produto da vitrine<select id="erp-prod" class="form-select"></select></label>
      <label for="erp-price">Preço (R$)<input id="erp-price" class="form-control" placeholder="ex: 171,00"></label>
      <button id="erp-confirm-price" type="button" class="btn btn-primary">Confirmar preço</button>
    </div>
  </details>
</section>

<section id="erp-policies-tab" class="card panel">
  <div class="panel-header"><h2>Regras da operação</h2></div>
  <div class="table-responsive"><table class="table table-vcenter"><thead><tr><th>Regra</th><th>Valor</th><th>Descrição</th><th></th></tr></thead><tbody id="erp-policies"></tbody></table></div>
</section>

<section id="erp-tasks-tab" class="card panel">
  <div class="panel-header"><h2>Ordens de serviço</h2></div>
  <div class="table-responsive"><table class="table table-vcenter"><thead><tr><th>Área</th><th>Tipo</th><th>Alvo</th><th>Situação</th><th>Erro</th><th></th></tr></thead><tbody id="erp-tasks"></tbody></table></div>
</section>

<section id="erp-decisions-tab" class="card panel">
  <div class="panel-header"><h2>Revisão de decisões</h2></div>
  <p>Somente as cotações marcadas serão aprovadas. Confira o anúncio, o valor e a data.</p>
  <button type="button" id="erp-approve-all" class="btn btn-success btn-sm mb-3" disabled>Aprovar selecionadas (0)</button>
  <div class="table-responsive"><table class="table table-vcenter"><thead><tr><th>Agente</th><th>Alvo</th><th>Decisão</th><th>Situação</th><th></th></tr></thead><tbody id="erp-decisions"></tbody></table></div>
</section>
</main></body></html>`, { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } });
}
