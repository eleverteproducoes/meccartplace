import { sidebar } from '../../lib/admin-shell.js';
export function onRequestGet(){return new Response(`<!doctype html><html lang="pt-BR" data-bs-theme="light"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Marketing | MECCARTPLACE</title><link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/@tabler/core@1.8.2/dist/css/tabler.min.css"><link rel="stylesheet" href="/assets/admin.css"><link rel="stylesheet" href="/assets/marketing.css"><script src="/assets/admin-theme.js"></script><script type="module" src="/assets/marketing.js"></script></head><body>${sidebar('/admin/marketing')}<main>
<header class="page-header"><div><h1>Marketing</h1><p>Gerencie campanhas, links rastreados e ofertas para Instagram.</p></div><button type="button" id="marketing-new" class="btn btn-primary" disabled>+ Nova campanha</button></header>
<div class="quick-actions"><select id="marketing-period" class="form-select" aria-label="Período"><option value="7">Últimos 7 dias</option><option value="30" selected>Últimos 30 dias</option><option value="90">Últimos 90 dias</option></select><button type="button" id="marketing-refresh" class="btn btn-outline-secondary">Atualizar</button><button type="button" id="marketing-export" class="btn btn-outline-secondary" disabled>Exportar relatório</button></div>
<p id="marketing-message" role="status">Carregando…</p><div id="marketing-metrics" class="metrics"></div>
<section class="card panel">
 <h2>Oferta para Instagram</h2>
 <p class="hint">Passo 1: confirme o preço atual. Passo 2: gere a legenda e o Story.</p>
 <form id="offer-draft-form">
  <div class="offer-draft-fields">
   <label>Produto<select id="offer-draft-product" class="form-select" required disabled><option value="">Selecione um produto</option></select></label>
   <label>Preço conferido (R$)<input id="offer-draft-price" class="form-control" inputmode="decimal" placeholder="149,90" maxlength="10" required></label>
  </div>
  <button type="submit" id="offer-draft-generate" class="btn btn-primary" disabled>Gerar rascunho</button>
 </form>
 <p id="offer-draft-status" role="status"></p>
 <h3>Histórico de preços conferidos</h3>
 <p id="offer-history-status" role="status">Selecione um produto para consultar o histórico.</p>
 <ul id="offer-history-list" hidden></ul>
 <div id="offer-draft-result" hidden>
  <label for="offer-draft-caption">Legenda sugerida</label>
  <textarea id="offer-draft-caption" class="form-control" rows="6" readonly></textarea>
  <div class="actions">
   <button type="button" id="offer-history-save" class="btn btn-outline-secondary">Registrar preço conferido</button>
   <button type="button" id="offer-draft-copy" class="btn btn-outline-secondary">Copiar legenda</button>
   <button type="button" id="offer-draft-story" class="btn btn-outline-secondary">Baixar Story PNG</button>
   <button type="button" id="offer-draft-campaign" class="btn btn-primary">Revisar campanha</button>
  </div>
  <p class="hint">Dica: ative a campanha antes de colar o link no adesivo do Story.</p>
 </div>
</section>
<section class="card panel"><h2>Campanhas</h2><p class="hint">Use um link por canal. Só campanhas <strong>ativas</strong> somam cliques.</p><div class="catalog-tools"><input id="marketing-search" class="form-control" type="search" placeholder="Buscar campanha"><select id="marketing-filter" class="form-select" aria-label="Situação"><option value="all">Todas</option><option value="planned">Planejadas</option><option value="active">Ativas</option><option value="paused">Pausadas</option><option value="finished">Encerradas</option></select></div><div id="marketing-campaigns"></div></section>
<div class="marketing-grid"><section class="card panel"><h2>Desempenho por canal</h2><div id="marketing-channels"></div></section><section class="card panel"><h2>Produtos mais clicados nas campanhas</h2><div id="marketing-ranking"></div></section></div>
<section class="card panel"><div class="panel-header"><h2>Calendário editorial</h2><input type="month" id="marketing-month" class="form-control" aria-label="Mês do calendário"></div><div id="marketing-calendar"></div><p class="hint">Organização visual por data (para agendar publicação automática, use a Sala de Publicação).</p></section>
<details class="hint-details"><summary>Como as métricas são calculadas</summary><p>Os números são agrupados em dias UTC. Cliques e visualizações podem se repetir e medem acessos pelo parâmetro da campanha na URL, sem uso de cookies de terceiros.</p></details>
<dialog id="marketing-dialog"><form id="marketing-form"><h2 id="marketing-title"></h2><div id="marketing-fields"></div><p id="marketing-error" role="alert"></p><div class="actions"><button type="button" id="marketing-cancel" class="btn btn-outline-secondary">Cancelar</button><button type="submit" id="marketing-save" class="btn btn-primary">Salvar</button></div></form></dialog>
</main></body></html>`,{headers:{'Content-Type':'text/html; charset=utf-8'}})}
