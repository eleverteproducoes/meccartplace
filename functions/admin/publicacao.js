import { renderAdminWorkspace } from '../../lib/admin-views.js';
import { onRequestGet as renderCampanhas } from './marketing.js';
import { channelDesk } from '../../lib/publication-channels.js';
import { editorialRoute,editorialStyles } from '../../lib/editorial-route.js';
import { REVIEW_PREVIEW } from '../../lib/review-dedupe.js';
﻿import { sidebar, workspaceLinks } from '../../lib/admin-shell.js';

const redmiPilot = `<details id="redmi-manual-pilot" class="route-options clean-card-details">
 <summary>Piloto Redmi Branco na Shopee · conferência manual</summary>
 <p role="status" id="redmi-manual-status" class="hint">Abra para verificar se a campanha está pronta.</p>
 <div id="redmi-manual-links" class="actions" hidden>
  <a class="btn btn-outline-secondary" id="redmi-manual-listing" target="_blank" rel="noopener noreferrer">Abrir anúncio na Shopee</a>
  <a id="redmi-manual-affiliate" target="_blank" rel="noopener noreferrer">Conferir destino do link de afiliado</a>
 </div>
 <form id="redmi-manual-check" hidden class="pub-field">
  <label for="redmi-manual-variant">Variante selecionada no anúncio</label>
  <select id="redmi-manual-variant" class="form-select" required><option value="">Selecione após conferir</option></select>
  <label for="redmi-manual-price">Preço sem cupom (registro interno)</label>
  <input id="redmi-manual-price" class="form-control" inputmode="decimal" maxlength="7" placeholder="Ex.: 129,90" required>
  <label><input type="checkbox" id="redmi-manual-checked" required> Conferi que o link abre o anúncio acima, do mesmo vendedor, e que a variante está disponível pelo preço informado.</label>
  <div><button class="btn btn-primary">Registrar conferência manual</button></div>
 </form>
 <form id="redmi-manual-prepare" hidden class="pub-field">
  <label><input type="checkbox" id="redmi-manual-media" required> Revisei a peça da variante branca. Ela não mostra preço, desconto nem promessa de estoque.</label>
  <div><button class="btn btn-primary">Aprovar texto para copiar</button></div>
 </form>
 <div id="redmi-manual-copy" hidden class="pub-field">
  <label for="redmi-manual-ig">Instagram · legenda</label><textarea id="redmi-manual-ig" class="form-control" readonly rows="4"></textarea>
  <label for="redmi-manual-story">Instagram Stories · link do adesivo</label><input id="redmi-manual-story" class="form-control" readonly>
  <label for="redmi-manual-wa">WhatsApp · mensagem com link</label><textarea id="redmi-manual-wa" class="form-control" readonly rows="4"></textarea>
 </div>
 <p class="hint">A conferência expira em 10 minutos. Este piloto não libera a fila normal nem envia para as redes.</p>
</details>`;

function renderOwn({request}={}) {
  const modern=request&&new URL(request.url).origin===REVIEW_PREVIEW;
  return new Response(`<!doctype html><html lang="pt-BR" data-bs-theme="light"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Sala de Publicação (Story &amp; Reel) | MECCARTPLACE</title>
<link rel="icon" href="/assets/favicon.svg">
<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/@tabler/core@1.8.2/dist/css/tabler.min.css">
<link rel="stylesheet" href="/assets/admin.css">
<link rel="stylesheet" href="/assets/team.css">
<link rel="stylesheet" href="/assets/publish-room.css">${modern?'<link rel="stylesheet" href="/assets/publication-channels.css"><script type="module" src="/assets/publication-channels.js"></script>':''}
<script src="/assets/admin-theme.js"></script>
<script src="/assets/publish-room.js" defer></script>${modern?'<script type="module" src="/assets/review-publication-ui.js"></script><script type="module" src="/assets/redmi-manual-pilot.js"></script><link rel="stylesheet" href="/assets/publication-timeline.css"><script type="module" src="/assets/publication-timeline-ui.js"></script><link rel="stylesheet" href="/assets/campaign-packages.css"><script type="module" src="/assets/campaign-package-publication.js"></script>':''}
${modern?editorialStyles:''}</head><body>${sidebar('/admin/publicacao',{socialPreview:modern})}<main>
<header class="page-header">
  <div>
    <h1>${modern?'Sala de Publicação':'Sala de Teste &amp; Publicação (Story &amp; Reel)'}</h1>
    <p>${modern?'Confira o material revisado, resolva o que falta e veja o que está liberado.':'Edite em 9:16, simule e exporte a versão aprovada para envio manual.'}</p>
  </div>
  ${modern?'':`<div class="actions">
    <a href="/admin/criativos" class="btn btn-outline-secondary">Estúdio da Maya</a>
    <a id="pub-bio-link" href="/links" target="_blank" rel="noopener noreferrer" class="btn btn-outline-secondary">Link na Bio (Afiliado) ↗</a>
    <a href="/admin/conexoes" class="btn btn-outline-secondary">Redes e Mídias</a>
  </div>`}
</header>
${modern?editorialRoute('publication'):''}
${workspaceLinks([...(modern?[['decisoes-publicacao','Materiais para liberar'],['canais-publicacao','Publicar por canal'],['historico-publicacao','Histórico de versões'],['pacotes-publicacao','Pacotes aprovados']]:[]),['editar-criativo', 'Editor e prévia'], ['resultado-publicacao', 'Simulação'], ['agendamentos', 'Agendamentos']],modern?{primary:3}:{})}

${modern?`<section class="card panel" id="decisoes-publicacao">
 <div class="panel-header"><div><h2>Decisões de revisão</h2></div>
  <button type="button" id="pub-decisions-refresh" class="btn btn-outline-secondary">Atualizar decisões</button></div>
 <details class="route-options clean-card-details">
  <summary>Como funciona</summary>
  <p class="hint">A fila e a vitrine seguem a versão aprovada mais recente, com o link conferido. O registro manual não envia nada à rede.</p>
  <ul id="pub-auto-status" class="hint"></ul>
 </details>
 ${redmiPilot}
 <p role="status" class="hint" id="pub-decisions-status">Carregando decisões…</p>
 <div class="actions" id="pub-decisions-filters" role="group" aria-label="Situação da publicação" hidden>
  <button class="btn btn-outline-secondary" type="button" data-decision="hold">Com pendência</button>
  <button class="btn btn-outline-secondary" type="button" data-decision="review">Em revisão</button>
  <button class="btn btn-outline-secondary" type="button" data-decision="ready">Liberadas</button>
  <details class="route-options clean-card-details"><summary>Histórico</summary><div class="actions">
  <button class="btn btn-outline-secondary" type="button" data-decision="closed">Não liberadas</button>
  <button class="btn btn-outline-secondary" type="button" data-decision="recorded">Envios registrados</button>
  </div></details>
 </div>
 <div id="pub-focused-version" class="route-context" hidden></div>
 <div id="pub-decisions-list"></div>
 </section>`:''}
${modern?channelDesk(request):''}
${modern?`<section class="card panel" id="pacotes-publicacao">
 <div class="panel-header"><div><h2>Pacotes aprovados</h2></div><button type="button" data-pack-refresh class="btn btn-outline-secondary">Atualizar pacotes</button></div>
 <p class="hint">Baixe a versão conferida, publique manualmente e confirme o post na conta conectada. Nada é enviado pelo botão de confirmação.</p>
 <p role="status" class="hint"></p><div data-pack-publication></div>
 </section>`:''}
${modern?`<section class="card panel" id="historico-publicacao">
 <div class="pt-hero"><div class="pt-kicker">Sala de publicação · histórico</div><h2>O que mudou</h2>
  <details class="route-options clean-card-details"><summary>Como funciona</summary><p>Compare legenda, link, preço e roteiro. Aprovação não confirma envio à rede.</p></details>
  <button type="button" id="pt-refresh" class="btn btn-outline-secondary">Atualizar histórico</button>
 </div>
 <p id="pt-status" class="pt-muted" role="status">Buscando versões registradas…</p>
 <div class="pt-shell">
  <aside class="pt-library" aria-label="Escolher publicação"><div class="pt-filters">
   <label>Buscar publicação<input id="pt-search" type="search" class="form-control" placeholder="Ex.: Asad"></label>
   <label>Tipo<select id="pt-filter" class="form-select"><option value="">Todos os materiais</option><option value="organic_editorial">Editorial</option><option value="campaign_draft">Oferta</option><option value="social_creative">Story / Reel</option><option value="studio">Estúdio 9:16</option></select></label>
  </div><div id="pt-list" class="pt-list" role="group" aria-label="Publicações"></div></aside>
  <div id="pt-stage" class="pt-stage"></div>
 </div>
</section>`:''}
<p id="pub-status" role="status"${modern?' data-workspace-for="editar-criativo"':''}></p>

<section class="card panel" style="margin-bottom:18px"${modern?' data-workspace-for="editar-criativo"':''}>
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
      <label for="pub-target">Canal de destino</label>
      <select id="pub-target" class="form-select">
        <option value="instagram_story">Instagram Story (9:16)</option>
        <option value="instagram_feed">Instagram Feed (Foto)</option>
        <option value="facebook_page">Página do Facebook</option>
      </select>
    </div>
  </div>
</section>

<div class="pub-layout" id="editar-criativo">
  <section class="card panel">
    <div class="panel-header">
      <div><h2>Editor ao vivo do criativo</h2><p class="hint">Edição instantânea na moldura ao lado, sem gastar cota de IA.</p></div>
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
        <input id="pub-price" type="text" class="form-control" maxlength="40" readonly placeholder="Preço verificado pela Maya">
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
      <button id="pub-dl-story" type="button" class="btn btn-outline-primary">Baixar Story PNG</button>
      <button id="pub-dl-reel" type="button" class="btn btn-outline-primary">Baixar Vídeo Reel</button>
      <button ${modern?'aria-hidden="true" tabindex="-1"':''} id="pub-copy-caption" type="button" class="btn btn-outline-secondary">Copiar legenda aprovada</button>
      <button ${modern?'aria-hidden="true" tabindex="-1"':''} id="pub-copy-whatsapp" type="button" class="btn btn-outline-success">${modern?'Copiar versão aprovada p/ WhatsApp':'Copiar disparo WhatsApp'}</button>
    </div>
    <p class="hint">Salvar uma edição exige nova aprovação no Estúdio da Maya. A exportação usa a versão salva.</p>
    <details class="card panel mt-3" aria-labelledby="pub-handoff-title">
      <summary id="pub-handoff-title">Exportação manual do criativo 9:16</summary>
      <button id="pub-handoff-prepare" type="button" class="btn btn-outline-primary">Preparar versão aprovada</button>
      <p id="pub-handoff-status" role="status" class="hint"></p>
      <div id="pub-handoff-packet" hidden>
        <label for="pub-handoff-caption">Legenda aprovada</label>
        <textarea id="pub-handoff-caption" class="form-control" readonly rows="4"></textarea>
        <label for="pub-handoff-link">Link do produto</label>
        <input id="pub-handoff-link" class="form-control" type="url" readonly>
        <div class="actions">
          <button id="pub-handoff-copy" type="button" class="btn btn-primary">Copiar legenda e link</button>
          <button id="pub-handoff-whatsapp" type="button" class="btn btn-outline-success">Copiar p/ WhatsApp</button>
          <a id="pub-handoff-network" class="btn btn-outline-primary" target="_blank" rel="noopener noreferrer">Abrir rede social</a>
          <a id="pub-handoff-editor" class="btn btn-outline-secondary" hidden>Exportar no Editor 9:16</a>
          <button id="pub-handoff-record" type="button" class="btn btn-outline-secondary">Registrar publicação manual</button>
        </div>
      </div>
    </details>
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

<section class="card panel" style="margin-top:20px" id="resultado-publicacao">
  <div class="panel-header">
    <div><h2>Resultado do Teste &amp; Publicação</h2><p class="hint">Validação dos campos da versão aprovada.</p></div>
  </div>
  <div id="pub-report"><p class="hint">Clique em "Simular / Testar Publicação" para conferir imagem, título e aviso de afiliado.</p></div>
</section>
<section class="card panel" style="margin-top:20px" id="agendamentos">
  <div class="panel-header">
    <div><h2>Histórico de agendamentos</h2>${modern?'<details class="route-options clean-card-details"><summary>Como funciona</summary><p class="hint">Agendamentos anteriores aguardam envio manual.</p></details>':'<p class="hint">Agendamentos anteriores aguardam envio manual.</p>'}</div>
  </div>
  <div id="pub-queue"></div>
</section>
</main></body></html>`, { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
}


export function onRequestGet(context={}){
 return renderAdminWorkspace(context,'/admin/publicacao',{sala:renderOwn,campanhas:renderCampanhas},renderOwn);
}
