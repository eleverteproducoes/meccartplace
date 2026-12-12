import { sidebar } from '../../lib/admin-shell.js';

export function onRequestGet() {
  return new Response(`<!doctype html><html lang="pt-BR" data-bs-theme="light"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Stories e Reels (Maya) | MECCARTPLACE</title>
<link rel="icon" href="/assets/favicon.svg">
<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/@tabler/core@1.8.2/dist/css/tabler.min.css">
<link rel="stylesheet" href="/assets/admin.css">
<link rel="stylesheet" href="/assets/team.css">
<script src="/assets/admin-theme.js"></script>
<script src="/assets/creatives.js" defer></script>
</head><body>${sidebar('/admin/criativos')}<main>
<header class="page-header">
  <div><h1>Estúdio de Stories &amp; Reels (Maya)</h1><p>A Maya produz Story em PNG + roteiro de Reel de 15s sob demanda dos agentes, vinculados à oferta e campanha para sua revisão manual.</p></div>
  <div class="actions">
    <button id="cr-pilot" type="button" class="btn btn-primary">Piloto Lattafa Asad (Reel + Story)</button>
    <a href="/admin/publicacao" class="btn btn-outline-primary">Sala de Publicação (Preview)</a>
    <a href="/admin/equipe" class="btn btn-outline-secondary">Ecossistema de IA</a>
  </div>
</header>
<p id="cr-status" role="status"></p>
<section class="card panel" style="margin-bottom:18px">
  <div class="panel-header"><div><h2>Solicitar novo criativo por agente</h2><p class="hint">Cada agente dispara um formato específico para evitar duplicidade e aproveitar o contexto da campanha.</p></div></div>
  <div class="role-toolbar" style="margin-bottom:10px">
    <button type="button" class="btn btn-outline-primary cr-req-btn" data-req="researcher">Lívia → Reel 15s (interesse)</button>
    <button type="button" class="btn btn-outline-primary cr-req-btn" data-req="priceintel">Lucas → Story com preço verificado</button>
    <button type="button" class="btn btn-outline-primary cr-req-btn" data-req="producthunter">Caio → Story/Reel com foto verificada</button>
    <button type="button" class="btn btn-outline-secondary cr-req-btn" data-req="analyst">Rafaela → Repetir experimento</button>
  </div>
  <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:10px;margin-bottom:10px">
    <select id="cr-duration" class="form-select" aria-label="Duração do criativo">
      <option value="0">Duração automática (Maya escolhe)</option>
      <option value="7">Story curto (7 segundos)</option>
      <option value="15">Reel rápido (15 segundos)</option>
      <option value="30">Reel review / prova social (30 segundos)</option>
      <option value="45">Reel completo (45 segundos)</option>
    </select>
    <select id="cr-trigger" class="form-select" aria-label="Gatilho mental da postagem">
      <option value="">Gatilho automático (Maya escolhe)</option>
      <option value="urgencia">Urgência &amp; Escassez</option>
      <option value="prova_social">Prova Social &amp; Autoridade</option>
      <option value="curiosidade">Curiosidade &amp; Gancho</option>
      <option value="beneficio">Benefício Direto &amp; Transformação</option>
      <option value="custo_beneficio">Custo-Benefício &amp; Oportunidade</option>
      <option value="reteste">Experimento A/B (Novo Ângulo)</option>
    </select>
  </div>
  <input id="cr-hypothesis" type="text" class="form-control" maxlength="200" placeholder="Hipótese opcional (ex.: Testar gancho focado em fixação prolongada no Lattafa Asad)">
</section>
<div id="cr-list" class="team-grid"></div>
</main></body></html>`, { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
}
