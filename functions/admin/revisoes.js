import { sidebar, sectionLinks } from '../../lib/admin-shell.js';

export function onRequestGet(){
 return new Response(`<!doctype html><html lang="pt-BR" data-bs-theme="light"><head><meta charset="utf-8">
 <meta name="viewport" content="width=device-width,initial-scale=1"><title>Revisões dos agentes | MECCARTPLACE</title>
 <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/@tabler/core@1.8.2/dist/css/tabler.min.css"><link rel="stylesheet" href="/assets/admin.css"><script src="/assets/admin-theme.js"></script>
 <link rel="stylesheet" href="/assets/social-creative.css"><script src="/assets/agent-reviews.js" type="module"></script></head><body>${sidebar('/admin/revisoes')}
 <main id="admin-content" tabindex="-1"><header class="page-header"><div><h1>Revisões dos agentes</h1>
 <p>Revise as propostas antes de liberar mudanças. Responsável pela decisão: administrador do painel.</p></div></header>
${sectionLinks([['ocorrencias','Ocorrências'],['propostas','Fila de revisão']])}
 <section id="ocorrencias" class="card panel"><h2>Ocorrências urgentes</h2><ul id="review-alerts"></ul></section>
 <section id="propostas" class="card panel"><h2>Propostas para revisão</h2><p id="review-status" role="status">Carregando…</p>
 <div id="review-items"></div></section></main></body></html>`,{headers:{'Content-Type':'text/html; charset=utf-8'}});
}
