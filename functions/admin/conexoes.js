import { sidebar, workspaceLinks } from '../../lib/admin-shell.js';

export function onRequestGet() {
  return new Response(`<!doctype html><html lang="pt-BR" data-bs-theme="light"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Redes e Mídias | MECCARTPLACE</title>
<link rel="icon" href="/assets/favicon.svg">
<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/@tabler/core@1.8.2/dist/css/tabler.min.css">
<link rel="stylesheet" href="/assets/admin.css">
<link rel="stylesheet" href="/assets/jobs.css">
<link rel="stylesheet" href="/assets/social-inbox.css">
<script src="/assets/admin-theme.js"></script>
<script src="/assets/social-connections.js" defer></script>
<script src="/assets/social-inbox.js" defer></script>
</head><body>${sidebar('/admin/conexoes')}<main id="admin-content" tabindex="-1">
<header class="page-header">
  <div><h1>Redes Sociais e Mídias</h1><p>Acompanhe publicações, organize comentários e prepare respostas para revisão.</p></div>
  <a href="/admin/marketing#oferta-instagram" class="btn btn-outline-secondary">Preparar oferta no Marketing</a>
</header>
${workspaceLinks([['instagram','Instagram'],['canais','Canais e conexões']])}
<section id="instagram" class="card panel social-inbox" aria-labelledby="ig-inbox-title">
  <div class="panel-header">
    <h2 id="ig-inbox-title">Instagram</h2>
    <div class="actions">
      <button id="ig-refresh" type="button" class="btn btn-outline-secondary">Atualizar da Meta</button>
      <a href="/admin/revisoes#propostas" class="btn btn-outline-secondary">Abrir fila de revisão</a>
    </div>
  </div>
  <p id="ig-status" role="status">Consultando conexão…</p>
  <div id="ig-workspace" hidden>
    <label class="form-label" for="ig-account">Conta profissional</label>
    <select class="form-select" id="ig-account"></select>
    <div class="ig-columns">
      <section aria-labelledby="ig-media-title">
        <h3 id="ig-media-title">Publicações</h3>
        <div class="ig-filters">
          <label>Buscar legenda<input class="form-control" id="ig-media-search" type="search"></label>
          <label>Formato<select class="form-select" id="ig-media-type">
            <option value="">Todos</option><option value="IMAGE">Foto</option>
            <option value="VIDEO">Vídeo</option><option value="REELS">Reels</option>
            <option value="CAROUSEL_ALBUM">Carrossel</option>
          </select></label>
        </div>
        <p id="ig-media-count" class="hint" role="status"></p>
        <div id="ig-media-list" class="ig-list"></div>
        <button class="btn btn-outline-secondary" id="ig-media-more" type="button" hidden>Carregar mais publicações</button>
      </section>
      <section aria-labelledby="ig-comments-title">
        <h3 id="ig-comments-title" tabindex="-1">Comentários</h3>
        <p id="ig-comments-status" role="status">Selecione uma publicação.</p>
        <div id="ig-thread" hidden>
          <div class="ig-filters">
            <label>Buscar texto ou perfil<input class="form-control" id="ig-comment-search" type="search"></label>
            <label>Status da resposta<select class="form-select" id="ig-comment-state">
              <option value="all">Todos</option><option value="">Sem rascunho</option>
              <option value="awaiting_review">Em revisão</option><option value="reviewed">Liberada para envio</option>
              <option value="rejected">Recusada</option>
            </select></label>
          </div>
          <p id="ig-comment-count" class="hint" role="status"></p>
          <div id="ig-comments-list" class="ig-list"></div>
          <button class="btn btn-outline-secondary" id="ig-comments-more" type="button" hidden>Carregar mais comentários</button>
        </div>
      </section>
    </div>
  </div>
  <dialog id="ig-editor" class="card panel" aria-labelledby="ig-editor-title">
    <h3 id="ig-editor-title">Escrever resposta</h3>
    <p id="ig-editor-comment"></p>
    <form id="ig-editor-form">
      <label class="form-label" for="ig-reply">Resposta</label>
      <textarea id="ig-reply" class="form-control" rows="4" maxlength="500" required></textarea>
      <p class="hint">Após aprovação, envie a resposta manualmente no Instagram.</p>
      <p id="ig-editor-status" role="status"></p>
      <div class="actions">
        <button id="ig-save" class="btn btn-primary" type="submit">Enviar para revisão</button>
        <button id="ig-cancel" class="btn btn-outline-secondary" type="button">Cancelar</button>
      </div>
    </form>
  </dialog>
</section>
<details id="canais" class="card panel">
<summary>Configurar canais e conexões</summary>
<section>
  <h2>Integração OAuth (Instagram / Meta)</h2>
  <p id="social-oauth-status" role="status">Verificando credenciais…</p>
  <p class="hint">URL de redirecionamento (Callback): <code id="social-callback">…</code></p>
  <div class="actions">
    <a id="social-meta-btn" href="/admin/social-data?action=start&provider=meta" class="btn btn-primary">Conectar com Instagram / Meta</a>
  </div>
</section>
<p id="social-message" role="status"></p>
<div id="social-cards" class="job-grid"></div>
</details>
</main></body></html>`, { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
}
