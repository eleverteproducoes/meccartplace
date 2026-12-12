import { sidebar } from '../../lib/admin-shell.js';

export function onRequestGet() {
  return new Response(`<!doctype html><html lang="pt-BR" data-bs-theme="light"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Sala de Publicação (Story &amp; Reel) | MECCARTPLACE</title>
<link rel="icon" href="/assets/favicon.svg">
<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/@tabler/core@1.8.2/dist/css/tabler.min.css">
<link rel="stylesheet" href="/assets/admin.css">
<link rel="stylesheet" href="/assets/team.css">
<link rel="stylesheet" href="/assets/publish-room.css">
<script src="/assets/admin-theme.js"></script>
<script src="/assets/publish-room.js" defer></script>
</head><body>${sidebar('/admin/publicacao')}<main>
<header class="page-header">
  <div>
    <h1>Sala de Teste &amp; Publicação (Story &amp; Reel)</h1>
    <p>Pré-visualize em 9:16 em tempo real, simule a publicação (Modo Teste) sem postar nas redes ou publique direto no Instagram/Facebook.</p>
  </div>
  <div class="actions">
    <a href="/admin/criativos" class="btn btn-outline-secondary">Estúdio da Maya</a>
    <a href="/links" target="_blank" rel="noopener noreferrer" class="btn btn-outline-secondary">Link na Bio (/links) ↗</a>
    <a href="/admin/conexoes" class="btn btn-outline-secondary">Redes e Mídias</a>
  </div>
</header>
<p id="pub-status" role="status"></p>

<section class="card panel" style="margin-bottom:18px">
  <div class="pub-top-bar">
    <div class="pub-field" style="flex:1;min-width:220px">
      <label for="pub-creative-select">Carregar criativo da Maya</label>
      <select id="pub-creative-select" class="form-select">
        <option value="">Novo rascunho a partir da vitrine…</option>
      </select>
    </div>
    <div class="pub-field" style="flex:1;min-width:220px">
      <label for="pub-product-select">Ou escolher produto da vitrine</label>
      <select id="pub-product-select" class="form-select">
        <option value="">Selecione um produto…</option>
      </select>
    </div>
    <div class="pub-field" style="min-width:210px">
      <label for="pub-mode">Modo da Sala</label>
      <select id="pub-mode" class="form-select">
        <option value="test">Modo Teste (Simulação segura)</option>
        <option value="live">Publicação Real (Meta API)</option>
      </select>
    </div>
    <div class="pub-field" style="min-width:210px">
      <label for="pub-target">Canal de destino</label>
      <select id="pub-target" class="form-select">
        <option value="instagram_story">Instagram Story (9:16)</option>
        <option value="instagram_feed">Instagram Feed (Foto)</option>
        <option value="facebook_page">Página do Facebook</option>
        <option value="all">Instagram + Facebook</option>
      </select>
    </div>
  </div>
</section>

<div class="pub-layout">
  <section class="card panel">
    <div class="panel-header">
      <div><h2>Editor ao vivo do criativo</h2><p class="hint">Qualquer alteração atualiza imediatamente a pré-visualização 9:16 ao lado (sem gastar cota de IA).</p></div>
    </div>

    <div class="pub-grid-2" style="margin-bottom:12px">
      <div class="pub-field">
        <label for="pub-title">Título do criativo</label>
        <input id="pub-title" type="text" class="form-control" maxlength="140" placeholder="Ex.: Lattafa Asad · Story + Reel">
      </div>
      <div class="pub-field">
        <label for="pub-campaign">ID da campanha (/?mc_campaign=...)</label>
        <input id="pub-campaign" type="text" class="form-control" maxlength="80" value="story-preview">
      </div>
    </div>

    <div class="pub-grid-2" style="margin-bottom:12px">
      <div class="pub-field">
        <label for="pub-duration">Duração do Story / Reel</label>
        <select id="pub-duration" class="form-select">
          <option value="7">Story curto (7s)</option>
          <option value="15" selected>Reel rápido (15s)</option>
          <option value="30">Reel review / prova social (30s)</option>
          <option value="45">Reel completo (45s)</option>
        </select>
      </div>
      <div class="pub-field">
        <label for="pub-trigger">Gatilho mental da postagem</label>
        <select id="pub-trigger" class="form-select">
          <option value="urgencia">Urgência &amp; Escassez</option>
          <option value="prova_social">Prova Social &amp; Autoridade</option>
          <option value="curiosidade">Curiosidade &amp; Gancho</option>
          <option value="beneficio">Benefício Direto &amp; Transformação</option>
          <option value="custo_beneficio" selected>Custo-Benefício &amp; Oportunidade</option>
          <option value="reteste">Experimento A/B (Novo Ângulo)</option>
        </select>
      </div>
    </div>

    <div class="pub-grid-2" style="margin-bottom:12px">
      <div class="pub-field">
        <label for="pub-headline">Headline do Story</label>
        <input id="pub-headline" type="text" class="form-control" maxlength="90" placeholder="Chamada principal na tela">
      </div>
      <div class="pub-field">
        <label for="pub-cta">Texto do botão CTA</label>
        <input id="pub-cta" type="text" class="form-control" maxlength="70" value="Confira a oferta na vitrine">
      </div>
    </div>

    <div class="pub-grid-2" style="margin-bottom:12px">
      <div class="pub-field">
        <label for="pub-price">Preço exibido</label>
        <input id="pub-price" type="text" class="form-control" maxlength="40" placeholder="R$ 199,90">
      </div>
      <div class="pub-field" style="justify-content:end">
        <label class="form-check" style="display:flex;align-items:center;gap:8px;margin-bottom:8px;cursor:pointer">
          <input id="pub-show-price" type="checkbox" class="form-check-input" checked>
          <span>Exibir selo de preço no Story/Reel</span>
        </label>
      </div>
    </div>

    <div class="pub-field" style="margin-bottom:12px">
      <label for="pub-image-url">URL da imagem (ou escolha uma foto da galeria abaixo)</label>
      <input id="pub-image-url" type="text" class="form-control" maxlength="500" placeholder="/media/...webp ou https://...">
      <div id="pub-thumbs" class="pub-thumbs"></div>
    </div>

    <div class="pub-field" style="margin-bottom:12px">
      <label>Cenas do Reel (15 segundos)</label>
      <div class="pub-scene-row">
        <input id="pub-s1-time" type="text" class="form-control" value="0–5s">
        <input id="pub-s1-text" type="text" class="form-control" placeholder="Texto de tela (Cena 1)">
        <input id="pub-s1-voice" type="text" class="form-control" placeholder="Fala / legenda (Cena 1)">
      </div>
      <div class="pub-scene-row">
        <input id="pub-s2-time" type="text" class="form-control" value="5–10s">
        <input id="pub-s2-text" type="text" class="form-control" placeholder="Texto de tela (Cena 2)">
        <input id="pub-s2-voice" type="text" class="form-control" placeholder="Fala / legenda (Cena 2)">
      </div>
      <div class="pub-scene-row">
        <input id="pub-s3-time" type="text" class="form-control" value="10–15s">
        <input id="pub-s3-text" type="text" class="form-control" placeholder="Texto de tela (Cena 3)">
        <input id="pub-s3-voice" type="text" class="form-control" placeholder="Fala / legenda (Cena 3)">
      </div>
    </div>

    <div class="pub-field" style="margin-bottom:14px">
      <label for="pub-caption">Legenda + Aviso de afiliado</label>
      <textarea id="pub-caption" rows="3" class="form-control" maxlength="2200" placeholder="Texto do post com divulgação de link de afiliado MECCARTPLACE."></textarea>
    </div>

    <div class="agent-actions" style="flex-wrap:wrap;gap:8px">
      <button id="pub-save-btn" type="button" class="btn btn-outline-secondary">Salvar rascunho (Sem IA)</button>
      <button id="pub-test-btn" type="button" class="btn btn-primary">Simular / Testar Publicação</button>
      <button id="pub-live-btn" type="button" class="btn btn-success" style="display:none">Publicar Agora (Real)</button>
      <button id="pub-dl-story" type="button" class="btn btn-outline-primary">Baixar Story PNG</button>
      <button id="pub-dl-reel" type="button" class="btn btn-outline-primary">Baixar Vídeo Reel</button>
    </div>
    <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-top:12px;padding-top:12px;border-top:1px solid var(--tblr-border-color,#e2e8f0)">
      <label for="pub-schedule-at" style="font-size:12px;font-weight:600">Agendar para:</label>
      <input id="pub-schedule-at" type="datetime-local" class="form-control" style="width:auto">
      <button id="pub-schedule-btn" type="button" class="btn btn-outline-primary">Agendar na Fila Automática</button>
    </div>
  </section>

  <aside class="phone-stage">
    <div class="phone-tabs">
      <button id="tab-story" type="button" class="btn btn-primary btn-sm">Preview Story (9:16)</button>
      <button id="tab-reel" type="button" class="btn btn-outline-primary btn-sm">Preview Reel 15s</button>
    </div>

    <div class="phone-frame">
      <canvas id="pub-canvas" class="phone-canvas" width="540" height="960"></canvas>
      <div id="ig-story-chrome" class="ig-story-chrome">
        <div class="ig-story-bars"><span></span><span></span><span></span></div>
        <div class="ig-story-user"><span class="ig-story-avatar">M</span><span>meccartplace · Preview</span></div>
      </div>
      <div id="ig-reel-chrome" class="ig-reel-chrome" style="display:none">
        <div><div class="ig-reel-icon">♥</div><span>Curtir</span></div>
        <div><div class="ig-reel-icon">💬</div><span>Comentar</span></div>
        <div><div class="ig-reel-icon">↗</div><span>Enviar</span></div>
      </div>
      <div id="safe-zone-overlay" class="safe-zone-overlay">
        <div class="safe-zone-top">Área do topo IG (evitar texto)</div>
        <div class="safe-zone-bottom">Área inferior IG (botões/legenda)</div>
      </div>
    </div>

    <div id="reel-controls" class="reel-controls" style="display:none">
      <button id="reel-play-btn" type="button" class="btn btn-primary btn-sm">▶ Play</button>
      <button id="reel-restart-btn" type="button" class="btn btn-outline-secondary btn-sm">↺</button>
      <div class="reel-progress"><div id="reel-progress-bar" class="reel-progress-bar"></div></div>
      <span id="reel-time-label" style="font-size:12px;font-variant-numeric:tabular-nums">0.0s / 15s</span>
    </div>

    <label class="form-check" style="display:flex;align-items:center;gap:8px;cursor:pointer;font-size:13px">
      <input id="pub-safezone-toggle" type="checkbox" class="form-check-input">
      <span>Mostrar área segura do Instagram (Safe Zone)</span>
    </label>
  </aside>
</div>

<section class="card panel" style="margin-top:20px">
  <div class="panel-header">
    <div><h2>Resultado do Teste &amp; Publicação</h2><p class="hint">Checklist de validação da Meta Graph API, status da conexão e payload simulado/enviado.</p></div>
  </div>
  <div id="pub-report"><p class="hint">Clique em "Simular / Testar Publicação" para validar imagem, token e legenda antes de publicar.</p></div>
</section>
<section class="card panel" style="margin-top:20px">
  <div class="panel-header">
    <div><h2>Fila de Publicações Agendadas</h2><p class="hint">O Worker verifica a cada 5 minutos e publica automaticamente no horário marcado.</p></div>
  </div>
  <div id="pub-queue"></div>
</section>
</main></body></html>`, { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
}
