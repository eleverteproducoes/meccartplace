import { sidebar, workspaceLinks } from '../../lib/admin-shell.js';

export function onRequestGet({request}={}) {
  const preview=request?.url&&new URL(request.url).origin==='https://feature-control-theme.meccartplace.pages.dev';
  return new Response(`<!doctype html><html lang="pt-BR" data-bs-theme="light"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Recomendações do Ecossistema | MECCARTPLACE</title>
<link rel="icon" href="/assets/favicon.svg">
<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/@tabler/core@1.8.2/dist/css/tabler.min.css">
<link rel="stylesheet" href="/assets/admin.css">
<link rel="stylesheet" href="/assets/team.css">
<link rel="stylesheet" href="/assets/opportunity-radar.css">
<script src="/assets/admin-theme.js"></script>
<script src="/assets/recommendations.js" defer></script>
<script src="/assets/radar.js" defer></script>
</head><body>${sidebar('/admin/recomendacoes')}<main>
<header class="page-header">
  <div><h1>Recomendações do Ecossistema</h1><p>Resumo visual em linguagem simples, importação em 1 clique e envio do resumo diário.</p></div>
  <div class="actions">
    ${preview?'<a class="btn btn-outline-primary" href="/admin/marketing#editorial">Curadoria sem preço</a>':''}
    <a id="rec-whatsapp" href="https://wa.me/" target="_blank" rel="noopener noreferrer" class="btn btn-outline-secondary">Enviar resumo no WhatsApp</a>
    <a href="/admin/equipe" class="btn btn-outline-secondary">Ecossistema de IA</a>
    <button id="rec-refresh" type="button" class="btn btn-primary">Atualizar</button>
  </div>
</header>
${workspaceLinks([['radar', 'Radar de oportunidades'], ['acoes-recomendadas', 'Recomendações'], ['importar-link', 'Importar produto']])}

<p id="rec-status" role="status"></p>
<section class="card panel" id="radar" style="margin-bottom:18px">
  <div class="panel-header">
    <div><h2>Radar de Oportunidades</h2><p class="hint">Combina anúncios encontrados, categorias da loja e critérios de marca. Consulte fonte, preço observado e data antes de decidir.</p></div>
    <div class="actions">
      <a href="/admin/conexoes" class="btn btn-outline-secondary">Conectar Mercado Livre</a>
      <button id="opportunity-radar-refresh" type="button" class="btn btn-outline-secondary">Atualizar dados</button>
      <button id="opportunity-radar-discover" type="button" class="btn btn-primary">Pesquisar oportunidades</button>
    </div>
  </div>
  <p id="opportunity-radar-status" role="status" class="mt-2"></p>
  <p id="opportunity-radar-last" class="hint"></p>
  <section class="radar-store-signals" aria-labelledby="radar-store-signals-title">
    <div class="radar-store-heading">
      <div><h3 id="radar-store-signals-title">Interesse observado na MECCARTPLACE</h3><p class="hint">Cliques em links de produtos visíveis nos últimos 7 dias. É um sinal interno de interesse, não representa pedidos nem tendência do Mercado Livre.</p></div>
    </div>
    <div id="opportunity-radar-store-summary" class="radar-store-summary" role="status" aria-live="polite">Calculando sinais da loja…</div>
    <div id="opportunity-radar-store-list" class="radar-store-list"></div>
  </section>
  <div id="opportunity-radar-list"></div>
  <p class="hint mt-3">Selecionar guarda o anúncio para revisão e não o publica. A foto é apenas referência; não a baixe, edite nem use em materiais sem autorização registrada. Preço, frete e entrega são tratados pelo parceiro.</p>
</section>
<section class="card panel" style="margin-bottom:18px" id="importar-link">
  <div class="panel-header"><div><h2>Importar produto em 1 clique</h2><p class="hint">Cole um link do Mercado Livre ou meli.la. O importador salva a foto da listagem em WebP e envia os dados ao Conselho; só continue se a MECCARTPLACE tiver autorização ou licença para reutilizar essa imagem.</p></div></div>
  <form id="quick-import-form" style="display:flex;flex-wrap:wrap;gap:10px;align-items:center">
    <input id="quick-import-url" type="url" class="form-control" style="flex:2 1 280px" required placeholder="https://meli.la/... ou https://www.mercadolivre.com.br/...">
    <input id="quick-import-cat" type="text" class="form-control" style="flex:1 1 160px" placeholder="Categoria (opcional)">
    <label class="form-check d-flex align-items-start gap-2" style="flex:1 1 100%;margin:0"><input id="quick-import-rights" class="form-check-input" type="checkbox" required><span class="form-check-label">Confirmo que a MECCARTPLACE tem autorização ou licença para baixar e reutilizar a foto deste anúncio.</span></label>
    <button id="quick-import-btn" type="submit" class="btn btn-primary">Enviar ao Conselho</button>
  </form>
</section>
<div id="rec-charts" class="team-grid" data-workspace-for="acoes-recomendadas"></div>
<section class="card panel" id="acoes-recomendadas">
  <div class="panel-header"><div><h2>O que fazer agora (por especialista)</h2><p class="hint">Cada cartão traduz a última análise do Ecossistema de IA em uma ação simples.</p></div></div>
  <div id="rec-cards" class="team-grid"></div>
</section>
</main></body></html>`, { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
}
