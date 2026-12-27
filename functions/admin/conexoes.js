import { renderAdminWorkspace } from '../../lib/admin-views.js';
import { onRequestGet as renderPrevias } from './previews-redes.js';
import { sidebar, workspaceLinks } from '../../lib/admin-shell.js';

function renderOwn({request}={}) {
  const preview=request&&new URL(request.url).origin==='https://feature-control-theme.meccartplace.pages.dev';
  return new Response(`<!doctype html><html lang="pt-BR" data-bs-theme="light"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Redes e Mídias | MECCARTPLACE</title>
<link rel="icon" href="/assets/favicon.svg">
<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/@tabler/core@1.8.2/dist/css/tabler.min.css">
<link rel="stylesheet" href="/assets/admin.css">
<link rel="stylesheet" href="/assets/jobs.css">
<link rel="stylesheet" href="/assets/social-inbox.css">
<link rel="stylesheet" href="/assets/social-metrics.css">
<script type="module" src="/assets/social-metrics.js"></script>
<link rel="stylesheet" href="/assets/team.css">
<script src="/assets/admin-theme.js"></script>
<script src="/assets/social-connections.js" defer></script>
<script src="/assets/social-inbox.js" defer></script>
<script type="module" src="/assets/social-team.js"></script>
${preview?'<script type="module" src="/assets/publishing-permissions.js"></script>':''}</head><body>${sidebar('/admin/conexoes',{socialPreview:preview})}<main id="admin-content" tabindex="-1">
<header class="page-header">
  <div><h1>Redes Sociais e Mídias</h1><p>Organize briefings, criativos e respostas da equipe de redes sociais.</p></div>
  ${preview?'':'<div class="actions"><a href="/admin/marketing#oferta-instagram" class="btn btn-outline-secondary">Preparar oferta no Marketing</a></div>'}
</header>
${workspaceLinks([['metricas-redes','Métricas'],['agentes-sociais','Equipe de redes'],['instagram','Instagram'],['canais','Canais e conexões']])}
<section id="metricas-redes" class="card panel" aria-labelledby="metrics-title">
 <div class="panel-header"><div><h2 id="metrics-title">Métricas das redes</h2><p class="hint">Acompanhe números reais por plataforma. O acesso aos relatórios completos depende da autorização de leitura de cada rede.</p></div><div class="actions"><label>Rede<select class="form-select" id="metrics-network-filter"><option value="">Todas</option></select></label><button class="btn btn-outline-secondary" id="metrics-refresh" type="button">Atualizar painel</button></div></div>
 <p id="metrics-status" role="status">Carregando relatórios.</p>
 <div id="metrics-cards" class="metric-cards"></div>
 <details id="metrics-entry"><summary>Registrar relatório oficial</summary><p class="hint">Copie apenas métricas verificadas no painel oficial. Deixe em branco o que não estiver disponível. Nunca some alcance entre plataformas.</p>
 <form id="metrics-form"><div class="metric-form-grid"><label>Rede<select id="metrics-network" class="form-select" required></select></label><label>Início<input type="date" id="metrics-start" class="form-control" required></label><label>Fim<input type="date" id="metrics-end" class="form-control" required></label><label>Data da conferência<input type="date" id="metrics-captured" class="form-control" required></label></div><div class="metric-form-grid mt-3" id="metrics-fields"></div><label class="form-check mt-3"><input type="checkbox" class="form-check-input" required> Conferi os números e o período no relatório oficial.</label><button id="metrics-save" type="submit" class="btn btn-primary mt-2">Salvar relatório</button></form></details>
</section>
<section id="agentes-sociais" class="card panel" aria-labelledby="social-team-title">
  <div class="panel-header">
    <div><h2 id="social-team-title">Equipe de redes</h2><p class="hint">Maya lidera a marca e o calendário editorial. Helena faz a revisão final. A equipe prepara rascunhos; o envio continua manual.</p></div>
    <div class="actions">
      <button id="social-team-refresh" type="button" class="btn btn-outline-secondary">Atualizar equipe</button>
      
    </div>
  </div>
  <p id="social-team-status" role="status">Carregando equipe de redes…</p>
  <div class="team-feed-layout" id="social-team-workspace" hidden>
    <div id="social-team-list" class="team-feed team-entry-list" role="group" aria-label="Agentes de redes"></div>
    <div class="social-team-detail">
      <header id="social-team-profile"></header>
      <div class="inspector-tabs" role="group" aria-label="Áreas do agente">
        <button type="button" class="inspector-tab" data-social-view="activity" aria-controls="social-team-activity" aria-pressed="true">Atividade</button>
        <button type="button" class="inspector-tab" data-social-view="requests" aria-controls="social-team-requests" aria-pressed="false">Briefings</button>
        <button type="button" class="inspector-tab" data-social-view="tools" aria-controls="social-team-tools" aria-pressed="false">Ferramentas</button>
      </div>
      <section id="social-team-activity" aria-label="Atividade do agente"></section>
      <section id="social-team-requests" aria-label="Briefings do agente" hidden>
        <div id="social-team-queue" class="team-feed"></div>
      </section>
      <section id="social-team-tools" aria-label="Ferramentas do agente" hidden>
        <div id="social-team-shortcuts" class="actions"></div>
        <form id="social-team-form" class="social-team-form">
          <label>Produto<select id="social-team-product" class="form-select" required></select></label>
          <label>Canal<select id="social-team-channel" class="form-select"><option value="instagram">Instagram</option><option value="facebook">Facebook</option></select></label>
          <label>Formato<select id="social-team-format" class="form-select"><option value="both">Story e Reel</option><option value="story">Story</option><option value="reel">Reel</option></select></label>
          <label class="social-team-brief">Briefing para a Maya<textarea id="social-team-brief" class="form-control" maxlength="200" rows="2" required></textarea></label>
          <div class="actions"><button id="social-team-submit" type="submit" class="btn btn-primary">Enviar briefing</button></div>
        </form>
      </section>
    </div>
  </div>
</section>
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
    <form id="ig-assist-form">
      <fieldset>
        <legend>Rascunhos programados</legend>
        <label class="form-check form-switch"><input class="form-check-input" type="checkbox" id="ig-assist-enabled">
          <span class="form-check-label">Preparar respostas da conta selecionada</span></label>
        <div class="ig-filters">
          <label>Destino da resposta<select class="form-select" id="ig-assist-destination"><option value="bio">Link na Bio</option>
            <option value="whatsapp">WhatsApp comercial na bio</option></select></label>
          <div class="actions">
            <button type="submit" class="btn btn-outline-primary">Salvar automação</button>
            <button id="ig-assist-scan" type="button" class="btn btn-outline-secondary">Consultar agora</button>
          </div>
        </div>
        <p class="hint" id="ig-assist-status" role="status">Os rascunhos seguem para revisão antes do envio manual.</p>
      </fieldset>
    </form>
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
              <option value="rejected">Recusada</option><option value="sent">Envio registrado</option>
            </select></label>
            <label>Assunto<select class="form-select" id="ig-comment-topic">
              <option value="">Todos</option><option value="price">Preço</option><option value="link">Link</option>
              <option value="delivery">Entrega</option><option value="other">Outros</option>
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
  ${preview?`<p>Salvar o endereço de um perfil não dá acesso para publicar. As permissões de publicação ficam separadas por rede.</p>
 <div class="actions"><button type="button" class="btn btn-outline-secondary" id="pub-meta-check">Checar permissões de publicação</button></div>
 <div class="row g-3 mt-1">
  <section class="col-sm-6"><h3>Instagram</h3><p id="pub-meta-status" role="status"></p><a class="btn btn-outline-primary" href="/admin/social-data?action=start&amp;publishing=1">Autorizar publicação no Instagram</a></section>
  <section class="col-sm-6"><h3>Facebook</h3><p id="pub-facebook-status" role="status"></p><a class="btn btn-outline-primary" href="/admin/social-data?action=start&amp;publishing=facebook">Autorizar publicação no Facebook</a></section>
 </div>`:''}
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


export function onRequestGet(context={}){
 return renderAdminWorkspace(context,'/admin/conexoes',{conexoes:renderOwn,previas:renderPrevias},renderOwn);
}
