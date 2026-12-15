import { renderAdminWorkspace } from '../../lib/admin-views.js';
import { onRequestGet as renderPrevias } from './vitrine-criativos.js';
import { editorialRoute,editorialStyles } from '../../lib/editorial-route.js';
import { REVIEW_PREVIEW } from '../../lib/review-dedupe.js';
import { sidebar, workspaceLinks } from '../../lib/admin-shell.js';

function renderOwn({request}={}) {
  const modern=request&&new URL(request.url).origin===REVIEW_PREVIEW;
  return new Response(`<!doctype html><html lang="pt-BR" data-bs-theme="light"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Estúdio da Maya (Marketing &amp; Produção Visual) | MECCARTPLACE</title>
<link rel="icon" href="/assets/favicon.svg">
<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/@tabler/core@1.8.2/dist/css/tabler.min.css">
<link rel="stylesheet" href="/assets/admin.css">
<link rel="stylesheet" href="/assets/team.css">
<script src="/assets/admin-theme.js"></script>
<link rel="stylesheet" href="/assets/maya-video.css">
<script src="/assets/creatives.js" defer></script>
<script type="module" src="/assets/maya-video-editor.js"></script>
${modern?'<script type="module" src="/assets/maya-organic-ui.js"></script><link rel="stylesheet" href="/assets/maya-organic.css"><script type="module" src="/assets/maya-direction-ui.js"></script><link rel="stylesheet" href="/assets/maya-direction.css">':''}
${modern?editorialStyles:''}
</head><body>${sidebar('/admin/criativos')}<main>
<header class="page-header">
  <div><h1>Estúdio da Maya · Marketing &amp; Produção Visual</h1><p>Crie Stories e Reels com duração, gatilho e memória do que mais converte.</p></div>
  ${modern?'<details class="route-options"><summary>Ferramentas extras</summary>':''}<div class="actions">
    <button id="cr-pilot" type="button" class="btn ${modern?'btn-outline-secondary':'btn-primary'}">Piloto Lattafa Asad (Reel + Story)</button>
    <a href="/admin/vitrine-criativos" class="btn btn-outline-secondary">Vitrine 9:16</a>
    <button id="cr-seo-btn" type="button" class="btn btn-outline-secondary">Gerar Guia SEO (/guia)</button>
    ${modern?'':'<a href="/admin/publicacao" class="btn btn-outline-primary">Sala de Publicação</a>'}
  </div>${modern?'</details>':''}
</header>
${modern?editorialRoute('studio'):''}
${workspaceLinks(modern?[['direcao-maya','Direção de Reel'],['ficha-criativa','Ficha e legenda'],['editor-video','Editor 9:16'],['criativos-salvos','Criativos salvos'],['criar-criativo','Ferramentas de criação'],['cr-requests-panel','Pedidos dos agentes'],['referencias','Referências']]:
 [['editor-video', 'Editor 9:16'], ['criar-criativo', 'Criar'], ['cr-requests-panel', 'Pedidos dos agentes'], ['criativos-salvos', 'Criativos'], ['referencias', 'Referências']],modern?{primary:4}:{})}

 ${modern?`<section class="card panel" id="ficha-criativa">
   <div class="panel-header"><div><h2>Ficha criativa da Maya</h2>
   <p class="hint">Melhore arte e legenda com fontes conferidas, revisão humana e resultados atribuídos.</p></div></div>
   <label for="maya-organic-product">Produto</label>
   <select class="form-select" id="maya-organic-product"></select>
   <p id="maya-organic-status" role="status" class="hint">Carregando ficha…</p>
   <div id="maya-organic-body"></div>
 </section>`:''}
${modern?`<section class="card panel" id="direcao-maya">
  <div class="panel-header"><div><h2>Direção de Reel · Maya</h2><p class="hint">Piloto do Redmi. Compare os roteiros, registre seu motivo e só então gere a prévia da direção escolhida.</p></div></div>
  <p id="maya-direction-status" class="hint" role="status"></p>
  <div id="maya-direction-body"></div>
 </section>`:''}
<p id="cr-status" role="status"></p>
<div id="cr-epc-bar" class="agent-actions" style="flex-wrap:wrap;gap:8px;margin-bottom:14px"></div>

<section class="card panel maya-video" id="editor-video">
  <div class="panel-header"><h2>Editor de Vídeo 9:16 (Story &amp; Reel)</h2></div>
  <div class="maya-video-layout">
    <div>
      <label for="maya-video-product">Produto</label>
      <select id="maya-video-product" class="form-select" disabled></select>
      <p class="hint" id="maya-video-facts"></p>
      <p id="maya-video-description"></p>
      <a id="maya-video-link" target="_blank" rel="noopener noreferrer" hidden>Conferir destino do Link na Bio ↗</a>
      <form id="maya-video-form">
        <fieldset id="maya-video-fields" disabled>
          <div class="maya-video-controls">
            <label>Formato<select class="form-select" name="format"><option value="both">Story e Reel</option><option value="story">Story</option><option value="reel">Reel</option></select></label>
            <label>Estilo<select class="form-select" name="style"><option value="flash">Oferta Relâmpago</option><option value="benefits">3 Benefícios</option><option value="compare">Comparativo</option></select></label>
            <label>Trilha<select class="form-select" name="track"><option value="none">Sem trilha</option><option value="soft">Instrumental suave</option><option value="pulse">Pulsação eletrônica</option></select></label>
          </div>
          <div class="quick-actions"><button class="btn btn-outline-secondary" type="button" id="maya-video-template">Carregar modelo</button></div>
          <label for="maya-video-hook">Gancho (0–3 s)</label>
          <input id="maya-video-hook" class="form-control" name="hook" required maxlength="72">
          <div id="maya-video-scenes"></div>
          <div class="quick-actions">
            <button id="maya-video-add" type="button" class="btn btn-outline-secondary">Adicionar cena</button>
            <button id="maya-video-remove" type="button" class="btn btn-outline-secondary">Remover última cena</button>
          </div>
          <p class="hint" id="maya-video-duration"></p>
          <label class="form-check"><input class="form-check-input" type="checkbox" name="narration"> Incluir narração por IA</label>
          <p id="maya-video-tts-note" class="hint"></p>
          <button type="submit" class="btn btn-primary">Salvar para revisão</button>
        </fieldset>
      </form>
    </div>
    <div>
      <canvas id="maya-video-preview" width="360" height="640" aria-label="Prévia vertical em 9:16"></canvas>
      <div class="maya-video-actions">
        <button id="maya-video-play" type="button" class="btn btn-outline-secondary" disabled>Reproduzir prévia</button>
        <button id="maya-video-tts" type="button" class="btn btn-outline-secondary" disabled>Gerar narração</button>
        <button id="maya-video-approve" type="button" class="btn btn-outline-primary" disabled>Aprovar versão</button>
        <button id="maya-video-export" type="button" class="btn btn-primary" disabled>Exportar vídeo</button>
      </div>
      <audio controls id="maya-video-audio" hidden></audio>
      <p class="hint" role="status" id="maya-video-status">Carregando editor…</p>
    </div>
  </div>
</section>

<section class="card panel" style="margin-bottom:18px" id="criar-criativo">
  <div class="panel-header"><div><h2>Ferramentas Visuais &amp; Criação por Agente</h2><p class="hint">Escolha quem pede o criativo ou ajuste duração, gatilho e cor abaixo.</p></div></div>
  <div class="role-toolbar" style="margin-bottom:10px">
    <button type="button" class="btn btn-outline-primary cr-req-btn" data-req="researcher">Lívia → Reel (interesse)</button>
    <button type="button" class="btn btn-outline-primary cr-req-btn" data-req="priceintel">Lucas → Story com preço verificado</button>
    <button type="button" class="btn btn-outline-primary cr-req-btn" data-req="producthunter">Caio → Story/Reel com foto verificada</button>
    <button type="button" class="btn btn-outline-secondary cr-req-btn" data-req="analyst">Rafaela → Repetir experimento</button>
    <button id="cr-ab-btn" type="button" class="btn btn-outline-secondary">Gerar Variação A/B</button>
  </div>
  <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:10px;margin-bottom:10px">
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
    <select id="cr-color" class="form-select" aria-label="Paleta visual">
      <option value="">Paleta automática (Maya escolhe)</option>
      <option value="#d6b66b">Dourado Luxo (#d6b66b)</option>
      <option value="#10b981">Esmeralda Oferta (#10b981)</option>
      <option value="#38bdf8">Azul Tech (#38bdf8)</option>
      <option value="#f59e0b">Âmbar Urgência (#f59e0b)</option>
      <option value="#ec4899">Rosa Lifestyle (#ec4899)</option>
    </select>
    <select id="cr-goal" class="form-select" aria-label="Objetivo de marketing">
      <option value="conversao">Objetivo: Conversão Direta</option>
      <option value="alcance">Objetivo: Descoberta &amp; Alcance</option>
      <option value="prova_social">Objetivo: Prova Social &amp; Confiança</option>
      <option value="objecao">Objetivo: Quebra de Objeção</option>
    </select>
  </div>
  <input id="cr-hypothesis" type="text" class="form-control" maxlength="200" placeholder="Hipótese opcional (ex.: Testar gancho focado em fixação prolongada no Lattafa Asad)">
</section>

<section class="card panel" style="margin-bottom:18px" id="referencias">
  <div class="panel-header"><div><h2>Memória de Aprendizado da Maya (Dentro &amp; Fora do Site)</h2><p class="hint">Salve posts virais de fora ou marque os melhores do site para a Maya repetir o padrão.</p></div></div>
  <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:10px;margin-bottom:10px">
    <input id="bm-title" type="text" class="form-control" maxlength="120" placeholder="Título do post vencedor (ex.: Reel viral perfume árabe)">
    <input id="bm-hook" type="text" class="form-control" maxlength="160" placeholder="Gancho que funcionou (ex.: 3 motivos para não comprar antes de ver isso)">
    <input id="bm-url" type="url" class="form-control" maxlength="300" placeholder="Link externo opcional (Instagram/TikTok/YouTube)">
    <select id="bm-trigger" class="form-select" aria-label="Gatilho da referência">
      <option value="curiosidade">Gatilho: Curiosidade</option>
      <option value="urgencia">Gatilho: Urgência</option>
      <option value="prova_social">Gatilho: Prova Social</option>
      <option value="beneficio">Gatilho: Benefício Direto</option>
      <option value="custo_beneficio">Gatilho: Custo-Benefício</option>
    </select>
  </div>
  <div style="display:flex;gap:10px;align-items:center;margin-bottom:12px">
    <button id="bm-save-btn" type="button" class="btn btn-outline-primary btn-sm">+ Ensinar referência externa à Maya</button>
    <span class="hint">Você também pode clicar em "⭐ Marcar como Sucesso" em qualquer criativo abaixo.</span>
  </div>
  <div id="bm-list" class="agent-actions" style="flex-wrap:wrap;gap:8px"></div>
</section>

<section id="cr-requests-panel" class="card panel" style="margin-bottom:18px">
  <div class="panel-header"><div><h2>Fila de Pedidos à Maya</h2><p class="hint">Recomendações agrupadas por oferta, objetivo e canal, preservando autoria, evidência e alertas de preço expirado.</p></div></div>
  <div id="cr-requests" class="team-grid"></div>
</section>

<section id="criativos-salvos" aria-label="Criativos salvos"><div id="cr-list" class="team-grid"></div></section>
</main></body></html>`, { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
}

export function onRequestGet(context={}){
 return renderAdminWorkspace(context,'/admin/criativos',{estudio:renderOwn,previas:renderPrevias},renderOwn);
}
