import { sidebar } from '../../lib/admin-shell.js';

export function onRequestGet() {
  return new Response(`<!doctype html><html lang="pt-BR" data-bs-theme="light"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Recomendações do Time | MECCARTPLACE</title>
<link rel="icon" href="/assets/favicon.svg">
<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/@tabler/core@1.8.2/dist/css/tabler.min.css">
<link rel="stylesheet" href="/assets/admin.css">
<link rel="stylesheet" href="/assets/team.css">
<script src="/assets/admin-theme.js"></script>
<script src="/assets/recommendations.js" defer></script>
</head><body>${sidebar('/admin/recomendacoes')}<main>
<header class="page-header">
  <div><h1>Recomendações fáceis do Time</h1><p>Resumo visual direto ao ponto com o que cada IA encontrou para aumentar suas vendas e parcerias.</p></div>
  <div class="actions">
    <a href="/admin/equipe" class="btn btn-outline-secondary">Gerenciar Time de IA</a>
    <button id="rec-refresh" type="button" class="btn btn-primary">Atualizar recomendações</button>
  </div>
</header>
<p id="rec-status" role="status"></p>
<div id="rec-charts" class="team-grid"></div>
<section class="card panel">
  <div class="panel-header"><div><h2>O que fazer agora (por especialista)</h2><p class="hint">Cada cartão traduz a última análise da IA em uma ação simples.</p></div></div>
  <div id="rec-cards" class="team-grid"></div>
</section>
</main></body></html>`, { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
}
