export const browserManualAssets='<link rel="stylesheet" href="/assets/browser-manual.css"><script type="module" src="/assets/browser-manual.js"></script>';
export const browserManualView=()=>`<div class="browser-manual" id="fila-hoje" data-browser-manual aria-labelledby="browser-manual-title">
 <div class="bm-head"><div><h3 id="browser-manual-title">Fila de Hoje · Conferência rápida</h3><p class="hint">Abra o anúncio, confira o valor e registre. Aprovação é uma etapa separada.</p></div><button type="button" class="btn btn-outline-secondary" data-bm-refresh>Atualizar fila</button></div>
 <p role="status" data-bm-status>Consultando produtos ativos.</p><div class="bm-grid" data-bm-products></div>
 </div>`;
