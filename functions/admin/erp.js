import { sidebar } from '../../lib/admin-shell.js';

export function onRequestGet() {
  return new Response(`<!doctype html><html lang="pt-BR" data-bs-theme="light"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Operação ERP | MECCARTPLACE</title>
<link rel="icon" href="/assets/favicon.svg">
<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/@tabler/core@1.8.2/dist/css/tabler.min.css">
<link rel="stylesheet" href="/assets/admin.css">
<script src="/assets/admin-theme.js"></script>
<script src="/assets/erp.js?v=sync1" defer></script>
</head><body>${sidebar('/admin/erp')}<main id="admin-content" class="container-xl py-4" tabindex="-1">
<header class="page-header d-flex justify-content-between align-items-center mb-4">
  <div><h1>Operação ERP</h1><p class="text-secondary mb-0">Revise preços, tarefas e decisões dos agentes. Aprovar um rascunho aqui não publica nas redes.</p></div>
  <button id="erp-cycle" class="btn btn-primary" type="button">Conferir até 2 ofertas</button><button id="erp-refresh" type="button" class="btn btn-outline-secondary">Atualizar</button>
</header>
<section class="card card-body mb-3"><h3>Sincronização de preços</h3><div id="erp-sync" class="row g-3" aria-live="polite">Consultando registros…</div></section>
<div id="erp-msg" role="status" class="alert alert-info d-none mb-3"></div>
<div class="row g-3">
  <div class="col-12"><div class="card"><div class="card-header"><h3 class="card-title">Confirmar preço do anúncio atual</h3></div><div class="card-body row g-2 align-items-end">
    <div class="col-md-6"><label class="form-label" for="erp-prod">Produto da vitrine</label><select id="erp-prod" class="form-select"></select></div>
    <div class="col-md-3"><label class="form-label" for="erp-price">Preço (R$)</label><input id="erp-price" class="form-control" placeholder="ex: 171,00"></div>
    <div class="col-md-3"><button id="erp-confirm-price" type="button" class="btn btn-primary w-100">Confirmar preço</button></div>
  </div></div></div>
  <div class="col-12"><div class="card"><div class="card-header"><h3 class="card-title">Regras da operação</h3></div><div class="table-responsive"><table class="table table-vcenter card-table"><thead><tr><th>Regra</th><th>Valor</th><th>Descrição</th><th></th></tr></thead><tbody id="erp-policies"></tbody></table></div></div></div>
  <div class="col-12"><div class="card"><div class="card-header"><h3 class="card-title">Ordens de serviço</h3></div><div class="table-responsive"><table class="table table-vcenter card-table"><thead><tr><th>Área</th><th>Tipo</th><th>Alvo</th><th>Situação</th><th>Erro</th><th></th></tr></thead><tbody id="erp-tasks"></tbody></table></div></div></div>
  <div class="col-12"><div class="card"><div class="card-header"><h3 class="card-title">Revisão de decisões</h3></div><div class="table-responsive"><table class="table table-vcenter card-table"><thead><tr><th>Agente</th><th>Alvo</th><th>Decisão</th><th>Situação</th><th></th></tr></thead><tbody id="erp-decisions"></tbody></table></div></div></div>
</div>
</main></body></html>`, { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } });
}
