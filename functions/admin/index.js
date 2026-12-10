export function onRequestGet() {
  return new Response(`<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Tráfego | MECCARTPLACE</title>
<link rel="stylesheet" href="/assets/admin.css">
<script src="/assets/admin.js" defer></script>
</head>
<body>
<main>
<header><p>MECCARTPLACE</p><h1>Tráfego da vitrine</h1><p id="status" role="status">Carregando métricas…</p></header>
<div class="metrics">
<section><h2>Visualizações · 24 h</h2><strong id="views">—</strong></section>
<section><h2>Cliques em ofertas · 24 h</h2><strong id="clicks">—</strong></section>
<section><h2>Visualizações · 5 min</h2><strong id="recent">—</strong></section>
</div>
<section class="chart">
<h2>Atividade na última hora</h2>
<p><span class="views">●</span> Visualizações <span class="clicks">●</span> Cliques em ofertas</p>
<svg id="activity" viewBox="0 0 720 240" role="img" aria-label="Visualizações e cliques por intervalo de cinco minutos"></svg>
</section>
<section><h2>Cliques por produto · 24 h</h2>
<table><thead><tr><th scope="col">Produto</th><th scope="col">Cliques</th></tr></thead><tbody id="products"></tbody></table>
</section>
</main>
</body></html>`, { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
}
