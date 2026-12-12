import { sidebar, workspaceLinks } from '../../lib/admin-shell.js';
import { onRequestGet as health } from './health.js';

export async function onRequestGet(context) {
  const data = await (await health(context)).json();
  const labels = { database: 'Conexão D1', traffic: 'Tabela de tráfego', catalog: 'Catálogo versionado', automation: 'Estado da automação' };
  const cards = Object.entries(labels).map(([key,label]) => '<section class="card card-body"><h2 class="h3">'+label+'</h2><p>'+ (data.checks[key] ? 'Disponível' : 'Não verificado / indisponível')+'</p></section>').join('');
  const states = {pending:'Pendente',running:'Em execução',ok:'Concluída',error:'Falha',unknown:'Desconhecida'};
  const time = data.automation.lastFinished ? new Date(data.automation.lastFinished).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo'}) : 'Sem registro';
  const authorization = {
    not_configured:'Configuração pendente', not_authorized:'Aguardando autorização',
    stored:'Autorização armazenada · confira o monitor', expired:'Token vencido · aguarda renovação',
    reconnect:'Conecte novamente a conta de teste', unavailable:'Estado da autorização indisponível',
  }[data.oauth.state];
  const accountHint = data.oauth.accountConfigured ? '' : '<p>Configure o ID numérico da conta de teste em MELI_EXPECTED_USER_ID no Pages e no Worker do Preview.</p>';
  const action = data.oauth.configured
    ? '<p><a class="btn btn-primary" href="/admin/oauth/start">Conectar Mercado Livre</a></p>' : '';
  const html = '<!doctype html><html lang="pt-BR" data-bs-theme="light"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Infraestrutura | MECCARTPLACE</title><link rel="icon" href="/assets/favicon.svg"><link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/@tabler/core@1.8.2/dist/css/tabler.min.css"><link rel="stylesheet" href="/assets/admin.css"><script src="/assets/admin-theme.js"></script></head><body>'+sidebar('/admin/infraestrutura')+'<main><header class="page-header"><div><h1>Infraestrutura</h1><p>Diagnóstico operacional somente leitura.</p></div><a class="btn btn-outline-secondary" href="/admin">Voltar ao painel</a></header>'+workspaceLinks([['diagnostico-ofertas','Automação de ofertas'],['servicos','Serviços do painel']])+'<div class="metrics" id="servicos">'+cards+'</div><section class="card panel mt-3" id="diagnostico-ofertas"><h2>Automação de ofertas</h2><p>Estado: '+states[data.automation.state]+'</p><p>Última conclusão (São Paulo): '+time+'</p><p>Dados recentes: '+(data.automation.fresh?'Sim':'Não')+'</p><p>Configuração OAuth no Pages: '+(data.oauth.configured?'Presente':'Pendente')+'</p><p>Autorização armazenada: '+authorization+'</p>'+accountHint+action+'<p>Configuração de ofertas no Pages: '+(data.configured.pagesAffiliateOffers?'Presente':'Ausente')+'</p><p>Presença de credenciais não comprova validade, ofertas disponíveis ou configuração do Worker. Confirme o cron e os logs no Cloudflare.</p><a class="btn btn-outline-secondary" href="/admin/infraestrutura">Atualizar diagnóstico</a> <a href="/admin/health">Ver JSON</a></section></main></body></html>';
  return new Response(html,{headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'}});
}
