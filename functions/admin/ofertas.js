import { sidebar, workspaceLinks } from '../../lib/admin-shell.js';

export function onRequestGet() {
  return new Response(`<!doctype html><html lang="pt-BR" data-bs-theme="light"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Ofertas | MECCARTPLACE</title><link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/@tabler/core@1.8.2/dist/css/tabler.min.css"><link rel="stylesheet" href="/assets/admin.css"><script src="/assets/admin-offers.js" defer></script><script src="/assets/admin-theme.js"></script></head><body>${sidebar('/admin/ofertas')}<main><h1>Monitor e comparativo de ofertas</h1>
${workspaceLinks([['comparativo','Comparativo'],['ofertas-vitrine','Ofertas da vitrine']])}
<section class="card panel" id="comparativo">
  <div class="panel-header">
    <h2>Comparativo multi-fonte (Magalu, Facebook, Mercado Livre e Manual)</h2>
    <button id="refresh-compare" class="btn btn-outline-primary" type="button">Atualizar comparativo</button>
  </div>
  <p id="offer-compare-status" role="status">Carregando comparativo…</p>
  <p class="hint">Registre cotações da Magalu, Facebook/Meta ou conferências manuais para comparar preços, liberar criativos da Maya e manter o Lucas em dia sem depender do monitor do Mercado Livre.</p>
  <div id="offer-compare-list" class="grid"></div>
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
