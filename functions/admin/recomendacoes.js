import { sidebar, sectionLinks } from '../../lib/admin-shell.js';

export function onRequestGet() {
  return new Response(`<!doctype html><html lang="pt-BR" data-bs-theme="light"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Ações recomendadas | MECCARTPLACE</title>
<link rel="icon" href="/assets/favicon.svg">
<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/@tabler/core@1.8.2/dist/css/tabler.min.css">
<link rel="stylesheet" href="/assets/admin.css">
<link rel="stylesheet" href="/assets/team.css">
<script src="/assets/admin-theme.js"></script>
<script src="/assets/recommendations.js" defer></script>
</head><body>${sidebar('/admin/recomendacoes')}<main id="admin-content" tabindex="-1">
<header class="page-header">
  <div><h1>Ações recomendadas</h1><p>Veja o que cada agente recomenda e encaminhe novos produtos para avaliação.</p></div>
  <div class="actions">
    <a id="rec-whatsapp" href="https://wa.me/" target="_blank" rel="noopener noreferrer" class="btn btn-outline-secondary">Abrir resumo no WhatsApp</a>
    <a href="/admin/equipe" class="btn btn-outline-secondary">Agentes de IA</a>
    <button id="rec-refresh" type="button" class="btn btn-primary">Atualizar</button>
  </div>
</header>
${sectionLinks([['acoes','Ações recomendadas'],['importar-link','Importar por link']])}
<p id="rec-status" role="status"></p>
<section id="importar-link" class="card panel" style="margin-bottom:18px">
  <div class="panel-header"><div><h2>Propor produto por link</h2><p class="hint">Cole o link do Mercado Livre para preparar uma proposta. O Conselho vota e a administração revisa antes da publicação.</p></div></div>
  <form id="quick-import-form" style="display:flex;flex-wrap:wrap;gap:10px;align-items:center">
    <input id="quick-import-url" type="url" class="form-control" aria-label="Link do anúncio" style="flex:2 1 280px" required placeholder="https://meli.la/... ou https://www.mercadolivre.com.br/...">
    <input id="quick-import-cat" type="text" class="form-control" aria-label="Categoria opcional" style="flex:1 1 160px" placeholder="Categoria (opcional)">
    <button id="quick-import-btn" type="submit" class="btn btn-primary">Enviar ao Conselho</button>
  </form>
</section>
<div id="rec-charts" class="team-grid"></div>
<section id="acoes" class="card panel">
  <div class="panel-header"><div><h2>O que fazer agora (por especialista)</h2><p class="hint">Cada cartão traduz a última análise do Agentes de IA em uma ação simples.</p></div></div>
  <div id="rec-cards" class="team-grid"></div>
</section>
</main></body></html>`, { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
}
