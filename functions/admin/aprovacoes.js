import { sidebar } from '../../lib/admin-shell.js';
import { browserManualAssets, browserManualView } from '../../lib/browser-manual-view.js';
import { collectionHealthAssets, collectionHealthView } from '../../lib/collection-health-view.js';

const overview = `<section class="card panel" id="approval-overview" aria-labelledby="approval-overview-title" aria-busy="true">
<header class="approval-top"><div><h2 id="approval-overview-title">Fila única</h2><p id="approval-overview-status" role="status">Consultando fontes…</p></div><button type="button" id="approval-overview-refresh" class="btn btn-outline-secondary">Atualizar fila</button></header>
<div id="approval-priority-counts" class="approval-metrics" aria-label="Registros por prioridade"></div>
<div class="approval-tools"><label for="approval-overview-search">Buscar na fila</label><input id="approval-overview-search" type="search" class="form-control" placeholder="Produto, proposta ou agente"><div id="approval-type-filters" role="group" aria-label="Tipos de revisão"></div></div>
<ul id="approval-source-status" aria-label="Estado e quantidade por fonte"></ul><div id="approval-overview-list"></div>
<p class="hint">Dados limitados às listas retornadas. Aprovação e publicação são decisões distintas. Adiar só muda esta visualização, não o histórico.</p>
<a class="btn btn-outline-secondary" href="/admin/revisoes#propostas">Revisões detalhadas e histórico</a></section>`;
const decisions = `<section class="card panel erp-approval-table" id="erp-decisions-tab"><div class="panel-header"><div><h2>Decisões do ERP</h2><p class="hint">Conferir registra a cotação; só uma decisão humana explícita aprova o registro exato. Nada publica nas redes.</p></div><button type="button" id="erp-refresh" class="btn btn-outline-secondary">Atualizar decisões</button></div>
<div id="erp-exact-status" role="status"></div><div id="erp-msg" role="status" class="alert alert-info d-none"></div>
<div class="erp-queue-nav"><a class="btn btn-outline-secondary" href="/admin/aprovacoes?aba=erp#erp-decisions-tab">Todas as decisões recentes</a><a class="btn btn-outline-secondary" href="#fila-hoje">Voltar à conferência rápida</a><a class="btn btn-outline-secondary" href="/admin/aprovacoes">Ver outras revisões</a></div>
<button type="button" class="btn btn-success" id="erp-approve-all" disabled hidden>Aprovar selecionadas (0)</button>
<div id="erp-decisions"></div><details id="erp-deferred" hidden><summary>Itens adiados neste acesso</summary><div id="erp-deferred-items"></div></details><details id="erp-resolved" hidden><summary id="erp-resolved-summary">Histórico recente</summary><div id="erp-resolved-items"></div></details></section>`;
export function onRequestGet({request}={}){
 const url=request?new URL(request.url):new URL('https://meccartplace.pages.dev/admin/aprovacoes');
 if(!['https://meccartplace.pages.dev','https://feature-control-theme.meccartplace.pages.dev'].includes(url.origin))return new Response(null,{status:404});
 const view=url.searchParams.get('aba')||'propostas';
 if(!['propostas','erp'].includes(view))return new Response(null,{status:404});
 const erp=view==='erp',preview=url.origin==='https://feature-control-theme.meccartplace.pages.dev';
 const css='<link rel="stylesheet" href="/assets/approval-center.css">'+(preview?'<link rel="stylesheet" href="/assets/decision-center-preview.css">':'');
 const assets=erp?collectionHealthAssets+browserManualAssets+'<link rel="stylesheet" href="/assets/erp-approvals.css"><script type="module" src="/assets/erp-approval-center.js"></script>':'<link rel="stylesheet" href="/assets/approval-overview.css"><script type="module" src="/assets/approval-overview.js"></script>';
 return new Response(`<!doctype html><html lang="pt-BR" data-bs-theme="light"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Central de Aprovações | MECCARTPLACE</title><link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/@tabler/core@1.8.2/dist/css/tabler.min.css"><link rel="stylesheet" href="/assets/admin.css"><script src="/assets/admin-theme.js"></script>${css}${assets}</head><body${preview?' class="decision-center-preview"':''}>${sidebar('/admin/aprovacoes')}<main id="admin-content" tabindex="-1"${preview?' data-panel-standalone':''}><header class="page-header"><div>${preview?'<p class="decision-center-eyebrow">MECCARTPLACE · GESTÃO DE DECISÕES</p>':''}<h1>Central de Aprovações</h1><p>Resolva uma decisão por vez. Um bloqueio de preço não impede as outras revisões.</p></div></header>
<nav class="approval-center-tabs" aria-label="Seções da Central"><a class="btn btn-outline-secondary" href="/admin/aprovacoes" ${!erp?'aria-current="location"':''}>Fila única</a><a class="btn btn-outline-secondary" href="/admin/aprovacoes?aba=erp#fila-hoje" ${erp?'aria-current="location"':''}>Fila de Hoje e preços</a><a class="btn btn-outline-secondary" href="/admin/revisoes#propostas">Revisões detalhadas</a></nav>
${preview?'<div class="decision-center-rule"><strong>Decisão humana · registro exato</strong><p>Conferir não aprova. Aprovação encaminha a versão exata para a Sala; publicar é uma nova decisão.</p><a href="/admin/publicacao#site-releases">Fila de aplicação do site ↗</a></div>\n':''}${erp?(preview&&url.searchParams.has('decisao')?decisions+collectionHealthView()+browserManualView():collectionHealthView()+browserManualView()+decisions):overview}</main></body></html>`,{headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'}});
}
