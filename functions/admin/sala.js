import { sidebar, workspaceLinks } from '../../lib/admin-shell.js';

export function onRequestGet({request}={}) {
  const preview = request?.url && new URL(request.url).origin === 'https://feature-control-theme.meccartplace.pages.dev';
  return new Response(`<!doctype html><html lang="pt-BR" data-bs-theme="light"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Sala do Conselho | MECCARTPLACE</title>
<link rel="icon" href="/assets/favicon.svg">
<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/@tabler/core@1.8.2/dist/css/tabler.min.css">
<link rel="stylesheet" href="/assets/admin.css">
<link rel="stylesheet" href="/assets/team.css">
<script src="/assets/admin-theme.js"></script>
<script src="/assets/chatroom.js" type="module"></script>
${preview ? '<script type="module" src="/assets/council-actions-ui.js"></script>' : ''}</head><body>${sidebar('/admin/sala')}<main>
<header class="page-header">
  <div><h1>Sala do Conselho</h1><p>Convoque especialistas e acompanhe o resultado de cada deliberação.</p></div>
  <div class="actions">
    <button id="chat-audit" type="button" class="btn btn-primary">Analisar toda a operação</button>
    <a href="/admin/recomendacoes" class="btn btn-outline-secondary">Recomendações</a>
    <a href="/admin/equipe" class="btn btn-outline-secondary">Ecossistema de IA</a>
  </div>
</header>
${workspaceLinks([...(preview ? [['fila-de-decisoes','Fila de decisões']] : []),['conversa-conselho', 'Conversar'], ['mudancas-vitrine', 'Mudanças aplicadas'], ['deliberacoes', 'Deliberações']])}

${preview ? `<section class="card panel" id="fila-de-decisoes">
<div class="panel-header"><div><h2>Fila de decisões</h2><p class="hint">Próxima ação por produto, com motivo. A aprovação e a publicação continuam manuais.</p></div>
<button type="button" class="btn btn-outline-secondary" id="council-actions-refresh">Atualizar fila</button></div>
<p id="council-actions-status" role="status">Consultando as evidências…</p>
<div id="council-actions-list" class="grid"></div>
</section>` : ''}
<p id="chat-status" role="status"></p>
<section class="card panel" aria-labelledby="council-filters-title">
 <div class="panel-header"><div><h2 id="council-filters-title">Filtrar deliberações</h2><p id="chat-count"></p></div></div>
    <div class="panel-header"><div><h2>Pautas rápidas</h2><p class="hint">Escolha uma pauta para convocar o Conselho.</p></div></div>
    <div class="chat-prompts">
      <button type="button" class="btn btn-outline-primary chat-prompt-btn" data-topic="Qual recomendação atual traz mais cliques esta semana?">Debater melhor recomendação</button>
      <button type="button" class="btn btn-outline-secondary chat-prompt-btn" data-topic="Como melhorar as fotos e o visual dos produtos da vitrine?">Debater fotos da vitrine</button>
      <button type="button" class="btn btn-outline-secondary chat-prompt-btn" data-topic="Qual campanha de Instagram e Facebook devemos publicar hoje?">Debater próxima campanha</button>
      <button type="button" class="btn btn-outline-secondary chat-prompt-btn" data-topic="Quais novos produtos ou parcerias devemos priorizar?">Debater novos produtos</button>
    </div>
 <div class="decision-filters">
 <label>Agente<select id="chat-agent" class="form-select"><option value="">Todos</option><option value="researcher">Lívia</option><option value="copywriter">Maya</option>
 <option value="siteeditor">Sofia</option><option value="analyst">Rafaela</option><option value="producthunter">Caio</option>
 <option value="priceintel">Lucas</option><option value="publisher">Beatriz</option><option value="partnerhunter">Gabriel</option>
 <option value="ceo">CEO</option><option value="council">Conselho</option></select></label>
 <label>Área de impacto<select id="chat-impact" class="form-select"><option value="">Todos</option><option value="catalog">Vitrine &amp; Catálogo</option><option value="media">Fotos &amp; Mídias</option>
 <option value="price">Preços &amp; Estoque</option><option value="seo">SEO &amp; Textos</option><option value="marketing">Marketing &amp; Criativos</option>
 <option value="audit">Auditoria Geral</option></select></label>
 <label>Situação<select id="chat-state" class="form-select"><option value="">Todas</option><option value="applied">Aplicada no site</option>
 <option value="voting">Em votação</option><option value="debate">Apenas debate</option><option value="review">Aguarda revisão</option>
 <option value="draft">Rascunho criado</option><option value="manual">Liberada para uso manual</option><option value="closed">Encerrada</option></select></label></div>
</section>
<section class="card panel" id="mudancas-vitrine" aria-labelledby="council-applied-title">
 <div class="panel-header"><div><h2 id="council-applied-title">Mudanças aplicadas na vitrine</h2><p>Publicações aprovadas pela administração.</p></div></div>
 <div id="chat-applied" class="decision-feed"></div>
</section>
<div class="chatroom-layout" id="conversa-conselho">
  <aside id="presidencia" class="card panel chatroom-side">
    <div class="panel-header" style="margin-top:18px"><div><h2>Membros presentes</h2></div></div>
    <div id="chat-members" class="chat-members"></div>
  </aside>
  <section class="card panel chatroom-main">
    <div class="panel-header">
      <div><h2>Conversa em tempo real</h2><p class="hint">Use Atualizar para buscar novas mensagens.</p></div>
      <button id="chat-refresh" type="button" class="btn btn-outline-secondary">Atualizar</button>
    </div>
    <div id="chat-feed" class="chat-feed"></div>
    <form id="chat-form" class="chat-composer">
      <input id="chat-input" type="text" class="form-control" maxlength="240" placeholder="Envie uma pergunta, ideia ou recomendação para os agentes debaterem e votarem…">
      <button id="chat-send" type="submit" class="btn btn-primary">Debater e votar</button>
    </form>
  </section>
</div>
<section class="card panel" style="margin-top:18px" id="deliberacoes">
  <div class="panel-header"><div><h2>Histórico de deliberações</h2><p class="hint">Votos, pareceres e encaminhamentos.</p></div></div>
${preview ? '  <p id="council-exact-status" class="hint" role="status" hidden></p>\n' : ''}  <div id="chat-decisions" class="decision-feed"></div>
</section>
</main></body></html>`, { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
}
