import {MARKET_PREVIEW} from '../../lib/agent-radars.js';
import {sidebar} from '../../lib/admin-shell.js';
export function onRequestGet({request}={}){
 if(!request||new URL(request.url).origin!==MARKET_PREVIEW)return new Response('Disponível apenas no Preview.',{status:404});
 return new Response(`<!doctype html><html lang="pt-BR"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Radares dos Agentes | MECCARTPLACE</title><link rel="icon" href="/assets/favicon.svg">
<link rel="stylesheet" href="/assets/admin.css"><link rel="stylesheet" href="/assets/market-radar.css">
<script src="/assets/admin-theme.js"></script><script type="module" src="/assets/agent-radars.js"></script></head>
<body>${sidebar('/admin/radares-agentes',{marketPreview:true})}<main>
<header class="page-header market-header"><div><small>INTELIGÊNCIA · PREVIEW</small><h1>Radares dos Agentes</h1>
<p>Cada função tem seus sinais, hipóteses e critérios de acerto. Evidência e previsão não liberam ações.</p></div>
<div class="actions"><a class="btn btn-outline-primary" href="/admin/mercado-radar">Radar de Mercado</a>
<a class="btn btn-outline-primary" href="/admin/bases-agentes">Bases de conhecimento</a><a class="btn btn-outline-primary" href="/admin/equipe">Equipe de IA</a></div></header>
<nav id="role-menu" class="role-menu" aria-label="Radar por agente"></nav>
<p id="role-message" role="status">Carregando radares…</p><div id="role-radar"></div>
</main></body></html>`,{headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'}});
}
