import { decisionAreas } from '../../assets/decision-model.js';
import { editorialRoute,editorialStyles } from '../../lib/editorial-route.js';
import { REVIEW_PREVIEW } from '../../lib/review-dedupe.js';
import { sidebar, workspaceLinks } from '../../lib/admin-shell.js';

export function onRequestGet({request,centralApprovals=false}={}){
 const modern=request && new URL(request.url).origin===REVIEW_PREVIEW;
 const params=request?new URL(request.url).searchParams:new URLSearchParams();
 const unified=Boolean(centralApprovals&&modern&&!['id','view','area','assunto'].some(k=>params.has(k)));
 const overview="<section id=\"approval-overview\" aria-labelledby=\"approval-overview-title\" aria-busy=\"true\">\n <header class=\"approval-top\"><div><h2 id=\"approval-overview-title\">Fila única</h2><p id=\"approval-overview-status\" role=\"status\">Consultando fontes da fila…</p></div><button type=\"button\" id=\"approval-overview-refresh\" class=\"btn btn-outline-secondary\" disabled>Atualizar fila</button></header>\n <div id=\"approval-priority-counts\" class=\"approval-metrics\" aria-label=\"Registros por prioridade\"></div>\n <div class=\"approval-tools\"><label for=\"approval-overview-search\">Buscar na fila</label><input id=\"approval-overview-search\" type=\"search\" class=\"form-control\" placeholder=\"Produto, proposta ou agente\"><div id=\"approval-type-filters\" role=\"group\" aria-label=\"Tipos de revisão\"></div></div>\n <ul id=\"approval-source-status\" aria-label=\"Estado e quantidade de registros por fonte\"></ul><details class=\"approval-source-notes\"><summary>Como contamos</summary><p>Os números são os registros retornados: propostas até 100 versões representativas, ERP últimos 30 registros, CEO lista recente e pacotes até 60 registros. Ocorrências e orientações do Conselho não são aprovações. O símbolo + indica consulta parcial; — significa indisponível ou em consulta, nunca zero. A fila da IA local depende dos arquivos importados nesta aba.</p></details>\n <div id=\"approval-overview-list\"></div><div class=\"approval-links\"><a href=\"/admin/aprovacoes?view=history#propostas\">Histórico de propostas</a><a href=\"/admin/aprovacoes?view=changes#propostas\">Mudanças desde a última revisão</a><a href=\"/admin/aprovacoes?aba=ia-local#ia-local-review\">Rascunhos da IA local</a></div>\n </section>";
 return new Response(`<!doctype html><html lang="pt-BR" data-bs-theme="light"><head><meta charset="utf-8">
 <meta name="viewport" content="width=device-width,initial-scale=1"><title>${centralApprovals?'Central de Aprovações':'Revisões dos agentes'} | MECCARTPLACE</title>
 <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/@tabler/core@1.8.2/dist/css/tabler.min.css"><link rel="stylesheet" href="/assets/admin.css"><script src="/assets/admin-theme.js"></script>
 <link rel="stylesheet" href="/assets/social-creative.css"><link rel="stylesheet" href="/assets/team.css"><script src="/assets/agent-reviews.js" type="module"></script>${modern?editorialStyles:''}${unified?'<link rel="stylesheet" href="/assets/approval-overview.css"><script type="module" src="/assets/approval-overview.js"></script>':''}</head><body>${sidebar('/admin/revisoes')}
 <main id="admin-content" tabindex="-1"${unified?' class="approval-overview-mode"':''}><header class="page-header"><div><h1>${centralApprovals?'Central de Aprovações':'Revisões dos agentes'}</h1>
 <p>${centralApprovals?'Decida o que pode seguir e confira os rascunhos ainda bloqueados.':'Revise as propostas antes de liberar mudanças. Responsável pela decisão: administrador do painel.'}</p></div></header>
${modern?editorialRoute('review'):''}
${workspaceLinks([['propostas','Fila de revisão'],['ocorrencias','Ocorrências']])}
 <section id="ocorrencias" class="card panel"><h2>Ocorrências urgentes</h2><ul id="review-alerts"></ul></section>
 <section id="propostas" class="card panel">
 ${unified?overview+'<details class="approval-legacy" id="approval-legacy"><summary>Fila detalhada de propostas e decisões existentes</summary>':''}
 <div class="panel-header"><div><h2>Propostas para revisão</h2><p id="review-count"></p></div>
 <button id="review-refresh" class="btn btn-outline-secondary" type="button">Atualizar fila</button></div>
 ${modern?`<div id="review-view-switch" class="review-view-switch" role="group" aria-label="Visão das revisões">
 <button class="btn btn-outline-secondary" type="button" data-review-view="pending" aria-pressed="true">Pendentes</button>
 <button class="btn btn-outline-secondary" type="button" data-review-view="precheck" aria-pressed="false">Pré-conferência</button>
 <button class="btn btn-outline-secondary" type="button" data-review-view="history" aria-pressed="false">Histórico</button>
 <button class="btn btn-outline-secondary" type="button" data-review-view="changes" aria-pressed="false">Mudou desde a última revisão</button>
 </div>`:''}
 ${modern?`<div class="actions review-view-switch" id="review-area-filters" role="group" aria-label="Áreas de decisão">
  <button class="btn btn-outline-secondary" data-area="" type="button" aria-pressed="true">Todas as áreas</button>
  ${Object.entries(decisionAreas).map(([key,title])=>`<button class="btn btn-outline-secondary" data-area="${key}" type="button" aria-pressed="false">${title}</button>`).join('')}
 </div><details class="clean-card-details"><summary>Como funciona</summary><p class="hint">Propostas de produto entram em Pendentes só com anúncio e valor confirmados. A Pré-conferência não permite aprovação.</p></details>`:''}
 <div class="decision-filters">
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
 </div>${unified?'</details>':''}</section></main></body></html>`,{headers:{'Content-Type':'text/html; charset=utf-8'}});
}
