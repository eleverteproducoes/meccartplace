import { sidebar } from '../../lib/admin-shell.js';
import { isFeedPreviewOrigin } from '../../lib/instagram-feed-preview.js';
import { publicationHref,reviewKey } from '../../assets/editorial-paths.js';

export function onRequestGet({request}) {
 const url=new URL(request.url);
 if(!isFeedPreviewOrigin(url))return new Response(null,{status:404});
 const review=reviewKey(url.searchParams.get('revisao'));
 const demo=!review&&url.searchParams.get('piloto')==='maya';
 const back=demo?'/admin/criativos#direcao-maya':publicationHref(review);
 const feed='/admin/instagram-feed-preview'+(review?'?revisao='+encodeURIComponent(review):'');
 return new Response(`<!doctype html><html lang="pt-BR" data-bs-theme="light"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Prévia das Redes | MECCARTPLACE</title><link rel="icon" href="/assets/favicon.svg">
<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/@tabler/core@1.8.2/dist/css/tabler.min.css">
<link rel="stylesheet" href="/assets/admin.css"><link rel="stylesheet" href="/assets/social-browser.css">
<script src="/assets/admin-theme.js"></script><script type="module" src="/assets/social-browser.js"></script>
</head><body>${sidebar('/admin/previews-redes',{socialPreview:true})}
<main id="admin-content" tabindex="-1">
<header class="page-header"><div><h1>Prévia das Redes</h1><p>Veja a mesma peça em cada rede antes de decidir onde divulgar.</p></div>
<a href="${back}" class="btn btn-outline-secondary">${demo?'Voltar ao Estúdio':review?'Voltar ao material':'Voltar à Sala de Publicação'}</a></header>
<div class="sb-shell" id="social-browser">
  <nav class="sb-tabs" aria-label="Redes sociais"></nav>
  <div class="sb-bar">
    <button type="button" class="btn btn-outline-secondary" id="sb-back" aria-label="Voltar de rede" disabled>←</button>
    <button type="button" class="btn btn-outline-secondary" id="sb-next" aria-label="Avançar de rede" disabled>→</button>
    <span class="sb-address" id="sb-address"></span>
    <a id="sb-external" class="btn btn-outline-secondary" target="_blank" rel="noopener noreferrer" hidden>Abrir perfil ↗</a>
  </div>
  <nav class="sb-views" aria-label="Modo de visualização">
   <button class="btn btn-outline-secondary" type="button" id="sb-draft-view" aria-controls="sb-draft">Prévia da peça</button>
   <button class="btn btn-outline-secondary" type="button" id="sb-live-view" aria-controls="sb-published">No ar</button>
  </nav>
  <div class="sb-body" id="sb-draft">
    <div class="sb-stage">
      <div class="sb-stagehead">
        <label for="sb-format">Formato <select class="form-select" id="sb-format"></select></label>
        <label for="sb-device">Tela <select class="form-select" id="sb-device"><option value="phone">Celular</option><option value="wide">Ampla</option></select></label>
      </div>
      <p class="sb-status" id="sb-mode" role="status"></p>
      <article class="sb-device" id="sb-device-view">
        <header class="sb-profile"><span class="sb-avatar" aria-hidden="true">CC</span><div><strong id="sb-profile"></strong><small id="sb-network"></small></div></header>
        <div class="sb-card" id="sb-card"><div class="sb-placeholder" id="sb-placeholder"><span aria-hidden="true">◇</span><small>Adicione uma imagem ou vídeo para visualizar</small></div>
        <div id="sb-media"></div><div class="sb-overlay" id="sb-overlay" aria-hidden="true"></div></div>
        <div id="sb-footprint" class="sb-footprint"></div>
        <p id="sb-preview-caption" class="sb-caption">A legenda de teste aparece aqui.</p>
      </article>
    </div>
    <aside class="sb-work" id="sb-review-card" hidden>
      <div><span class="sb-kicker">MATERIAL DO PAINEL · SOMENTE LEITURA</span><h2 id="sb-review-title">Carregando material…</h2><p id="sb-review-status" role="status"></p></div>
      <p id="sb-checks"></p>
      <div id="sb-affiliate" hidden><strong>Link conferido nesta versão</strong><p id="sb-affiliate-text"></p></div>
      <a href="${back}" class="btn btn-outline-secondary">${demo?'Voltar à direção da Maya':'Rever esta decisão'}</a>
    </aside>
    <aside class="sb-work" id="sb-local-card">
      <div><span class="sb-kicker">SOMENTE SIMULAÇÃO</span><h2>Testar uma peça</h2><p>O arquivo e a legenda ficam somente nesta aba. Nada é enviado ou publicado.</p></div>
      <label for="sb-file">Imagem ou vídeo do seu computador <input class="form-control" id="sb-file" type="file" accept="image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm,video/quicktime"></label>
      <p id="sb-file-status" class="sb-status" role="status"></p>
      <label for="sb-caption">Legenda de teste <textarea id="sb-caption" class="form-control" rows="4" maxlength="4000" placeholder="Cole aqui a legenda preparada pela Maya"></textarea></label>
      <button type="button" class="btn btn-outline-secondary" id="sb-example">Ver exemplo da marca</button>
      <button type="button" class="btn btn-outline-secondary" id="sb-clear" hidden>Limpar simulação</button>
      <a href="${feed}" id="sb-campaign" class="btn btn-outline-secondary">Ver prévias de campanhas elegíveis do Instagram</a>
    </aside>
  </div>
  <section class="sb-published" id="sb-published" hidden aria-labelledby="sb-published-title">
    <h2 id="sb-published-title">Publicações reais</h2><p id="sb-live" role="status"></p>
    <div id="sb-live-embed"></div><ul id="sb-live-items" class="sb-live-list"></ul>
    <div class="sb-live-actions"><button type="button" class="btn btn-outline-secondary" id="sb-refresh" hidden>Atualizar publicações</button><a href="/admin/conexoes#canais" class="btn btn-outline-secondary">Ver canais e conexões</a></div>
  </section>
  <noscript><p>Ative o JavaScript para trocar de rede e visualizar uma peça.</p></noscript>
</div></main></body></html>`,{headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','X-Robots-Tag':'noindex, nofollow'}});
}
