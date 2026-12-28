import { sidebar, workspaceLinks } from '../../lib/admin-shell.js';
import { collectionHealthAssets,collectionHealthView } from '../../lib/collection-health-view.js';
import { browserManualAssets,browserManualView } from '../../lib/browser-manual-view.js';
import { PANEL_PREVIEW } from '../../assets/panel-navigation-model.js';

const decisionAnchor='erp-decisions-tab';
const decisionsSection=(responsive=false)=>`<section id="${decisionAnchor}" class="card panel${responsive?' erp-approval-table':''}">
  <div class="panel-header"><div><h2>Revisão de decisões${responsive?' do ERP':''}</h2>${responsive?'<p class="hint">Confira a evidência antes de decidir. Essa revisão não publica nas redes.</p>':''}</div>
  ${responsive?'<button id="erp-refresh" type="button" class="btn btn-outline-secondary">Atualizar decisões</button>':''}</div>
  ${responsive?'<a class="btn btn-outline-secondary bm-jump" href="#fila-hoje">Ir para conferência rápida ↓</a>'+collectionHealthView()+browserManualView():''}
  ${responsive?'<details class="clean-card-details"><summary>Como funciona</summary><p class="hint">A lista mostra os últimos 30 registros. Selecione apenas as cotações válidas que você conferiu. A aprovação não inclui outros registros.</p></details><button type="button" id="erp-approve-all" class="btn btn-success mb-3" hidden disabled>Aprovar selecionadas (0)</button>':''}
  ${responsive?`<div id="erp-decisions"></div>
  <details id="erp-resolved" class="clean-card-details" hidden><summary id="erp-resolved-summary">Histórico recente</summary><div id="erp-resolved-items"></div></details>`:'<div class="table-responsive"><table class="table table-vcenter"><thead><tr><th scope="col">Agente</th><th scope="col">Alvo</th><th scope="col">Decisão</th><th scope="col">Situação</th><th scope="col">Ações</th></tr></thead><tbody id="erp-decisions"></tbody></table></div>'}
</section>`;
const message = '<div id="erp-msg" role="status" class="alert alert-info d-none mb-3"></div>';
export const erpDecisionsAssets = '<link rel="stylesheet" href="/assets/erp-approvals.css"><script src="/assets/erp.js?v=price-review-v1" defer></script>'+collectionHealthAssets+browserManualAssets;
export const erpDecisionsView = () => message+decisionsSection(true);

export function onRequestGet({request}={}) {
  const preview=request?.url&&new URL(request.url).origin===PANEL_PREVIEW;
  return new Response(`<!doctype html><html lang="pt-BR" data-bs-theme="light"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Operação ERP | MECCARTPLACE</title>
<link rel="icon" href="/assets/favicon.svg">
<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/@tabler/core@1.8.2/dist/css/tabler.min.css">
<link rel="stylesheet" href="/assets/admin.css">
<script src="/assets/admin-theme.js"></script>
<script src="/assets/erp.js?v=price-review-v1" defer></script>
</head><body>${sidebar('/admin/erp')}<main id="admin-content" tabindex="-1">
<header class="page-header">
  <div><h1>Operação ERP</h1><p>${preview?'Controle técnico de sincronização D1, regras operacionais e ordens de serviço. Para aprovar decisões, use a Central de Aprovações.':'Controle técnico de sincronização D1, regras operacionais, ordens de serviço e decisões. Aprovar aqui não publica nas redes.'}</p></div>
  <div class="actions">
    <button id="erp-cycle" class="btn btn-primary" type="button">Conferir até 2 ofertas</button>
    ${preview?'<a href="/admin/aprovacoes?aba=erp#erp-decisions-tab" class="btn btn-outline-secondary">Revisar decisões</a>':''}
    <button id="erp-refresh" type="button" class="btn btn-outline-secondary">Atualizar</button>
  </div>
</header>
${workspaceLinks([['erp-sync-tab', 'Preços e sync'], ['erp-policies-tab', 'Regras'], ['erp-tasks-tab', 'Ordens de serviço'], ...(preview?[]:[[decisionAnchor, 'Decisões']])])}
${message}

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

${preview?'':decisionsSection()}
</main></body></html>`, { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } });
}
