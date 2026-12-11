import { sidebar } from '../../lib/admin-shell.js';

export function onRequestGet() {
  return new Response(`<!doctype html><html lang="pt-BR" data-bs-theme="light"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Time de IA | MECCARTPLACE</title>
<link rel="icon" href="/assets/favicon.svg">
<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/@tabler/core@1.8.2/dist/css/tabler.min.css">
<link rel="stylesheet" href="/assets/admin.css">
<link rel="stylesheet" href="/assets/jobs.css">
<script src="/assets/admin-theme.js"></script>
<script src="/assets/team.js" defer></script>
</head><body>${sidebar('/admin/equipe')}<main>
<header class="page-header">
  <div><h1>Time de IA</h1><p>Equipe autônoma conectada ao seu catálogo, marketing, SEO e métricas no modo 100% automático.</p></div>
  <div class="actions">
    <button id="team-refresh" type="button" class="btn btn-outline-secondary">Atualizar</button>
    <button id="team-run-all" type="button" class="btn btn-primary">Executar time agora</button>
  </div>
</header>
<section class="card panel">
  <h2>Conexão com provedor de IA (Gemini)</h2>
  <p id="team-provider-status" role="status">Verificando…</p>
  <p class="hint">Os agentes ativos rodam automaticamente pelo Cron do Worker a cada 15 minutos (respeitando o intervalo de cada agente) ou sob demanda pelo botão acima.</p>
</section>
<p id="team-message" role="status"></p>
<div id="team-cards" class="job-grid"></div>
<section class="card panel">
  <h2>Diário de trabalho do time</h2>
  <p class="hint">Últimas 30 entregas registradas pelos agentes (pesquisas, campanhas criadas, publicações automáticas e análises).</p>
  <div class="table-responsive"><table class="table"><thead><tr><th>Agente</th><th>Data</th><th>Status</th><th>Entrega</th></tr></thead><tbody id="team-logs"></tbody></table></div>
</section>
</main></body></html>`, { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
}
