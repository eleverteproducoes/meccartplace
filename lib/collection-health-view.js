export const collectionHealthAssets='<link rel="stylesheet" href="/assets/collection-health.css"><script type="module" src="/assets/collection-health.js"></script>';
export const collectionHealthView=()=>`<section class="card panel collection-health" aria-labelledby="collection-health-title" data-collection-health>
 <div class="panel-header"><div><h2 id="collection-health-title">Saúde da coleta de preços</h2><p class="hint">Somente produtos ativos e o anúncio atual. Não equivale a preço aprovado ou disponível na vitrine.</p></div><button type="button" class="btn btn-outline-secondary" data-collection-refresh>Atualizar indicadores</button></div>
 <p role="status" data-collection-status>Consultando última coleta válida…</p>
 <div class="collection-health-grid" data-collection-counts></div>
 <p class="hint" data-collection-advice></p>
 <details><summary>Conferir produtos que precisam de atenção</summary><ul data-collection-products></ul></details>
 </section>`;
