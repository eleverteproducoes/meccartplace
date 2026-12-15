import { renderAdminWorkspace } from '../../lib/admin-views.js';
import { onRequestGet as renderInteligencia } from './inteligencia.js';
import { PANEL_PREVIEW } from '../../assets/panel-navigation-model.js';
import { sidebar, workspaceLinks } from '../../lib/admin-shell.js';
function renderOwn({request}={}){const preview=Boolean(request&&new URL(request.url).origin===PANEL_PREVIEW);return new Response(`<!doctype html><html lang="pt-BR" data-bs-theme="light"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Financeiro | MECCARTPLACE</title><link rel="icon" href="/assets/favicon.svg"><link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/@tabler/core@1.8.2/dist/css/tabler.min.css"><link rel="stylesheet" href="/assets/admin.css"><link rel="stylesheet" href="/assets/finance.css"><script src="/assets/admin-theme.js"></script><script src="/assets/finance.js" type="module"></script></head><body>${sidebar('/admin/financeiro')}<main id="admin-content" tabindex="-1">
<header class="page-header"><div><h1>Financeiro</h1><p>Comissões, despesas e dinheiro efetivamente movimentado.</p></div><label>Mês de caixa <input type="month" id="finance-month" class="form-control"></label></header>
${workspaceLinks(preview?[['pendencias','Pendências'],['lancamentos','Lançamentos'],['caixa','Fluxo de caixa'],['rentabilidade','Rentabilidade'],['meta','Meta mensal'],['ceo','Decisões do CEO'],['historico','Histórico']]:
 [['pendencias','Pendências'],['ceo','Decisões do CEO'],['rentabilidade','Rentabilidade'],['caixa','Fluxo de caixa'],['meta','Meta mensal'],['lancamentos','Lançamentos'],['historico','Histórico']])}
<div class="quick-actions"><button type="button" id="new-commission" class="btn btn-primary" disabled>+ Comissão</button><button type="button" id="new-expense" class="btn btn-outline-secondary" disabled>+ Despesa</button><button type="button" id="finance-export" class="btn btn-outline-secondary" disabled>Exportar CSV</button><button type="button" id="finance-refresh" class="btn btn-outline-secondary">Atualizar</button></div>
<p id="finance-message" class="admin-loading" role="status">Buscando lançamentos…</p>
<div class="metrics" id="cash-metrics"></div>
<section id="ceo" class="card panel">
 <h2>Decisões do CEO</h2>
 <p class="hint" id="ceo-period"></p>
 <div id="ceo-list" class="finance-grid" aria-live="polite"></div>
 <details class="mt-3"><summary>Como são definidas as prioridades?</summary>
 <p>As regras destacam vínculos ausentes, a campanha de menor saldo negativo e o produto divulgado com maior saldo positivo. Valores sem produto suspendem a sugestão de destaque. Cliques servem para conferir repasses. Os saldos consideram apenas o caixa do mês e podem envolver vendas anteriores.</p></details>
<div class="panel-header mt-4"><div><h2>Memória estratégica</h2><p class="hint">Todos os meses · Resultados avaliados por você. Cada decisão preserva os indicadores originais.</p></div>
<label>Mostrar<select id="memory-filter" class="form-select"><option value="all">Todas as decisões</option><option value="open">A avaliar</option><option value="closed">Avaliadas</option><option value="reject">Recusadas</option></select></label></div>
<div id="memory-list" aria-live="polite"></div>
</section>
<section id="rentabilidade" class="card panel">
 <div class="panel-header"><div><h2>Inteligência comercial</h2><p class="hint" id="profit-period"></p></div>
 <label>Comparar por<select id="profit-dimension" class="form-select"><option value="product">Produto</option><option value="campaign">Campanha</option><option value="partner">Plataforma</option></select></label></div>
 <div class="finance-grid" id="profit-insights" aria-live="polite"></div>
 <p id="profit-note" class="hint mt-3"></p>
 <div class="table-responsive" tabindex="0" role="region" aria-label="Resultados por origem"><table class="table finance-table">
 <thead id="profit-head"></thead><tbody id="profit-rows"></tbody></table></div>
 <div class="quick-actions"><button id="profit-export" class="btn btn-outline-secondary" type="button" disabled>Exportar análise CSV</button></div>
 <details><summary>Como interpretar os resultados</summary>
 <p>Consideramos comissões recebidas e despesas pagas no mês de caixa. Resultado é a diferença entre elas. A margem é o resultado dividido pelos recebimentos. Valores sem vínculo ficam separados e podem mudar o ranking. Cada visão agrupa os mesmos lançamentos, por isso seus totais não devem ser somados.</p>
 <p>Para vincular, abra Lançamentos e use Conciliar ou Atribuir despesa. Uma campanha de produto indica o item divulgado, sem comprovar qual item foi vendido. Campanhas de catálogo não distribuem valores entre produtos. A plataforma vem da categoria da comissão ou da atribuição da despesa.</p>
 <p>Cliques incluem apenas campanhas rastreadas, por dia UTC. R$/clique divide os recebimentos do mês pelos cliques do mês, que podem ter ocorrido em datas diferentes da venda. Sem cliques ou sem recebimentos, os respectivos índices sem denominador aparecem como traço.</p>
 </details>
</section>
<section id="pendencias" class="card panel"><h2>Valores ainda não movimentados</h2><p class="hint">Todos os registros pendentes, independentemente do mês. Não entram no caixa.</p><div class="finance-grid" id="pending-metrics"></div></section>
<section id="meta" class="card panel"><div class="panel-header"><div><h2>Meta mensal de recebimentos</h2><p>Considera apenas comissões recebidas no mês selecionado.</p></div><button type="button" id="goal-edit" class="btn btn-outline-secondary" disabled>Definir meta</button></div><div id="goal-progress"></div></section>
<div id="caixa" class="finance-grid charts"><section class="card panel"><h2>Fluxo de caixa diário</h2><p class="hint">Recebimentos e pagamentos no mês.</p><div id="cash-chart"></div></section><section class="card panel"><h2>Despesas por categoria</h2><div id="expense-chart"></div></section></div>
<section id="lancamentos" class="card panel"><div class="panel-header"><div><h2>Lançamentos</h2><p>Histórico completo, com filtros. Pagamentos e recebimentos são definitivos nesta versão.</p></div></div><div class="catalog-tools"><input id="finance-search" type="search" class="form-control" placeholder="Buscar descrição ou categoria"><select id="finance-filter" class="form-select" aria-label="Filtrar lançamentos"><option value="all">Todos</option><option value="commission">Comissões</option><option value="expense">Despesas</option><option value="open">Pendentes</option><option value="cash">Caixa do mês</option></select></div><p id="finance-count" class="hint"></p><div class="table-responsive" role="region" aria-label="Tabela de lançamentos" tabindex="0"><table class="table finance-table"><thead><tr><th>Descrição</th><th>Valor</th><th>Situação</th><th>Data de origem / caixa</th><th>Ações</th></tr></thead><tbody id="finance-rows"></tbody></table></div><div class="actions"><button type="button" id="finance-prev" class="btn btn-outline-secondary">Anterior</button><button type="button" id="finance-next" class="btn btn-outline-secondary">Próxima</button></div></section>
<section id="historico" class="card panel"><h2>Histórico de alterações</h2><p class="hint">Últimos 30 registros. A conta administrativa é compartilhada.</p><div id="finance-history"></div></section>
<p class="hint">Saldo registrado = recebimentos menos pagamentos cadastrados desde o início. Não representa saldo bancário conciliado nem lucro contábil. Comissões são cadastradas manualmente; a API de afiliados ainda não está conectada.</p>
<dialog id="finance-dialog"><form id="finance-form"><h2 id="finance-dialog-title"></h2><div id="finance-fields"></div><p id="finance-error" role="alert"></p><div class="actions"><button type="button" id="finance-cancel" class="btn btn-outline-secondary">Cancelar</button><button type="submit" id="finance-save" class="btn btn-primary">Salvar</button></div></form></dialog>
</main></body></html>`,{headers:{'Content-Type':'text/html; charset=utf-8'}})}

export function onRequestGet(context={}){
 return renderAdminWorkspace(context,'/admin/financeiro',{financeiro:renderOwn,inteligencia:renderInteligencia},renderOwn);
}
