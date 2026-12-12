import { sidebar, sectionLinks } from '../../lib/admin-shell.js';

export function onRequestGet() {
  return new Response(`<!doctype html><html lang="pt-BR" data-bs-theme="light"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Sala do Conselho | MECCARTPLACE</title>
<link rel="icon" href="/assets/favicon.svg">
<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/@tabler/core@1.8.2/dist/css/tabler.min.css">
<link rel="stylesheet" href="/assets/admin.css">
<link rel="stylesheet" href="/assets/team.css">
<script src="/assets/admin-theme.js"></script>
<script src="/assets/chatroom.js" defer></script>
</head><body>${sidebar('/admin/sala')}<main id="admin-content" tabindex="-1">
<header class="page-header">
  <div><h1>Sala do Conselho</h1><p>Abra uma pauta, acompanhe o debate e consulte os votos.</p></div>
  <div class="actions">
    <button id="chat-audit" type="button" class="btn btn-primary">Analisar toda a operação</button>
    <a href="/admin/recomendacoes" class="btn btn-outline-secondary">Recomendações</a>
    <a href="/admin/equipe" class="btn btn-outline-secondary">Agentes de IA</a>
  </div>
</header>
${sectionLinks([['presidencia','Presidência'],['conversa','Conversa'],['decisoes','Decisões']])}
<p id="chat-status" role="status"></p>
<section id="presidencia" class="card panel">
 <div class="panel-header"><div><h2>Cadeira do CEO</h2><p>O CEO ouve os oito especialistas, registra o motivo do apoio ou veto e consulta decisões e experimentos anteriores.</p></div>
 <a class="btn btn-outline-secondary" href="/admin/equipe?agent=ceo#especialistas">Abrir agente CEO</a></div>
 <p id="chat-executive" class="hint" role="status">Consultando decisões executivas…</p>
</section>
<div class="chatroom-layout">
  <aside class="card panel chatroom-side">
    <div class="panel-header"><div><h2>Pautas rápidas</h2><p class="hint">Inicie um debate instantâneo.</p></div></div>
    <div class="chat-prompts">
      <button type="button" class="btn btn-outline-primary chat-prompt-btn" data-topic="Qual recomendação atual traz mais cliques esta semana?">Debater melhor recomendação</button>
      <button type="button" class="btn btn-outline-secondary chat-prompt-btn" data-topic="Como melhorar as fotos e o visual dos produtos da vitrine?">Debater fotos da vitrine</button>
      <button type="button" class="btn btn-outline-secondary chat-prompt-btn" data-topic="Qual campanha de Instagram e Facebook devemos publicar hoje?">Debater próxima campanha</button>
      <button type="button" class="btn btn-outline-secondary chat-prompt-btn" data-topic="Quais novos produtos ou parcerias devemos priorizar?">Debater novos produtos</button>
    </div>
    <div class="panel-header" style="margin-top:18px"><div><h2>Membros presentes</h2></div></div>
    <div id="chat-members" class="chat-members"></div>
  </aside>
  <section id="conversa" class="card panel chatroom-main">
    <div class="panel-header">
      <div><h2>Conversa em tempo real</h2><p class="hint">Atualiza automaticamente a cada 10 segundos.</p></div>
      <button id="chat-refresh" type="button" class="btn btn-outline-secondary">Atualizar</button>
    </div>
    <div id="chat-feed" class="chat-feed"></div>
    <form id="chat-form" class="chat-composer">
      <input id="chat-input" aria-label="Pauta para o Conselho" type="text" class="form-control" maxlength="240" placeholder="Envie uma pergunta, ideia ou recomendação para os agentes debaterem e votarem…">
      <button id="chat-send" type="submit" class="btn btn-primary">Debater e votar</button>
    </form>
  </section>
</div>
<section id="decisoes" class="card panel" style="margin-top:18px">
  <div class="panel-header"><div><h2>Decisões recentes do Conselho</h2><p class="hint">Votos registrados após cada debate na sala.</p></div></div>
  <div id="chat-decisions" class="team-feed"></div>
</section>
</main></body></html>`, { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
}
