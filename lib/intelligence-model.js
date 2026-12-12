export const priorities={critical:0,attention:1,opportunity:2,info:3};
export function evaluate(s){
 const a=[],add=(id,level,area,title,detail,href,action)=>a.push({id,level,area,title,detail,href,action});
 for(const [area,available] of Object.entries(s.available))if(!available)add('unavailable-'+area,'attention',area,'Diagnóstico indisponível','Não foi possível consultar este módulo. Não interprete dados ausentes como zero.','/admin/infraestrutura','Ver infraestrutura');
 if(s.catalog){
 const c=s.catalog;
 if(!c.valid)add('invalid-site','critical','Catálogo','Configuração inválida','Revise a versão publicada antes de fazer novas alterações.','/admin/editor#versoes','Revisar versões');
 if(c.media===false)add('missing-media','critical','Catálogo','Imagens ausentes','Há referências a arquivos que não existem no banco.','/admin/editor#midias','Revisar imagens');
 if(c.visible===0)add('empty-catalog','critical','Catálogo','Nenhum produto visível','A vitrine não possui produtos disponíveis para descoberta.','/admin/editor#catalogo','Abrir catálogo');
 if(c.hidden>0)add('hidden-products','info','Catálogo','Produtos ocultos',c.hidden+' produtos estão ocultos. Revise antes de exibir.','/admin/editor#catalogo','Revisar produtos');
 if(c.illustrative>0)add('illustrative','opportunity','Catálogo','Melhorar imagens dos produtos',c.illustrative+' produtos visíveis usam imagens ilustrativas. Considere fotos autorizadas dos produtos reais.','/admin/editor#catalogo','Melhorar catálogo');
 if(c.total>=90)add('capacity','attention','Catálogo','Catálogo próximo do limite',c.total+' de 100 produtos cadastrados.','/admin/editor#catalogo','Gerenciar catálogo');
 }
 if(s.jobs){
 const j=s.jobs;
 if(!j.heartbeat||s.now-j.heartbeat>35*60000||s.now<j.heartbeat)add('worker','attention','Automações','Executor sem sinal recente','A execução em segundo plano não está confirmada.','/admin/automacoes','Ver automações');
 for(const r of j.rules)if(r.enabled&&(r.status==='error'||r.status==='blocked'||(r.status==='running'&&r.lock_until<=s.now)))add('job-'+r.job,'attention','Automações','Rotina requer atenção: '+({offers:'ofertas',catalog:'catálogo',backup:'backup',report:'relatório'}[r.job]||r.job),r.status==='running'?'Execução sem conclusão registrada.':r.detail||'Consulte o histórico.','/admin/automacoes','Revisar rotina');
 if(!j.backupAt||s.now-j.backupAt>7*86400000)add('backup','attention','Segurança','Cópia de conteúdo ausente ou antiga','Crie uma cópia e baixe o arquivo para armazenamento independente.','/admin/automacoes#copias','Gerenciar backups');
 }
 if(s.finance){
 const f=s.finance;
 if(f.net<0)add('cash-negative','attention','Financeiro','Resultado de caixa mensal negativo','Pagamentos registrados superam os recebimentos do mês. Não representa lucro contábil.','/admin/financeiro','Revisar caixa');
 if(f.approved>0)add('receivable','attention','Financeiro','Comissões aprovadas a receber','Confira os repasses do parceiro antes de confirmar recebimentos.','/admin/financeiro#lancamentos','Ver comissões');
 if(f.pending>0)add('payable','attention','Financeiro','Despesas a pagar','Confira os vencimentos fora do painel; não há datas de vencimento cadastradas.','/admin/financeiro#lancamentos','Ver despesas');
 if(!f.goal)add('goal','opportunity','Financeiro','Definir meta mensal','Nenhuma meta de recebimentos está cadastrada para o mês.','/admin/financeiro#meta','Definir meta');
 }
 if(s.marketing){
 const m=s.marketing;
 if(!m.active)add('campaign','opportunity','Marketing','Nenhuma campanha ativa','Crie ou ative uma campanha para medir divulgação por canal.','/admin/marketing#campanhas','Gerenciar campanhas');
 if(m.overdue>0)add('calendar','attention','Marketing','Publicações planejadas com data passada',m.overdue+' campanhas planejadas precisam de revisão; não implica que não foram publicadas.','/admin/marketing#calendario','Ver calendário');
 if(m.invalidTarget>0)add('target','attention','Marketing','Campanhas apontam para produtos ocultos ou removidos',m.invalidTarget+' campanhas ativas precisam de revisão.','/admin/marketing#campanhas','Revisar campanhas');
 }
 if(s.traffic){
 const t=s.traffic;
 if(t.views>=100&&t.clicks===0)add('traffic-zero-click','opportunity','Tráfego','Visualizações sem cliques em ofertas','Foram registradas pelo menos 100 visualizações e nenhum clique nos últimos sete dias. Revise a vitrine; não é taxa de conversão.','/admin#produtos','Ver desempenho');
 if(t.top&&t.top.clicks>=5)add('top-product','opportunity','Tráfego','Produto com destaque em cliques',t.top.name+' recebeu '+t.top.clicks+' cliques em sete dias. Avalie uma campanha, sem presumir vendas.','/admin/marketing','Criar campanha');
 }
 if(s.integration&&!s.integration.configured)add('integration','info','Integrações','Integração de ofertas pendente','As credenciais e anúncios aprovados não estão completos neste ambiente Pages. A configuração do Worker é separada.','/admin/infraestrutura#integracao-ofertas','Ver integração');
 return a.sort((x,y)=>priorities[x.level]-priorities[y.level]||x.id.localeCompare(y.id));
}