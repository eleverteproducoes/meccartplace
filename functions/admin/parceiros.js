import { operationRail } from '../../lib/operation-nav.js';
import { REVIEW_PREVIEW } from '../../lib/review-dedupe.js';
import { workspaceLinks, sidebar } from '../../lib/admin-shell.js';

export function onRequestGet({request}={}) {
 const preview=request&&new URL(request.url).origin===REVIEW_PREVIEW;
  return new Response(`<!doctype html><html lang="pt-BR" data-bs-theme="light"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Plataformas &amp; Estoque | MECCARTPLACE</title><link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/@tabler/core@1.8.2/dist/css/tabler.min.css"><link rel="stylesheet" href="/assets/admin.css"><script src="/assets/partners.js" defer></script>${preview?'<script type="module" src="/assets/brand-selection-ui.js"></script><script type="module" src="/assets/shopee-reference-ui.js"></script>':''}<script src="/assets/admin-theme.js"></script></head><body>${sidebar('/admin/parceiros')}<main>
<div class="page-header">
  <div>
    <h1>Plataformas, Mídias &amp; Estoque Futuro</h1>
    <p id="partner-status" role="status" class="hint">Carregando ecossistema…</p>
  </div>
  <button id="evaluate-bestsellers" class="btn btn-primary" type="button">Avaliar mais vendidos com a Pesquisadora (IA)</button>
</div>
${preview?operationRail('decision'):''}
${workspaceLinks([...(preview?[['selecao','Seleção de marcas e produtos'],['feed-referencia','Imagens de referência']]:[]),['plataformas', 'Plataformas & Mídias'], ['estoque', 'Catálogo & Estoque Futuro'], ['interacoes', 'Interações dos Agentes']])}

<section id="partner-kpis" class="partner-kpis" aria-label="Resumo do ecossistema"></section>

${preview?`<section id="selecao" class="card panel">
 <div class="panel-header"><div><h2>Seleção de marcas e produtos</h2><p class="hint">Gabriel e Lívia levantam fontes; Caio confere o anúncio. Você registra as decisões separadamente.</p></div><button id="selection-refresh" class="btn btn-outline-secondary" data-intent="audit" type="button">⌕ Atualizar candidatos</button></div>
 <p id="selection-status" role="status" class="hint">Carregando candidatos…</p>
 <h3>1. Decidir quais marcas entram</h3>
 <p class="hint">Aprovar a marca libera a curadoria de produtos; não autoriza compra nem publicação.</p>
 <div id="selection-brands" class="selection-grid"></div>
 <h3>2. Aprovar produto e anúncio</h3><p class="hint">Fonte da marca não vale como link afiliado. Confira variante, vendedor, conta e direitos de imagem.</p>
 <div id="selection-products" class="selection-grid"></div>
 <details><summary>Histórico das decisões</summary><ul id="selection-history"></ul></details>
 </section>`:''}
${preview?`<section id="feed-referencia" class="card panel">
 <div class="panel-header"><div><h2>Imagens de referência · Shopee</h2><p class="hint">Use o CSV do Feed 2 baixado do portal. Só o anúncio escolhido é salvo no Preview; o arquivo completo e o link de download ficam neste aparelho.</p></div></div>
 <form class="partner-form-grid">
  <label>Produto do nosso catálogo<select class="form-select" required><option value="">Carregando…</option></select></label>
  <label>Link direto do anúncio Shopee<input class="form-control" type="url" required maxlength="500" placeholder="https://shopee.com.br/product/…"></label>
  <label>Arquivo oficial do Feed 2<input class="form-control" type="file" accept=".csv,text/csv" required></label>
  <div class="partner-form-actions"><button class="btn btn-outline-secondary" data-intent="audit" type="submit">⌕ Buscar anúncio no CSV</button> <button class="btn btn-outline-secondary" data-intent="audit" data-batch type="button">⌕ Cruzar catálogo com o CSV</button></div>
 </form>
 <p role="status" class="hint" aria-live="polite">Carregando…</p>
 <div data-reference hidden>
  <h3 data-ad></h3><p data-models class="hint"></p>
  <p><a data-listing target="_blank" rel="noopener noreferrer">Conferir anúncio original</a></p>
  <p data-stage class="hint"></p>
  <div class="partner-form-grid">
   <label>Foto candidata<select class="form-select" data-image></select><a data-view-image target="_blank" rel="noopener noreferrer">Ver foto original</a></label>
   <label>Prova de permissão<textarea class="form-control" data-rights maxlength="300" placeholder="Link ou referência à licença/autorização para vitrine e mídias orgânicas da marca"></textarea></label>
   <label class="form-check partner-span-2"><input class="form-check-input" type="checkbox" data-confirm> Conferi o anúncio, o vendedor e a variante exata; a autorização cobre esta foto na vitrine e nas mídias orgânicas da marca.</label>
   <div class="partner-form-actions"><button class="btn btn-outline-secondary" data-intent="decision" data-prepare type="button">✓ Autorizar foto para revisão</button>
    <button class="btn btn-outline-danger" data-intent="critical" data-revoke type="button">Revogar permissão</button></div>
  </div>
 </div>
 </section>` : ''}
<section id="plataformas" class="card panel">
  <div class="panel-header">
    <div>
      <h2>Plataformas &amp; Mídias de Afiliação</h2>
      <p class="hint">Marketplaces e canais de tráfego integrados ao Gabriel, Lucas e Redatora &amp; Social.</p>
    </div>
    <div id="platform-filters" class="partner-pills" role="group" aria-label="Filtrar plataformas">
      <button type="button" class="btn btn-sm btn-primary" data-filter="all">Todas</button>
      <button type="button" class="btn btn-sm btn-outline-secondary" data-filter="marketplace">Marketplaces</button>
      <button type="button" class="btn btn-sm btn-outline-secondary" data-filter="media">Mídias</button>
    </div>
  </div>
  <details id="platform-drawer" class="partner-drawer">
    <summary>Adicionar ou editar plataforma / mídia</summary>
    <form id="platform-form" class="partner-form-grid">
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
      <input id="pl-notes" class="form-control partner-span-2" placeholder="Observações operacionais" maxlength="260">
      <div class="partner-form-actions">
        <button class="btn btn-primary" type="submit">Salvar plataforma</button>
      </div>
    </form>
  </details>
  <div id="platform-list" class="grid"></div>
</section>

<section id="estoque" class="card panel">
  <div class="panel-header">
    <div>
      <h2>Catálogo de Mais Vendidos &amp; Estoque Futuro</h2>
      <p class="hint">Produtos avaliados pela Pesquisadora para validar como afiliado hoje e estocar com segurança no futuro.</p>
    </div>
    <div id="bestseller-filters" class="partner-pills" role="group" aria-label="Filtrar catálogo">
      <button type="button" class="btn btn-sm btn-primary" data-filter="all">Todos</button>
      <button type="button" class="btn btn-sm btn-outline-secondary" data-filter="priority_stock">Prioridade Estoque</button>
      <button type="button" class="btn btn-sm btn-outline-secondary" data-filter="validated">Validados</button>
      <button type="button" class="btn btn-sm btn-outline-secondary" data-filter="candidate">Candidatos</button>
    </div>
  </div>
  <details id="bestseller-drawer" class="partner-drawer">
    <summary>Registrar novo produto mais vendido manualmente</summary>
    <form id="bestseller-form" class="partner-form-grid">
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
      <input id="bs-summary" class="form-control partner-span-2" placeholder="Por que faz sentido no catálogo e estoque?" maxlength="500">
      <div class="partner-form-actions">
        <button class="btn btn-primary" type="submit">Adicionar ao catálogo</button>
      </div>
    </form>
  </details>
  <div id="bestseller-list" class="grid"></div>
</section>

<section id="interacoes" class="card panel">
  <h2>Interações recentes dos agentes (Pesquisadora ↔ Gabriel)</h2>
  <ul id="partner-messages" class="partner-timeline"></ul>
</section>
</main></body></html>`, { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
}
