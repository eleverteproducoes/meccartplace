import { sidebar, workspaceLinks } from '../../lib/admin-shell.js';
import { collectionHealthAssets,collectionHealthView } from '../../lib/collection-health-view.js';

export function onRequestGet({request}={}) {
  const preview = request?.url && new URL(request.url).origin === 'https://feature-control-theme.meccartplace.pages.dev';
  return new Response(`<!doctype html><html lang="pt-BR" data-bs-theme="light"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Ofertas | MECCARTPLACE</title><link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/@tabler/core@1.8.2/dist/css/tabler.min.css"><link rel="stylesheet" href="/assets/admin.css"><script type="module" src="/assets/admin-offers.js"></script><script src="/assets/offer-score.js" defer></script><script type="module" src="/assets/compare-offers.js"></script><script src="/assets/admin-theme.js"></script>${preview ? '<script type="module" src="/assets/offer-fallback-ui.js"></script><script type="module" src="/assets/automatic-prices-control.js"></script><link rel="stylesheet" href="/assets/admin-routine.css">' : ''}${preview?collectionHealthAssets:''}</head><body>${sidebar('/admin/ofertas')}<main><h1>Monitor e comparativo de ofertas</h1>
${preview?collectionHealthView():''}
${preview ? `<section class="card panel" id="automatic-price-control" aria-labelledby="automatic-price-title">
  <div class="panel-header">
    <h2 id="automatic-price-title">Verificação automática de preços</h2>
    <button class="btn btn-outline-primary" type="button" aria-describedby="automatic-price-note" disabled>Carregando…</button>
  </div>
  <p class="clean-status-line" role="status">Carregando configuração…</p>
  <p id="automatic-price-note" class="hint">A pausa vale para novas verificações automáticas no Preview. Os registros, a opção de conferir manualmente e as regras de aprovação continuam iguais.</p>
</section>` : ''}
${workspaceLinks(preview?[['comparar','Comparador inteligente'],['comparativo','Cotações'],['historico-precos','Histórico de preços'],['fontes-alternativas','Fontes alternativas'],['score','MECCARTPLACE Score'],['ofertas-vitrine','Ofertas da vitrine']]:
 [['comparar','Comparador inteligente'],['comparativo','Cotações'],['historico-precos','Histórico de preços'],['score','MECCARTPLACE Score'],['ofertas-vitrine','Ofertas da vitrine']])}
<section class="card panel" id="comparar">
  <div class="panel-header"><h2>Comparador inteligente</h2><button class="btn btn-outline-primary" type="button" id="cmp-refresh">Atualizar comparação</button></div>
  <div class="grid">
    <label>Produto<select id="cmp-product" class="form-select"></select></label>
    <label>Destino da entrega<select id="cmp-place" class="form-select"></select></label>
  </div>
  ${preview?'':'<p class="hint mt-3">Compare a mesma versão do produto e as mesmas condições de pagamento. Cada link identifica um anúncio. Confira se links diferentes levam a ofertas distintas.</p>'}
  <div class="${preview?'clean-status-line':'p-3 rounded bg-blue-lt mb-3'}" role="status" id="cmp-status">Carregando ofertas…</div>
  <div id="cmp-list" class="grid"></div>
  <p id="cmp-missing" hidden>Há cotações sem link válido. Registre novamente com o endereço HTTPS do anúncio para incluí-las.</p>
  
  <details><summary>Como escolhemos a oferta</summary>
    <p>Usamos a cotação mais recente de cada link nos últimos 30 dias. Para recomendar, exigimos dois anúncios distintos com a mesma identificação de destino, frete confirmado, preço de até 24 horas e Score mínimo de 75 sem bloqueios e preço igual ou inferior à média anterior. Comparamos o total de produto e frete, depois a maior nota e o menor prazo. Empates completos ficam sem vencedor único.</p>
    <p>Os dados são manuais. Confirme vendedor, estoque, descontos e condições finais na loja. Nenhum link da vitrine é alterado.</p>
  </details>
</section>
${preview ? `<section class="card panel" id="fontes-alternativas">
<div class="panel-header"><h2>Fontes alternativas de preço</h2><button type="button" class="btn btn-outline-secondary" id="fallback-refresh">Atualizar</button></div>
<p class="hint">Cadastre um anúncio direto da mesma variante, apenas quando a leitura for permitida. Não substitui o link de afiliado. Sem fonte válida, use conteúdo sem alegação de preço.</p>
<form id="fallback-form" class="grid">
<label>Produto<select id="fallback-product" class="form-select" required></select></label>
<label>URL direta do anúncio<input id="fallback-url" type="url" class="form-control" maxlength="500" required></label>
<label><input id="fallback-authorized" type="checkbox" required> Confirmei a variante e que a leitura é permitida.</label>
<div class="actions"><button type="submit" class="btn btn-primary" disabled>Cadastrar fonte</button></div>
</form>
<p id="fallback-status" class="hint" role="status">Carregando…</p><ul id="fallback-list"></ul>
</section>` : ''}
 ${preview ? '<div id="offer-desk-context" class="offer-desk-context" hidden><a href="/admin#acoes" class="btn btn-outline-secondary">Voltar à fila de ações</a><span id="offer-desk-label" role="status"></span></div>' : ''}
<section class="card panel" id="comparativo">
  <div class="panel-header">
    <h2>Registrar e consultar cotações</h2>
    <button id="refresh-compare" class="btn btn-outline-primary" type="button">Atualizar comparativo</button>
  </div>
  ${preview ? '<a id="offer-clear-focus" class="btn btn-outline-secondary" href="/admin/ofertas#comparativo" hidden>Ver todos os produtos</a>' : ''}
  <p id="offer-compare-status" ${preview?'class="clean-status-line"':''} role="status">Carregando comparativo…</p>
  ${preview?'<details class="clean-card-details"><summary>Sobre as cotações</summary><p class="hint">Registre preços de outras fontes para comparar as condições. Só o preço conferido no anúncio da vitrine pode entrar nos criativos.</p></details>':'<p class="hint">Registre cotações da Magalu, Facebook/Meta ou conferências manuais para comparar preços, liberar criativos da Maya e manter o Lucas em dia sem depender do monitor do Mercado Livre.</p>'}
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
  
</section>
<section class="card panel" id="score">
  <div class="panel-header"><h2>MECCARTPLACE Score</h2><span class="badge bg-blue-lt">Avaliação interna · v1</span></div>
  <div class="grid">
    <label>Produto<select class="form-select" id="sc-product"></select></label>
    <label>Origem da cotação<select class="form-select" id="sc-source"><option value="manual">Conferência manual</option><option value="mercadolivre">Mercado Livre · registro manual</option></select></label>
  </div>
  <div class="quick-actions mt-3"><button type="button" id="sc-refresh" class="btn btn-outline-primary">Atualizar Score</button></div>
  <p role="status" class="mt-3" id="sc-status"></p>
  
  <div id="sc-output" hidden>
    <div class="panel-header"><h3 id="sc-result"></h3><a id="sc-link" target="_blank" rel="noopener noreferrer">Conferir anúncio ↗</a></div>
    <p class="p-3 rounded bg-blue-lt" id="sc-verdict"></p>
    <p id="sc-price"></p><ul id="sc-reasons"></ul>
    <div class="table-responsive"><table class="table"><thead><tr><th>Critério</th><th>Peso</th><th>Pontos</th></tr></thead><tbody id="sc-criteria"></tbody></table></div>
    <details id="sc-detail"><summary>Dados conferidos no anúncio</summary>
      <p class="hint">Use o mesmo vendedor e as condições de entrega do destino avaliado. A avaliação fica vinculada ao anúncio e à fonte por até 24 horas; confirme novamente após esse prazo ou ao trocar de anúncio.</p>
      <p id="sc-target" class="hint"></p>
      <form id="sc-form">
        <fieldset id="sc-fields" class="grid">
          <label>Nome do vendedor<input class="form-control" name="vendor" maxlength="100" required></label>
          <label>Reputação positiva (%)<input class="form-control" name="seller" type="number" min="0" max="100" required></label>
          <label>Nota do produto (1 a 5)<input class="form-control" name="stars" type="number" min="1" max="5" step="0.1" required></label>
          <label>Número de avaliações<input class="form-control" name="reviews" type="number" min="1" max="100000000" required></label>
          <label>Destino para comparar (apelido, sem endereço)<input class="form-control" name="destination" placeholder="Ex. São Mateus" maxlength="50"></label>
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
    <p>Usamos cotações registradas no comparativo com a mesma fonte e o link exato do anúncio selecionado. Por padrão, usamos o link da vitrine. Só entram os últimos 30 dias, com preço de até 24 horas e ao menos 7 dias anteriores à última cotação. A comissão não participa.</p>
    <ul>
      <li>Preço (30%). A média das últimas cotações diárias anteriores vale 60 de 100. Cada 1% abaixo soma 2 pontos e cada 1% acima desconta 2, entre 0 e 100.</li>
      <li>Vendedor (25%). Percentual de avaliações positivas.</li>
      <li>Produto (20%). Estrelas multiplicadas por 20, com ao menos 10 avaliações.</li>
      <li>Entrega (15%). Média entre prazo e frete. Cada parcela começa em 100 e vai até zero. Descontamos 10 por dia após o primeiro e 5 por ponto percentual do preço gasto em frete.</li>
      <li>Garantia e pós-venda (10%). Cada mês vale 5 até 60 pontos. Canal de suporte disponível soma 40.</li>
    </ul>
    <p>O veredito “Comprar agora” exige ao menos 75 pontos, ausência de bloqueios e preço igual ou inferior à média dos dias anteriores. Acima da média, orientamos esperar mesmo com Score alto. Arredondamos a soma ponderada. De 90 a 100, excelente oportunidade. De 75 a 89, compra recomendada. De 60 a 74, considere esperar. Abaixo de 60, não recomendamos. A reputação inferior a 80% ou a nota do produto inferior a 3 estrelas bloqueia a recomendação, mesmo com pontuação alta. Limites experimentais.</p>
  </details>
</section>
<section class="card panel" id="ofertas-vitrine">
  <div class="panel-header">
    <h2>Ofertas e links da vitrine</h2>
    <button id="check-offers" class="btn btn-primary" type="button">Consultar agora</button>
  </div>
  <p id="offer-status" ${preview?'class="clean-status-line"':''} role="status">Carregando…</p>
  <p class="hint">Exibe os links de afiliado cadastrados e os preços conferidos recentemente. Preço sem frete.</p>
  <div class="table-responsive"><table class="table${preview?' routine-offer-table':''}" role="table"><thead role="rowgroup"><tr role="row"><th scope="col">Produto</th><th scope="col">Preço verificado</th><th scope="col">Origem do preço</th>${preview?'<th scope="col">Confiança da loja</th>':''}<th scope="col">Status da coleta</th><th scope="col">Oferta</th></tr></thead><tbody id="offer-rows" role="rowgroup"></tbody></table></div>
</section>
</main></body></html>`, { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
}




