import { sidebar } from '../../lib/admin-shell.js';

export function onRequestGet() {
  return new Response(`<!doctype html><html lang="pt-BR" data-bs-theme="light"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Redes e Mídias | MECCARTPLACE</title>
<link rel="icon" href="/assets/favicon.svg">
<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/@tabler/core@1.8.2/dist/css/tabler.min.css">
<link rel="stylesheet" href="/assets/admin.css">
<link rel="stylesheet" href="/assets/jobs.css">
<script src="/assets/admin-theme.js"></script>
<script src="/assets/social-connections.js" defer></script>
</head><body>${sidebar('/admin/conexoes')}<main>
<header class="page-header">
  <div><h1>Redes Sociais e Mídias</h1><p>Conecte sua conta do Instagram / Meta para publicar ofertas e vincule seus canais oficiais.</p></div>
  <a href="/admin/marketing" class="btn btn-outline-secondary">Ir para Marketing</a>
</header>
<section class="card panel">
  <h2>Integração OAuth (Instagram / Meta)</h2>
  <p id="social-oauth-status" role="status">Verificando credenciais…</p>
  <p class="hint">URL de redirecionamento (Callback): <code id="social-callback">…</code></p>
  <div class="actions">
    <a id="social-meta-btn" href="/admin/social-data?action=start&provider=meta" class="btn btn-primary">Conectar com Instagram / Meta</a>
  </div>
</section>
<p id="social-message" role="status"></p>
<div id="social-cards" class="job-grid"></div>
</main></body></html>`, { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
}
