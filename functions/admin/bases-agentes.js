import { MARKET_PREVIEW } from '../../lib/agent-knowledge.js';
import { sidebar } from '../../lib/admin-shell.js';
export function onRequestGet({request}={}){
 if(!request||new URL(request.url).origin!==MARKET_PREVIEW)return new Response('Disponível apenas no Preview.',{status:404});
 return new Response(`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>Bases dos Agentes | MECCARTPLACE</title>
<link rel="icon" href="/assets/favicon.svg"><link rel="stylesheet" href="/assets/admin.css"><link rel="stylesheet" href="/assets/market-radar.css">
<script src="/assets/admin-theme.js"></script><script type="module" src="/assets/agent-knowledge.js"></script></head>
<body>${sidebar('/admin/bases-agentes',{marketPreview:true})}<main>
<header class="page-header market-header"><div><small>CONHECIMENTO ESPECIALIZADO · PREVIEW</small>
<h1>Bases dos Agentes</h1><p>O radar mostra o que observar. A base mostra o que cada agente pode usar, de onde veio e até quando vale.</p></div>
<div class="actions"><a class="btn btn-outline-primary" href="/admin/radares-agentes">Radares</a>
<a class="btn btn-outline-primary" href="/admin/equipe">Equipe de IA</a></div></header>
<nav class="role-menu" id="kb-roles" aria-label="Base por agente"></nav>
<p id="kb-message" role="status">Carregando base…</p><div id="kb-content"></div>
</main></body></html>`,{headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'}});
}
