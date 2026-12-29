import { decisionAreas } from '../../assets/decision-model.js';
import { editorialRoute,editorialStyles } from '../../lib/editorial-route.js';
import { REVIEW_PREVIEW } from '../../lib/review-dedupe.js';
import { sidebar, workspaceLinks } from '../../lib/admin-shell.js';

export function onRequestGet({request}={}){
 const modern=request && new URL(request.url).origin===REVIEW_PREVIEW;
 const exact=modern&&new URL(request.url).searchParams.get('exata')==='1'&&new URL(request.url).searchParams.has('id');
 return new Response(`<!doctype html><html lang="pt-BR" data-bs-theme="light"><head><meta charset="utf-8">
 <meta name="viewport" content="width=device-width,initial-scale=1"><title>Revisões dos agentes | MECCARTPLACE</title>
 <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/@tabler/core@1.8.2/dist/css/tabler.min.css"><link rel="stylesheet" href="/assets/admin.css"><script src="/assets/admin-theme.js"></script>
 <link rel="stylesheet" href="/assets/social-creative.css"><link rel="stylesheet" href="/assets/team.css"><script src="/assets/agent-reviews.js" type="module"></script>${modern?editorialStyles:''}</head><body>${sidebar('/admin/revisoes')}
 <main id="admin-content" tabindex="-1"><header class="page-header"><div><h1>Revisões dos agentes</h1>
 <p>Revise as propostas antes de liberar mudanças. Responsável pela decisão: administrador do painel.</p></div></header>
${exact?'<p class="hint">Revisão exata · se a versão mudou, retorne à fila. <a class="btn btn-outline-secondary" href="/admin/aprovacoes#approval-overview">Voltar à Central de Decisões</a></p>\n':''}${modern?editorialRoute('review'):''}
${workspaceLinks([['propostas','Fila de revisão'],['ocorrencias','Ocorrências']])}
 <section id="ocorrencias" class="card panel"><h2>Ocorrências urgentes</h2><ul id="review-alerts"></ul></section>
 <section id="propostas" class="card panel">
 <div class="panel-header"><div><h2>Propostas para revisão</h2><p id="review-count"></p></div>
 <button id="review-refresh" class="btn btn-outline-secondary" type="button">Atualizar fila</button></div>
 ${modern?`<div id="review-view-switch" class="review-view-switch" role="group" aria-label="Visão das revisões">
 <button class="btn btn-outline-secondary" type="button" data-review-view="pending" aria-pressed="true">Pendentes</button>
 <button class="btn btn-outline-secondary" type="button" data-review-view="history" aria-pressed="false">Histórico</button>
 <button class="btn btn-outline-secondary" type="button" data-review-view="changes" aria-pressed="false">Mudou desde a última revisão</button>
 </div>`:''}
 ${modern?`<div class="actions review-view-switch" id="review-area-filters" role="group" aria-label="Áreas de decisão">
  <button class="btn btn-outline-secondary" data-area="" type="button" aria-pressed="true">Todas as áreas</button>
  ${Object.entries(decisionAreas).map(([key,title])=>`<button class="btn btn-outline-secondary" data-area="${key}" type="button" aria-pressed="false">${title}</button>`).join('')}
 </div><p class="hint">A área indica o que está sendo decidido. Use Pendentes ou Histórico para mudar a situação.</p>`:''}
 <div class="decision-filters">
 ${modern?'<label>Vitrine vigente<select id="review-visibility" class="form-select"><option value="active">Publicados e tarefas independentes</option><option value="outside">Fora da vitrine</option><option value="all">Todos os registros</option></select></label>':''}
 <label>Buscar proposta<input id="review-search" type="search" class="form-control" placeholder="Produto ou proposta"></label>
 ${modern?'<details class="review-comparison review-filters-extra"><summary>Mais filtros</summary>':''}
 <label>Agente<select id="review-agent" class="form-select"><option value="">Todos</option><option value="researcher">Lívia</option><option value="copywriter">Maya</option>
 <option value="siteeditor">Sofia</option><option value="analyst">Rafaela</option><option value="producthunter">Caio</option>
 <option value="priceintel">Lucas</option><option value="publisher">Helena</option><option value="partnerhunter">Gabriel</option>
 <option value="ceo">CEO</option><option value="council">Conselho</option></select></label>
 <label>Área de impacto<select id="review-impact" class="form-select"><option value="">Todos</option><option value="catalog">Vitrine &amp; Catálogo</option><option value="media">Fotos &amp; Mídias</option>
 <option value="price">Preços &amp; Estoque</option><option value="seo">SEO &amp; Textos</option><option value="marketing">Marketing &amp; Criativos</option>
 <option value="audit">Auditoria Geral</option></select></label>
 <label>Situação<select id="review-state" class="form-select"><option value="">Todas</option><option value="review">Aguarda revisão</option>
 <option value="manual">Liberadas para uso manual</option></select></label>${modern?'</details>':''}</div>
 <p id="review-status" role="status">Buscando propostas…</p>
 ${modern?'<div class="route-context" id="review-next-action" hidden></div>':''}
 <div id="review-items" class="team-feed-layout review-workspace">
   <div id="review-list" class="team-feed team-entry-list" role="group" aria-label="Escolher proposta"></div>
   <div id="review-detail" class="review-detail" hidden></div>
 </div></section></main></body></html>`,{headers:{'Content-Type':'text/html; charset=utf-8'}});
}
