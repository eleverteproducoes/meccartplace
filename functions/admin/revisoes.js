import { sidebar } from '../../lib/admin-shell.js';

export function onRequestGet(){
 return new Response(`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8">
 <meta name="viewport" content="width=device-width,initial-scale=1"><title>Revisões dos agentes | MECCARTPLACE</title>
 <link rel="stylesheet" href="/assets/admin.css"><script src="/assets/admin-theme.js"></script>
 <script src="/assets/agent-reviews.js" defer></script></head><body>${sidebar('/admin/revisoes')}
 <main><header class="page-header"><div><h1>Revisões dos agentes</h1>
 <p>Revise as propostas antes de liberar mudanças. Responsável pela decisão: administrador do painel.</p></div></header>
 <section class="card panel"><h2>Ocorrências urgentes</h2><ul id="review-alerts"></ul></section>
 <section class="card panel"><h2>Propostas para revisão</h2><p id="review-status" role="status">Carregando…</p>
 <div id="review-items"></div></section></main></body></html>`,{headers:{'Content-Type':'text/html; charset=utf-8'}});
}
