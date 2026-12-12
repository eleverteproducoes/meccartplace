import { sidebar, workspaceLinks } from '../../lib/admin-shell.js';

export function onRequestGet() {
  return new Response(`<!doctype html><html lang="pt-BR" data-bs-theme="light"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Recomendações do Ecossistema | MECCARTPLACE</title>
<link rel="icon" href="/assets/favicon.svg">
<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/@tabler/core@1.8.2/dist/css/tabler.min.css">
<link rel="stylesheet" href="/assets/admin.css">
<link rel="stylesheet" href="/assets/team.css">
<script src="/assets/admin-theme.js"></script>
<script src="/assets/recommendations.js" defer></script>
</head><body>${sidebar('/admin/recomendacoes')}<main>
<header class="page-header">
  <div><h1>Recomendações do Ecossistema</h1><p>Resumo visual em linguagem simples, importação em 1 clique e envio do resumo diário.</p></div>
  <div class="actions">
    <a id="rec-whatsapp" href="https://wa.me/" target="_blank" rel="noopener noreferrer" class="btn btn-outline-secondary">Enviar resumo no WhatsApp</a>
    <a href="/admin/equipe" class="btn btn-outline-secondary">Ecossistema de IA</a>
    <button id="rec-refresh" type="button" class="btn btn-primary">Atualizar</button>
  </div>
</header>
${workspaceLinks([['acoes-recomendadas', 'Recomendações'], ['importar-link', 'Importar produto']])}

<p id="rec-status" role="status"></p>
<section class="card panel" style="margin-bottom:18px" id="importar-link">
  <div class="panel-header"><div><h2>Importar produto em 1 clique</h2><p class="hint">Cole o link do Mercado Livre ou meli.la: o ecossistema busca nome, descrição, baixa a foto em WebP e submete ao Conselho.</p></div></div>
  <form id="quick-import-form" style="display:flex;flex-wrap:wrap;gap:10px;align-items:center">
    <input id="quick-import-url" type="url" class="form-control" style="flex:2 1 280px" required placeholder="https://meli.la/... ou https://www.mercadolivre.com.br/...">
    <input id="quick-import-cat" type="text" class="form-control" style="flex:1 1 160px" placeholder="Categoria (opcional)">
    <button id="quick-import-btn" type="submit" class="btn btn-primary">Importar e aprovar</button>
  </form>
</section>
<div id="rec-charts" class="team-grid" data-workspace-for="acoes-recomendadas"></div>
<section class="card panel" id="acoes-recomendadas">
  <div class="panel-header"><div><h2>O que fazer agora (por especialista)</h2><p class="hint">Cada cartão traduz a última análise do Ecossistema de IA em uma ação simples.</p></div></div>
  <div id="rec-cards" class="team-grid"></div>
</section>
</main></body></html>`, { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
}
