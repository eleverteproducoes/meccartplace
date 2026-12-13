import { sidebar, workspaceLinks } from '../../lib/admin-shell.js';

export function onRequestGet() {
  return new Response(`<!doctype html><html lang="pt-BR" data-bs-theme="light"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Ofertas | MECCARTPLACE</title><link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/@tabler/core@1.8.2/dist/css/tabler.min.css"><link rel="stylesheet" href="/assets/admin.css"><script src="/assets/admin-offers.js" defer></script><script src="/assets/offer-score.js" defer></script><script src="/assets/admin-theme.js"></script></head><body>${sidebar('/admin/ofertas')}<main><h1>Monitor e comparativo de ofertas</h1>
${workspaceLinks([['comparativo','Comparativo'],['historico-precos','Histórico de preços'],['score','MECCARTPLACE Score'],['ofertas-vitrine','Ofertas da vitrine']])}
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
<section class="card panel" id="score">
  <div class="panel-header"><h2>MECCARTPLACE Score</h2><span class="badge bg-blue-lt">Avaliação interna · v1</span></div>
  <div class="grid">
    <label>Produto<select class="form-select" id="sc-product"></select></label>
    <label>Origem da cotação<select class="form-select" id="sc-source"><option value="manual">Conferência manual</option><option value="mercadolivre">Mercado Livre · registro manual</option></select></label>
  </div>
  <div class="quick-actions mt-3"><button type="button" id="sc-refresh" class="btn btn-outline-primary">Atualizar Score</button><a href="#comparativo" class="btn btn-outline-secondary">Registrar cotação</a></div>
  <p role="status" class="mt-3" id="sc-status"></p>
  <div id="sc-output" hidden>
    <div class="panel-header"><h3 id="sc-result"></h3><a id="sc-link" target="_blank" rel="noopener noreferrer">Conferir anúncio ↗</a></div>
    <p id="sc-price"></p><ul id="sc-reasons"></ul>
    <div class="table-responsive"><table class="table"><thead><tr><th>Critério</th><th>Peso</th><th>Pontos</th></tr></thead><tbody id="sc-criteria"></tbody></table></div>
    <details id="sc-detail"><summary>Dados conferidos no anúncio</summary>
      <p class="hint">Use o mesmo vendedor e as condições de entrega do destino avaliado. Ao trocar de cotação, faça uma nova conferência.</p>
      <form id="sc-form">
        <fieldset id="sc-fields" class="grid">
          <label>Nome do vendedor<input class="form-control" name="vendor" maxlength="100" required></label>
          <label>Reputação positiva (%)<input class="form-control" name="seller" type="number" min="0" max="100" required></label>
          <label>Nota do produto (1 a 5)<input class="form-control" name="stars" type="number" min="1" max="5" step="0.1" required></label>
          <label>Número de avaliações<input class="form-control" name="reviews" type="number" min="1" max="100000000" required></label>
          <label>Entrega em dias<input class="form-control" name="delivery" type="number" min="0" max="365" required></label>
          <label>Frete (R$)<input class="form-control" name="freight" type="number" min="0" max="1000000" step="0.01" required></label>
          <label>Garantia em meses<input class="form-control" name="warranty" type="number" min="0" max="120" required></label>
          <label>Canal de pós-venda<select class="form-select" name="support" required><option value="">Selecione</option><option value="true">Disponível</option><option value="false">Ausente</option></select></label>
        </fieldset>
        <button id="sc-save" class="btn btn-primary mt-3">Salvar avaliação interna</button>
      </form>
    </details>
  </div>
  <details><summary>Como calculamos a nota</summary>
    <p>Usamos cotações registradas no comparativo com a mesma fonte e o link exato da vitrine. Só entram os últimos 30 dias, com preço de até 24 horas e ao menos 7 dias anteriores à última cotação. A comissão não participa.</p>
    <ul>
      <li>Preço (30%). A média das últimas cotações diárias anteriores vale 60 de 100. Cada 1% abaixo soma 2 pontos e cada 1% acima desconta 2, entre 0 e 100.</li>
      <li>Vendedor (25%). Percentual de avaliações positivas.</li>
      <li>Produto (20%). Estrelas multiplicadas por 20, com ao menos 10 avaliações.</li>
      <li>Entrega (15%). Média entre prazo e frete. Cada parcela começa em 100 e vai até zero. Descontamos 10 por dia após o primeiro e 5 por ponto percentual do preço gasto em frete.</li>
      <li>Garantia e pós-venda (10%). Cada mês vale 5 até 60 pontos. Canal de suporte disponível soma 40.</li>
    </ul>
    <p>Arredondamos a soma ponderada. De 90 a 100, excelente oportunidade. De 75 a 89, compra recomendada. De 60 a 74, considere esperar. Abaixo de 60, não recomendamos. A reputação inferior a 80% ou a nota do produto inferior a 3 estrelas bloqueia a recomendação, mesmo com pontuação alta. Limites experimentais.</p>
  </details>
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
