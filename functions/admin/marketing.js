import { editorialRoute,editorialStyles } from '../../lib/editorial-route.js';
import { sidebar, workspaceLinks } from '../../lib/admin-shell.js';
export function onRequestGet({request}={}){
const preview = request?.url && new URL(request.url).origin === 'https://feature-control-theme.meccartplace.pages.dev';
return new Response(`<!doctype html><html lang="pt-BR" data-bs-theme="light"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Marketing | MECCARTPLACE</title><link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/@tabler/core@1.8.2/dist/css/tabler.min.css"><link rel="stylesheet" href="/assets/admin.css"><link rel="stylesheet" href="/assets/marketing.css"><script src="/assets/admin-theme.js"></script><script type="module" src="/assets/marketing.js"></script><script type="module" src="/assets/experiments.js"></script>${preview ? '<script type="module" src="/assets/affiliate-reconciliation-ui.js"></script><script type="module" src="/assets/marketing-flow-ui.js"></script><script type="module" src="/assets/campaign-pace-ui.js"></script><script type="module" src="/assets/shopee-links-ui.js"></script><script type="module" src="/assets/affiliate-link-guard-ui.js"></script><link rel="stylesheet" href="/assets/organic-editorial.css"><script type="module" src="/assets/organic-editorial-ui.js"></script><script type="module" src="/assets/organic-funnel-ui.js"></script>' : ''}${preview?editorialStyles:''}</head><body>${sidebar('/admin/marketing')}<main id="admin-content" tabindex="-1">
<header class="page-header"><div><h1>Marketing</h1><p>Crie campanhas, divulgue seus links e acompanhe resultados.</p></div><div class="actions">${preview?'<a class="btn btn-outline-primary" href="#editorial">Editorial orgânico</a>':''}<button type="button" id="marketing-new" class="btn btn-primary" disabled>+ Nova campanha</button></div></header>
${preview?editorialRoute('links'):''}
${workspaceLinks(preview?[['fluxo','Próximo passo'],['campanhas','Campanhas'],['links-afiliado','Conferir link'],['links-shopee','Registrar Shopee'],
 ['funil-organico','Funil orgânico'],['editorial','Editorial orgânico'],['conciliacao','Conciliação'],['experimentos','Experimentos'],['oferta-instagram','Oferta para Instagram'],['desempenho','Desempenho'],['calendario','Calendário']]:
 [['campanhas','Campanhas'],['experimentos','Experimentos'],['oferta-instagram','Oferta para Instagram'],['desempenho','Desempenho'],['calendario','Calendário']],preview?{primary:4}:{})}
<div class="quick-actions"><select id="marketing-period" class="form-select" aria-label="Período"><option value="7">Últimos 7 dias</option><option value="30" selected>Últimos 30 dias</option><option value="90">Últimos 90 dias</option></select><button type="button" id="marketing-refresh" class="btn btn-outline-secondary">Atualizar</button><button type="button" id="marketing-export" class="btn btn-outline-secondary" disabled>Exportar relatório</button></div>
<p id="marketing-message" class="admin-loading" role="status">Buscando campanhas…</p><div id="marketing-metrics" class="metrics"></div>
${preview ? `<section id="fluxo" class="card panel">
 <div class="panel-header"><div><h2>Próximo passo do marketing</h2><p class="hint">Veja primeiro o que está esperando sua decisão ou impedindo uma campanha de avançar.</p></div><button type="button" id="flow-refresh" class="btn btn-outline-secondary">Atualizar fluxo</button></div>
 <section id="ritmo-campanhas" class="flow-priority" aria-labelledby="pace-title">
  <div class="panel-header"><h3 id="pace-title">Ritmo das campanhas <span class="ops-state" data-intent="decision" data-pace="level">…</span></h3><button type="button" class="btn btn-outline-secondary" data-intent="audit" data-pace="refresh">Atualizar ritmo</button></div>
  <p class="hint" data-pace="counts"></p><p data-pace="limits"></p><p class="hint" data-pace="next"></p>
  <p class="hint">Campanhas já ativas não são encerradas pela trava. Mídia paga não é liberada por este controle.</p>
  <details class="flow-more"><summary>Sinais de demanda e mudança de nível</summary>
   <p data-pace="signals"></p><p class="hint" data-pace="advance"></p>
   <form data-pace="form" class="actions" hidden>
    <label>Mudança de nível<select data-pace="direction" class="form-select" required></select></label>
    <label>Motivo da decisão<input data-pace="reason" class="form-control" minlength="8" maxlength="240" required></label>
    <button type="submit" class="btn btn-outline-secondary" data-intent="decision" data-pace="submit">Registrar novo limite</button>
   </form>
   <details data-pace="log" hidden><summary>Histórico de mudanças</summary><ul data-pace="history"></ul></details>
  </details><p role="status" data-pace="note">Consultando o ritmo…</p>
 </section>
 <p id="flow-status" class="hint" role="status">Carregando as etapas…</p>
 <div id="flow-filters" class="actions" aria-label="Etapas do marketing" role="group" hidden>
  <button type="button" class="btn btn-outline-secondary" data-flow="review" aria-pressed="true">Revisar</button>
  <button type="button" class="btn btn-outline-secondary" data-flow="blocked" aria-pressed="false">Resolver pendência</button>
  <button type="button" class="btn btn-outline-secondary" data-flow="ready" aria-pressed="false">Prontas para avançar</button>
  <button type="button" class="btn btn-outline-secondary" data-flow="active" aria-pressed="false">Acompanhar</button>
 </div>
 <div class="flow-priority" id="flow-priority" hidden></div><div id="flow-items"></div>
 <details id="flow-facts" class="flow-more" hidden><summary>Conferência de informações</summary>
  <p id="flow-facts-totals" class="hint"></p><p class="hint">Analisa os textos de campanhas planejadas e ativas. Conteúdo sem preço não dispensa revisão humana de produto, fotos e outras afirmações.</p><a href="/admin/ofertas">Abrir monitor de ofertas</a>
 </details>
</section>` : ''}
${preview ? `<section id="funil-organico" class="card panel">
 <div class="panel-header"><div><h2>Funil orgânico · Redmi Buds 6 Play</h2><p class="hint">Conteúdo útil primeiro. Indicação com transparência quando alguém pedir. Vitrine só quando houver procura.</p></div>
 <button type="button" id="funnel-refresh" class="btn btn-outline-secondary">Atualizar funil</button></div>
 <p id="funnel-status" role="status" class="hint">Lendo o piloto…</p>
 <div id="funnel-content"></div>
 </section>` : ''}
${preview ? `<section id="editorial" class="card panel">
 <div class="panel-header"><div><h2>Editorial orgânico</h2><p class="hint">Confira fontes, avalie o produto e prepare uma recomendação sem preço. Nada é divulgado automaticamente.</p></div></div>
 <ol class="organic-steps"><li><strong>1. Buscar</strong><span>Confira a variante em uma fonte pública.</span></li><li><strong>2. Avaliar</strong><span>Registre fatos, público e ressalvas.</span></li><li><strong>3. Revisar</strong><span>Ao aprovar, a campanha fica planejada.</span></li></ol>
 <div class="organic-grid">
  <div>
   <label for="organic-product">Produto da vitrine</label>
   <select class="form-select" id="organic-product" disabled></select>
   <p class="hint" id="organic-state" role="status">Carregando catálogo…</p>
   <div id="organic-evidence"></div>
   <div class="actions organic-actions">
    <button class="btn btn-primary" id="organic-queue" type="button" disabled>Enviar para revisão</button>
    <a class="btn btn-outline-secondary" id="organic-review" hidden>Abrir na revisão</a>
    <a class="btn btn-outline-secondary" href="#conciliacao">Conciliar comissão</a>
   </div>
   <p class="hint">Cliques medem interesse. Comissão só é confirmada pelo relatório oficial. Links de teste apontam para o Preview.</p>
  </div>
  <div>
   <form id="organic-lookup">
    <label for="organic-code">Buscar código de barras em base pública</label>
    <div class="organic-row"><input id="organic-code" class="form-control" required inputmode="numeric" pattern="[0-9]{13}" maxlength="13" placeholder="13 dígitos"><button type="submit" class="btn btn-outline-secondary">Buscar</button></div>
    <p class="hint" id="organic-lookup-status" role="status">Open Beauty Facts. Ficha colaborativa, não comprova variante, estoque ou comissão.</p>
   </form>
   <details id="organic-registration">
    <summary>Registrar fonte e evidência verificadas</summary>
    <form id="organic-form">
     <label>Tipo de fonte<select name="sourceType" class="form-select" required><option value="manufacturer">Fabricante</option><option value="independent">Fonte independente</option></select></label>
     <label>Nome da fonte<input name="sourceTitle" class="form-control" maxlength="90" required></label>
     <label>Endereço da fonte<input name="sourceUrl" class="form-control" type="url" maxlength="400" required></label>
     <label>Variante exata<input name="variant" class="form-control" maxlength="130" required></label>
     <label>Fatos observados na fonte<textarea name="facts" class="form-control" maxlength="350" rows="2" required></textarea></label>
     <label>Para quem faz sentido<textarea name="fits" class="form-control" maxlength="220" rows="2" required></textarea></label>
     <label>Ressalva<textarea name="caution" class="form-control" maxlength="220" rows="2" required></textarea></label>
     <label class="organic-attest"><input type="checkbox" name="attested" required> Conferi a variante e separei fatos da opinião. Sem alegações comerciais.</label>
     <button type="submit" class="btn btn-primary">Guardar e enviar para revisão</button>
    </form>
   </details>
  </div>
 </div>
 <p id="organic-feedback" class="hint" role="status"></p>
</section>
` : ''}
<section id="campanhas" class="card panel"><h2>Campanhas</h2><p class="hint">Crie um link por canal. Apenas campanhas ativas registram métricas. Os links levam à vitrine, não substituem links de afiliados.</p>${preview?'<nav class="campaign-views actions" aria-label="Organizar campanhas" id="campaign-views"><button class="btn btn-outline-secondary" type="button" data-campaign-view="active">Ativas</button><button class="btn btn-outline-secondary" type="button" data-campaign-view="planned">Planejadas</button><button class="btn btn-outline-secondary" type="button" data-campaign-view="finished">Encerradas</button></nav><p id="campaign-list-status" class="hint" role="status"></p>':''} <div class="catalog-tools"><input id="marketing-search" class="form-control" type="search" placeholder="Buscar campanha" aria-label="Buscar campanha ou produto"><select id="marketing-filter" class="form-select" aria-label="Situação"><option value="all">Todas</option><option value="planned">Planejadas</option><option value="active">Ativas</option><option value="paused">Pausadas</option><option value="finished">Encerradas</option></select></div>${preview?'<div id="draft-batch" class="actions" hidden><button type="button" id="draft-batch-open" class="btn btn-outline-secondary" disabled>Encerrar selecionadas</button><button type="button" id="draft-batch-clear" class="btn btn-outline-secondary" disabled>Limpar seleção</button><span id="draft-batch-count" class="hint" role="status"></span></div>':''}<div id="marketing-campaigns"></div></section>
${preview ? `<section id="links-shopee" class="card panel">
<div class="panel-header"><h2>Links Shopee</h2><button type="button" class="btn btn-outline-secondary" id="shopee-refresh">Atualizar links</button></div>
<p class="hint">O anúncio direto identifica o produto, mas não é um link de afiliado. Se você já gerou o link no portal, registre-o com o Sub ID e depois clique em Conferir para divulgação. Gerar pela API só deixa o pedido na fila até o acesso à API ser configurado. Nada é publicado aqui.</p>
<form>
<div class="grid">
<label>Campanha revisada<select id="shopee-campaign" class="form-select" required><option value="">Buscando campanhas…</option></select></label>
<label>Link direto do anúncio<input id="shopee-origin" class="form-control" type="url" maxlength="500" required placeholder="https://shopee.com.br/product/…"></label>
<label>Operação<select id="shopee-link-mode" class="form-select"><option value="manual">Registrar link já gerado</option><option value="queue">Gerar pela API oficial</option></select></label>
</div>
<div id="shopee-manual-fields" class="grid" hidden>
<label>Link de afiliado existente<input id="shopee-short" class="form-control" type="url" maxlength="80"></label>
<label>Sub ID usado no portal<input id="shopee-sub-id" class="form-control" maxlength="40" pattern="[a-zA-Z0-9]+"></label>
</div>
<label class="d-block my-2"><input id="shopee-confirm" type="checkbox" required> Conferi se o anúncio corresponde ao produto e à variante aprovada.</label>
<button class="btn btn-primary" type="submit" id="shopee-link-submit" disabled>Registrar link existente</button>
</form>
<p id="shopee-link-status" class="hint mt-2" role="status">Carregando fila…</p>
<div id="shopee-link-results"></div>
</section>` : ''}
${preview ? `<section id="links-afiliado" class="card panel">
<div class="panel-header"><h2>Links de afiliado</h2><button type="button" class="btn btn-outline-secondary" id="release-refresh">Atualizar conferências</button></div>
<p class="hint">Abra o link e confira a loja, o produto e a variante. No caso da Shopee, primeiro gere ou registre o link em <a href="#links-shopee">Links Shopee</a>. Para o Mercado Livre, cole o endereço completo da barra depois de abrir seu link curto. Não precisa converter o endereço /up/MLBU se ele trouxer o identificador do anúncio. Link conferido não equivale a autorização para publicar.</p>
<form id="release-form">
<div class="grid">
<label>Produto ou campanha<select id="release-item" class="form-select" required><option value="">Carregando…</option></select></label>
<label>Link de afiliado<input id="release-link" type="url" class="form-control" readonly></label>
<label><span id="release-listing-label">Anúncio direto do mesmo produto</span><input id="release-listing" type="url" class="form-control" maxlength="1000" required></label>
</div>
<a id="release-open" href="#" target="_blank" rel="noopener noreferrer" hidden>Abrir para conferir</a>
<label class="d-block my-2"><input id="release-confirm" type="checkbox" required> Conferi o destino e a variante, e o link de afiliado pertence à nossa conta.</label>
<button class="btn btn-primary" id="release-save" type="submit" disabled>Confirmar link</button>
</form>
<p id="release-status" class="hint mt-2" role="status">Carregando conferências…</p><p><a id="release-shopee-next" href="#links-shopee" class="route-button" hidden>Registrar link na Shopee</a> <a id="release-publication-next" class="route-button btn btn-primary" hidden>Voltar ao material na Sala</a></p>
</section>` : ''}
${preview ? `<section id="conciliacao" class="card panel">
<div class="panel-header"><h2>Conciliação de afiliados</h2><button type="button" class="btn btn-outline-secondary" id="affiliate-refresh">Atualizar</button></div>
<p class="hint">Vincule uma etiqueta oficial por peça. Compare visualizações e cliques da campanha com o relatório do parceiro; as janelas podem ser diferentes. A importação não altera o Financeiro. Cole apenas resultados de links oficiais que realmente usaram a etiqueta; vincular a etiqueta não altera o link público da vitrine.</p>
<div id="affiliate-reconcile">
<form id="affiliate-map-form" class="grid">
<label>Parceiro<select id="affiliate-partner" class="form-select"><option value="mercadolivre">Mercado Livre</option><option value="magalu">Magalu</option><option value="shopee">Shopee</option></select></label>
<label>Etiqueta oficial<input id="affiliate-label" class="form-control" maxlength="80" required></label>
<label>Campanha (UTM)<select id="affiliate-campaign" class="form-select" required></select></label>
<div class="actions"><button class="btn btn-primary" type="submit" disabled>Vincular etiqueta</button></div>
</form>
<form id="affiliate-import-form">
<label for="affiliate-rows">Colar linhas normalizadas do relatório</label>
<p id="affiliate-format" class="hint"><code>parceiro;etiqueta;referencia;situacao;centavos;data</code>. Use referência única do relatório sem dados do comprador, status pendente, aprovada ou estornada, valor em centavos e data da atualização AAAA-MM-DD. Este formulário não aceita o CSV original sem adaptação.</p>
<textarea id="affiliate-rows" class="form-control" rows="4" maxlength="40000" aria-describedby="affiliate-format" required></textarea>
<button class="btn btn-primary mt-2" type="submit" disabled>Importar resultados</button>
</form>
<p id="affiliate-status" role="status" class="hint">Carregando…</p><div id="affiliate-results"></div>
</div>
</section>` : ''}
<section id="oferta-instagram" class="card panel">
 <h2>Oferta para Instagram</h2>
 <p class="hint">Digite o valor para rascunhar. Para copiar a oferta ou baixar o Story, o valor deve bater com a cotação oficial recente do anúncio.</p>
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
  <p class="hint">Salve como planejada e ative a campanha antes de divulgar o link. No Story, adicione o link da campanha pelo adesivo de link.</p>
 </div>
</section>
<section id="experimentos" class="card panel">
 <div class="panel-header"><div><h2>Caderno de Experimentos</h2><p>Registre a hipótese, acompanhe a campanha e decida o que repetir.</p></div><div class="actions"><button id="experiment-pilot" type="button" class="btn btn-outline-primary" disabled>Piloto A/B 7 dias (Lattafa Asad)</button><button id="experiment-new" type="button" class="btn btn-primary" disabled>Novo experimento</button></div></div>
 <a class="btn btn-outline-primary" href="/admin/equipe#laboratorio">Comparar duas campanhas com a equipe</a>
 <p id="experiment-status" class="hint" role="status">Consultando experimentos…</p>
 <p class="hint">Cliques e visualizações usam datas UTC. Comissões conciliadas são agrupadas pela data de origem no relatório. Os valores podem mudar com a conciliação.</p>
 <div id="experiment-list" class="marketing-grid"></div>
</section>
<dialog id="experiment-dialog" aria-labelledby="experiment-title">
 <form id="experiment-form">
  <h2 id="experiment-title"></h2>
  <div id="experiment-fields" class="fields"></div>
  <p id="experiment-error" role="alert"></p>
  <div class="actions">
   <button id="experiment-cancel" type="button" class="btn btn-outline-secondary">Cancelar</button>
   <button id="experiment-save" type="submit" class="btn btn-primary">Registrar</button>
  </div>
 </form>
</dialog>
<div id="desempenho" class="marketing-grid"><section class="card panel"><h2>Desempenho por canal</h2><div id="marketing-channels"></div></section><section class="card panel"><h2>Produtos mais clicados nas campanhas</h2><div id="marketing-ranking"></div></section></div>
<section id="calendario" class="card panel"><div class="panel-header"><h2>Calendário editorial</h2><input type="month" id="marketing-month" class="form-control" aria-label="Mês do calendário"></div><div id="marketing-calendar"></div><p class="hint">A data organiza o planejamento. Não publica nem ativa campanhas automaticamente.</p></section>
<p class="hint">Métricas agregadas em dias UTC. Visualizações e cliques podem se repetir; não representam pessoas únicas, pedidos ou comissões. Sem cookies de atribuição: o parâmetro precisa estar presente na página.</p>
${preview ? `<dialog id="draft-batch-dialog" aria-labelledby="draft-batch-title">
  <form id="draft-batch-form">
   <h2 id="draft-batch-title">Encerrar campanhas selecionadas?</h2>
   <p>Os rascunhos vão para Encerradas. Links, rascunhos e dados são preservados. Nenhuma campanha será apagada.</p>
   <ul id="draft-batch-review"></ul><p id="draft-batch-error" role="alert"></p>
   <div class="actions"><button class="btn btn-outline-secondary" id="draft-batch-cancel" type="button">Cancelar</button><button class="btn btn-primary" id="draft-batch-save" type="submit">Confirmar encerramento</button></div>
  </form>
 </dialog>` : ''}
<dialog id="marketing-dialog"><form id="marketing-form"><h2 id="marketing-title"></h2><div id="marketing-fields"></div><p id="marketing-error" role="alert"></p><div class="actions"><button type="button" id="marketing-cancel" class="btn btn-outline-secondary">Cancelar</button><button type="submit" id="marketing-save" class="btn btn-primary">Salvar</button></div></form></dialog>
</main></body></html>`,{headers:{'Content-Type':'text/html; charset=utf-8'}})}
