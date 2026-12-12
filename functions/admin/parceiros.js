import { sidebar } from '../../lib/admin-shell.js';

export function onRequestGet() {
  return new Response(`<!doctype html><html lang="pt-BR" data-bs-theme="light"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Plataformas &amp; Estoque | MECCARTPLACE</title><link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/@tabler/core@1.8.2/dist/css/tabler.min.css"><link rel="stylesheet" href="/assets/admin.css"><script src="/assets/partners.js" defer></script><script src="/assets/admin-theme.js"></script></head><body>${sidebar('/admin/parceiros')}<main>
<h1>Ecossistema de Plataformas, Mídias &amp; Estoque Futuro</h1>
<p id="partner-status" role="status" class="hint">Carregando ecossistema…</p>

<section class="card panel">
  <div class="panel-header">
    <h2>Plataformas &amp; Mídias de Afiliação</h2>
  </div>
  <p class="hint">Conecte marketplaces e canais de mídia aos agentes responsáveis. Gabriel (Caçador de Parcerias), Lucas (Comparador de Preços) e Redatora &amp; Social leem estas configurações automaticamente.</p>
  <form id="platform-form" class="quick-actions">
    <input id="pl-id" class="form-control" placeholder="ID (ex: magalu, shopee)" required maxlength="40">
    <input id="pl-name" class="form-control" placeholder="Nome (ex: Shopee Afiliados)" required maxlength="80">
    <select id="pl-kind" class="form-select" aria-label="Tipo">
      <option value="marketplace">Marketplace</option>
      <option value="media">Mídia / Canal</option>
    </select>
    <select id="pl-status" class="form-select" aria-label="Status">
      <option value="active">Ativa</option>
      <option value="testing">Em teste</option>
      <option value="planned">Planejada</option>
      <option value="paused">Pausada</option>
    </select>
    <select id="pl-agent" class="form-select" aria-label="Agente responsável">
      <option value="partnerhunter">Gabriel · Parcerias</option>
      <option value="researcher">Pesquisadora · Curadoria</option>
      <option value="priceintel">Lucas · Preços</option>
      <option value="copywriter">Redatora &amp; Social</option>
    </select>
    <input id="pl-commission" class="form-control" placeholder="Comissão / Modelo (ex: 5% a 12%)" maxlength="60">
    <input id="pl-url" type="url" class="form-control" placeholder="Link painel/afiliado https://...">
    <input id="pl-notes" class="form-control" placeholder="Observações operacionais" maxlength="260">
    <button class="btn btn-primary" type="submit">Salvar plataforma</button>
  </form>
  <div id="platform-list" class="grid"></div>
</section>

<section class="card panel">
  <div class="panel-header">
    <h2>Avaliação de Mais Vendidos &amp; Catálogo Coerente (Estoque Futuro)</h2>
    <button id="evaluate-bestsellers" class="btn btn-primary" type="button">Avaliar mais vendidos com a Pesquisadora (IA)</button>
  </div>
  <p class="hint">A Pesquisadora cruza categorias da vitrine, cliques e plataformas ativas para selecionar produtos mais vendidos coerentes para validar como afiliado hoje e estocar no futuro.</p>
  <form id="bestseller-form" class="quick-actions">
    <input id="bs-name" class="form-control" placeholder="Produto mais vendido" required maxlength="120">
    <input id="bs-category" class="form-control" placeholder="Categoria (ex: Perfumes, Áudio)" required maxlength="60">
    <select id="bs-platform" class="form-select" aria-label="Plataforma origem">
      <option value="magalu">Magalu</option>
      <option value="facebook">Facebook / Meta</option>
      <option value="mercadolivre">Mercado Livre</option>
      <option value="amazon">Amazon</option>
      <option value="shopee">Shopee</option>
    </select>
    <input id="bs-price" class="form-control" placeholder="Ticket médio (R$ ex: 189,90)">
    <input id="bs-demand" type="number" min="0" max="100" value="80" class="form-control" placeholder="Demanda (0-100)">
    <input id="bs-margin" type="number" min="0" max="100" value="70" class="form-control" placeholder="Margem (0-100)">
    <select id="bs-readiness" class="form-select" aria-label="Prontidão para estoque">
      <option value="candidate">Candidato (teste afiliado)</option>
      <option value="validated">Validado em vendas</option>
      <option value="priority_stock">Prioridade para estoque próprio</option>
      <option value="discarded">Descartado</option>
    </select>
    <input id="bs-url" type="url" class="form-control" placeholder="Link referência https://... (opcional)">
    <input id="bs-summary" class="form-control" placeholder="Por que faz sentido no catálogo e estoque?" maxlength="500">
    <button class="btn btn-primary" type="submit">Adicionar ao catálogo</button>
  </form>
  <div id="bestseller-list" class="grid"></div>
</section>

<section class="card panel">
  <h2>Interações recentes dos agentes (Pesquisadora ↔ Gabriel)</h2>
  <ul id="partner-messages" class="list"></ul>
</section>
</main></body></html>`, { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
}
