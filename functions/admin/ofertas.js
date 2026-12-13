import { sidebar, workspaceLinks } from '../../lib/admin-shell.js';

export function onRequestGet() {
  return new Response(`<!doctype html><html lang="pt-BR" data-bs-theme="light"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Ofertas | MECCARTPLACE</title><link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/@tabler/core@1.8.2/dist/css/tabler.min.css"><link rel="stylesheet" href="/assets/admin.css"><script src="/assets/admin-offers.js" defer></script><script src="/assets/admin-theme.js"></script></head><body>${sidebar('/admin/ofertas')}<main><h1>Monitor e comparativo de ofertas</h1>
${workspaceLinks([['comparativo','Comparativo'],['historico-precos','Histórico de preços'],['ofertas-vitrine','Ofertas da vitrine']])}
<section class="card panel" id="comparativo">
  <div class="panel-header">
    <h2>Comparativo multi-fonte (Magalu, Facebook, Mercado Livre e Manual)</h2>
    <button id="refresh-compare" class="btn btn-outline-primary" type="button">Atualizar comparativo</button>
  </div>
  <p id="offer-compare-status" role="status">Carregando comparativo…</p>
  <p class="hint">Registre cotações da Magalu, Facebook/Meta ou conferências manuais para comparar preços, liberar criativos da Maya e manter o Lucas em dia sem depender do monitor do Mercado Livre.</p>
  <div id="offer-compare-list" class="grid"></div>
</section>
<section class="card panel" id="historico-precos">
  <div class="panel-header"><h2>Histórico de preços</h2><button type="button" class="btn btn-outline-primary" id="ph-update">Atualizar histórico</button></div>
  <div class="grid">
    <label>Produto<select class="form-select" id="ph-product"></select></label>
    <label>Período<select class="form-select" id="ph-days"><option value="7">7 dias</option><option value="30" selected>30 dias</option><option value="90">90 dias</option></select></label>
    <label>Fonte<select class="form-select" id="ph-source"></select></label>
  </div>
  <p role="status" id="ph-status" class="mt-3">Buscando produtos…</p>
  <div id="ph-data" hidden>
    <div class="grid" id="ph-stats"></div>
    <div id="ph-chart" class="my-3"></div>
    <p class="hint">Cada ponto mostra a última cotação do dia. A média considera apenas dias com registro. Mínimo e máximo incluem todas as cotações da fonte selecionada. Horário de Brasília, sem frete.</p>
    <details><summary>Consultar valores por dia</summary><div class="table-responsive"><table class="table"><thead><tr><th>Data e hora</th><th>Última</th><th>Mínima</th><th>Máxima</th></tr></thead><tbody id="ph-rows"></tbody></table></div></details>
  </div>
  <a href="#comparativo" class="btn btn-outline-secondary">Registrar cotação no comparativo</a>
</section>
<section class="card panel" id="ofertas-vitrine">
  <div class="panel-header">
    <h2>Ofertas e links da vitrine</h2>
    <button id="check-offers" class="btn btn-primary" type="button">Consultar agora</button>
  </div>
  <p id="offer-status" role="status">Carregando…</p>
  <p class="hint">Exibe os links de afiliado cadastrados e os preços conferidos recentemente. Preço sem frete.</p>
  <div class="table-responsive"><table class="table"><thead><tr><th>Produto</th><th>Preço verificado</th><th>Fonte</th><th>Oferta</th></tr></thead><tbody id="offer-rows"></tbody></table></div>
</section>
</main></body></html>`, { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
}
