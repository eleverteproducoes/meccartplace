import { MARKET_PREVIEW } from '../../lib/market-radar.js';
import { sidebar } from '../../lib/admin-shell.js';
export function onRequestGet({request}={}){
 if(!request||new URL(request.url).origin!==MARKET_PREVIEW)return new Response('Disponível apenas no Preview.',{status:404});
 return new Response(`<!doctype html><html lang="pt-BR" data-bs-theme="light"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Radar de Mercado | MECCARTPLACE</title><link rel="icon" href="/assets/favicon.svg">
<link rel="stylesheet" href="/assets/admin.css"><link rel="stylesheet" href="/assets/market-radar.css">
<script src="/assets/admin-theme.js"></script><script type="module" src="/assets/market-radar.js"></script></head>
<body>${sidebar('/admin/mercado-radar',{marketPreview:true})}<main>
<header class="page-header market-header"><div><small>INTELIGÊNCIA DE MERCADO · PREVIEW</small>
<h1>Radar de Mercado</h1><p>O catálogo não limita a pesquisa. Separe sinais, evidências e previsões antes de decidir.</p></div>
<div class="actions"><a class="btn btn-outline-primary" href="/admin/radares-agentes">Radares dos Agentes</a><a class="btn btn-outline-primary" href="/admin/inteligencia">Prioridades da operação</a></div></header>
<p role="status" id="market-status">Carregando o Radar…</p>
<div id="market-summary"></div>
<section class="card panel market-panel" aria-labelledby="market-create-title">
<h2 id="market-create-title">Nova hipótese</h2><p class="hint">Qualquer categoria. Comparamos dois termos no Brasil por quatro semanas completas. Não cria produto, campanha ou anúncio.</p>
<form id="market-create" class="market-form"><label class="market-span">Hipótese ou pergunta<input name="title" class="form-control" required minlength="10" maxlength="160" placeholder="Produtos recondicionados ganharão interesse?"></label>
<label>Tema pesquisado<input name="a" class="form-control" required maxlength="72" placeholder="celular recondicionado"></label>
<label>Termo de comparação<input name="b" class="form-control" required maxlength="72" placeholder="celular novo"></label>
<div class="market-span"><button class="btn btn-primary" type="submit">Registrar hipótese</button></div></form></section>
<div id="market-results" aria-label="Hipóteses e evidências"></div>
<section class="card panel market-panel" aria-labelledby="market-sources-title"><h2 id="market-sources-title">Fontes de pesquisa</h2><div id="market-sources"></div></section>
</main></body></html>`,{headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'}});
}
