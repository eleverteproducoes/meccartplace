import { sidebar, workspaceLinks } from '../../lib/admin-shell.js';
import { onRequestGet as health } from './health.js';

const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmtNum = v => new Intl.NumberFormat('pt-BR').format(Number(v || 0));

async function readGeminiUsage(db) {
  if (!db) return { totals: null, byDay: [], byAgent: [] };
  const since = Date.now() - 30 * 86400 * 1000;
  try {
    await db.prepare("ALTER TABLE gemini_usage_logs ADD COLUMN agent_id TEXT NOT NULL DEFAULT 'sistema'").run().catch(() => {});
    const [totals, byDayRes, byAgentRes] = await Promise.all([
      db.prepare('SELECT COUNT(*) AS calls, COALESCE(SUM(prompt_tokens),0) AS prompt_tokens, COALESCE(SUM(output_tokens),0) AS output_tokens, COALESCE(SUM(total_tokens),0) AS total_tokens FROM gemini_usage_logs WHERE created_at >= ?').bind(since).first(),
      db.prepare('SELECT day, COUNT(*) AS calls, COALESCE(SUM(prompt_tokens),0) AS prompt_tokens, COALESCE(SUM(output_tokens),0) AS output_tokens, COALESCE(SUM(total_tokens),0) AS total_tokens FROM gemini_usage_logs WHERE created_at >= ? GROUP BY day ORDER BY day DESC LIMIT 14').bind(since).all(),
      db.prepare("SELECT COALESCE(agent_id, 'sistema') AS agent_id, model, COUNT(*) AS calls, COALESCE(SUM(total_tokens),0) AS total_tokens FROM gemini_usage_logs WHERE created_at >= ? GROUP BY COALESCE(agent_id, 'sistema'), model ORDER BY total_tokens DESC LIMIT 20").bind(since).all(),
    ]);
    return { totals, byDay: byDayRes?.results || [], byAgent: byAgentRes?.results || [] };
  } catch {
    return { totals: null, byDay: [], byAgent: [] };
  }
}

export async function onRequestGet(context) {
  const data = await (await health(context)).json();
  const usage = await readGeminiUsage(context.env?.TRAFFIC_DB);
  const labels = { database: 'Conexão D1', traffic: 'Tabela de tráfego', catalog: 'Catálogo versionado', automation: 'Estado da automação' };
  const cards = Object.entries(labels).map(([key, label]) => '<section class="card card-body"><h2 class="h3">' + label + '</h2><p>' + (data.checks[key] ? 'Disponível' : 'Não verificado / indisponível') + '</p></section>').join('');
  const states = { pending: 'Pendente', running: 'Em execução', ok: 'Concluída', error: 'Falha', unknown: 'Desconhecida' };
  const time = data.automation.lastFinished ? new Date(data.automation.lastFinished).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' }) : 'Sem registro';
  const authorization = {
    not_configured: 'Configuração pendente', not_authorized: 'Aguardando autorização',
    stored: 'Autorização armazenada · confira o monitor', expired: 'Token vencido · aguarda renovação',
    reconnect: 'Conecte novamente a conta de teste', unavailable: 'Estado da autorização indisponível',
  }[data.oauth.state];
  const accountHint = data.oauth.accountConfigured ? '' : '<p>Configure o ID numérico da conta de teste em MELI_EXPECTED_USER_ID no Pages e no Worker do Preview.</p>';
  const action = data.oauth.configured ? '<p><a class="btn btn-primary" href="/admin/oauth/start">Conectar Mercado Livre</a></p>' : '';

  const t = usage.totals || { calls: 0, prompt_tokens: 0, output_tokens: 0, total_tokens: 0 };
  const dayRows = usage.byDay.length
    ? usage.byDay.map(r => `<tr><td>${esc(r.day)}</td><td>${fmtNum(r.calls)}</td><td>${fmtNum(r.prompt_tokens)}</td><td>${fmtNum(r.output_tokens)}</td><td><strong>${fmtNum(r.total_tokens)}</strong></td></tr>`).join('')
    : '<tr><td colspan="5">Nenhuma chamada registrada ainda nos últimos 30 dias.</td></tr>';
  const agentRows = usage.byAgent.length
    ? usage.byAgent.map(r => `<tr><td>${esc(r.agent_id)}</td><td><code>${esc(r.model)}</code></td><td>${fmtNum(r.calls)}</td><td><strong>${fmtNum(r.total_tokens)}</strong></td></tr>`).join('')
    : '<tr><td colspan="4">Sem registros por agente até o momento.</td></tr>';

  const geminiSection = `<section class="card panel mt-3" id="consumo-gemini">
    <div class="panel-header"><h2>Consumo do Gemini (30 dias)</h2><span class="badge bg-blue-lt">Telemetria D1</span></div>
    <p class="hint">Contagem real de chamadas e tokens retornados pela API do Gemini em cada execução dos agentes.</p>
    <div class="metrics mb-3">
      <div class="card card-body"><h3 class="h4">Chamadas</h3><p class="fs-2 mb-0"><strong>${fmtNum(t.calls)}</strong></p></div>
      <div class="card card-body"><h3 class="h4">Tokens de entrada</h3><p class="fs-2 mb-0"><strong>${fmtNum(t.prompt_tokens)}</strong></p></div>
      <div class="card card-body"><h3 class="h4">Tokens de saída</h3><p class="fs-2 mb-0"><strong>${fmtNum(t.output_tokens)}</strong></p></div>
      <div class="card card-body"><h3 class="h4">Total de tokens</h3><p class="fs-2 mb-0"><strong>${fmtNum(t.total_tokens)}</strong></p></div>
    </div>
    <div class="grid">
      <div>
        <h3>Por dia (últimos 14 dias)</h3>
        <div class="table-responsive"><table class="table"><thead><tr><th>Dia</th><th>Chamadas</th><th>Entrada</th><th>Saída</th><th>Total</th></tr></thead><tbody>${dayRows}</tbody></table></div>
      </div>
      <div>
        <h3>Por agente e modelo</h3>
        <div class="table-responsive"><table class="table"><thead><tr><th>Agente</th><th>Modelo</th><th>Chamadas</th><th>Total de tokens</th></tr></thead><tbody>${agentRows}</tbody></table></div>
      </div>
    </div>
  </section>`;

  const html = '<!doctype html><html lang="pt-BR" data-bs-theme="light"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Infraestrutura | MECCARTPLACE</title><link rel="icon" href="/assets/favicon.svg"><link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/@tabler/core@1.8.2/dist/css/tabler.min.css"><link rel="stylesheet" href="/assets/admin.css"><script src="/assets/admin-theme.js"></script></head><body>' + sidebar('/admin/infraestrutura') + '<main><header class="page-header"><div><h1>Infraestrutura</h1><p>Diagnóstico operacional somente leitura.</p></div><a class="btn btn-outline-secondary" href="/admin">Voltar ao painel</a></header>' + workspaceLinks([['diagnostico-ofertas', 'Automação de ofertas'], ['consumo-gemini', 'Consumo Gemini'], ['servicos', 'Serviços do painel']]) + '<div class="metrics" id="servicos">' + cards + '</div><section class="card panel mt-3" id="diagnostico-ofertas"><h2>Automação de ofertas</h2><p>Estado: ' + states[data.automation.state] + '</p><p>Última conclusão (São Paulo): ' + time + '</p><p>Dados recentes: ' + (data.automation.fresh ? 'Sim' : 'Não') + '</p><p>Configuração OAuth no Pages: ' + (data.oauth.configured ? 'Presente' : 'Pendente') + '</p><p>Autorização armazenada: ' + authorization + '</p>' + accountHint + action + '<p>Configuração de ofertas no Pages: ' + (data.configured.pagesAffiliateOffers ? 'Presente' : 'Ausente') + '</p><p>Presença de credenciais não comprova validade, ofertas disponíveis ou configuração do Worker. Confirme o cron e os logs no Cloudflare.</p><a class="btn btn-outline-secondary" href="/admin/infraestrutura">Atualizar diagnóstico</a> <a href="/admin/health">Ver JSON</a></section>' + geminiSection + '</main></body></html>';
  return new Response(html, { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } });
}
