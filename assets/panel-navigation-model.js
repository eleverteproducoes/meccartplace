import { canonicalAdminHref,workspaceHref } from './admin-route-model.js';
const add=(title,summary,steps,tabs=[],primary=3,advanced='Mais ferramentas')=>({title,summary,steps,tabs,primary,advanced});
export const PANEL_PREVIEW='https://feature-control-theme.meccartplace.pages.dev';
export const adminModules={
 '/admin':add('Visão geral','Comece pelo que precisa de atenção, antes de abrir relatórios ou ferramentas.',[
  ['Ver prioridades','/admin/inteligencia#prioridades'],['Abrir revisões','/admin/revisoes#propostas']],
  [['acoes','O que fazer agora',true],['comando','Comando'],['auditoria','Auditoria'],['visao-operacional','Operação'],['trafego','Tráfego'],['produtos','Produtos']],3,'Tráfego e operação'),
 '/admin/aplicativo':add('Aplicativo do painel','Instale o painel no computador ou celular e entre com seu login habitual.',[]),
 '/admin/inteligencia':add('Prioridades','Separe alertas observados, simulações e previsões. Simular não muda a operação.',[
  ['Ver prioridades','#prioridades'],['Consultar Radar de Mercado','/admin/mercado-radar',true]],
  [['prioridades','Prioridades'],['previsoes','Previsões'],['simulador','Simulador'],['resumo-executivo','Resumo executivo'],['relatorios-executivos','Relatórios']],3,'Resumo e relatórios'),
 '/admin/erp':add('Operação ERP','Confira o estado da sincronização antes de executar uma ordem ou alterar uma regra.',[
  ['Consultar preços e sincronização','#erp-sync-tab'],['Abrir comparador','/admin/ofertas#comparar']],
  [['erp-sync-tab','Preços e sincronização'],['erp-policies-tab','Regras'],['erp-tasks-tab','Ordens de serviço']],3),
 '/admin/mercado-radar':add('Radar de Mercado','Consulte o sinal, registre a hipótese e só depois apure. Uma previsão não é evidência.',[
  ['Ver radares por função','/admin/radares-agentes',true],['Abrir as bases','/admin/bases-agentes',true]]),
 '/admin/radares-agentes':add('Radares dos Agentes','Escolha primeiro o responsável. Hipóteses, registros e prazos ficam separados por função.',[
  ['Consultar bases dos agentes','/admin/bases-agentes',true],['Voltar ao Radar de Mercado','/admin/mercado-radar',true]]),
 '/admin/bases-agentes':add('Bases dos Agentes','Escolha a base. Consultar fontes não aprova uma referência manual.',[
  ['Abrir radares por função','/admin/radares-agentes',true],['Abrir Equipe de IA','/admin/equipe#especialistas']]),
 '/admin/editor':add('Editor do site','Escolha o que editar. Salvar a edição e aplicar uma versão são ações diferentes.',[
  ['Abrir catálogo','#catalogo'],['Ver versões','#versoes']],
  [['catalogo','Produtos'],['importar','Importar produtos'],['conteudo','Página inicial'],['aparencia','Aparência da vitrine'],['marca','Identidade visual'],['painel','Visual do painel'],['seo','SEO e contato'],['midias','Mídias'],['versoes','Versões']],3,'Aparência, mídias e versões'),
 '/admin/ofertas':add('Ofertas e comparador','Compare a variante exata e confira a data da cotação. Consulta não muda o preço publicado.',[
  ['Comparar ofertas','#comparar'],['Conferir cotações','#comparativo']],
  [['comparar','Comparador inteligente'],['comparativo','Cotações'],['historico-precos','Histórico de preços'],['fontes-alternativas','Fontes alternativas',true],['score','MECCARTPLACE Score'],['ofertas-vitrine','Ofertas da vitrine']],3,'Fontes, nota e vitrine'),
 '/admin/parceiros':add('Parceiros e estoque','Seleção de marca, autorização de imagem e condições de afiliação são verificações diferentes.',[
  ['Revisar marcas e produtos','#selecao',true],['Consultar plataformas','#plataformas']],
  [['selecao','Seleção de marcas e produtos',true],['feed-referencia','Imagens de referência',true],['plataformas','Plataformas e mídias'],['estoque','Catálogo e estoque futuro'],['interacoes','Interações dos agentes']],3,'Estoque e interações'),
 '/admin/marketing':add('Campanhas e links','Use o fluxo da peça e mantenha o parceiro e a campanha na conferência.',[],
  [['fluxo','Próximo passo',true],['campanhas','Campanhas'],['links-afiliado','Conferir link',true],['editorial','Editorial orgânico',true],['links-shopee','Registrar Shopee',true],['funil-organico','Funil orgânico',true],['conciliacao','Conciliação de afiliados',true],['experimentos','Experimentos'],['oferta-instagram','Oferta para Instagram'],['desempenho','Desempenho'],['calendario','Calendário']],4),
 '/admin/criativos':add('Estúdio da Maya','Prepare a peça, envie para revisão e só depois vá à Sala.',[],
  [['direcao-maya','Direção de Reel',true],['ficha-criativa','Ficha e legenda',true],['editor-video','Editor 9:16'],['criativos-salvos','Criativos salvos'],['criar-criativo','Ferramentas de criação'],['cr-requests-panel','Pedidos dos agentes'],['referencias','Referências']],4),
 '/admin/vitrine-criativos':add('Prévia de Stories e Reels','Veja a peça na moldura. Para alterar o material, volte ao Estúdio; para divulgar, consulte a Sala.',[
  ['Abrir Estúdio','/admin/criativos#editor-video'],['Ver Sala','/admin/publicacao#decisoes-publicacao',true]]),
 '/admin/publicacao':add('Sala de Publicação','Abra a versão certa, resolva o que falta e verifique se o material segue aprovado.',[],
  [['decisoes-publicacao','Materiais para liberar',true],['canais-publicacao','Publicar por canal',true],['historico-publicacao','Histórico de versões',true],['pacotes-publicacao','Pacotes aprovados'],['editar-criativo','Editor e prévia'],['resultado-publicacao','Simulação'],['agendamentos','Agendamentos']],3),
 '/admin/previews-redes':add('Prévia das Redes','Simule a aparência por canal sem publicar.',[]),
 '/admin/instagram-feed-preview':add('Prévia do Instagram','Confira o conteúdo final. Só o botão Publicar envia para a Meta.',[
  ['Voltar à Sala','/admin/publicacao#decisoes-publicacao',true],['Consultar conexões','/admin/conexoes#instagram']]),
 '/admin/sala':add('Sala do Conselho','Leia os pareceres e diferencie deliberação executiva de aprovação operacional.',[
  ['Ver fila de decisões','#fila-de-decisoes',true],['Abrir revisões','/admin/revisoes#propostas']],
  [['fila-de-decisoes','Fila de decisões',true],['conversa-conselho','Conversar'],['mudancas-vitrine','Mudanças aplicadas'],['deliberacoes','Deliberações']],2,'Histórico do Conselho'),
 '/admin/revisoes':add('Revisões e aprovações','Abra a proposta certa e confira qual versão está sendo decidida.',[],
  [['propostas','Fila de revisão'],['ocorrencias','Ocorrências']]),
 '/admin/recomendacoes':add('Recomendações','Avalie a oportunidade antes de importar. Uma sugestão não inclui o produto no catálogo.',[
  ['Ver recomendações','#acoes-recomendadas'],['Consultar seleção de marcas','/admin/parceiros#selecao',true]],
  [['radar','Radar de oportunidades'],['acoes-recomendadas','Recomendações'],['importar-link','Importar produto']],3),
 '/admin/financeiro':add('Receitas e despesas','Comece pelo que falta conciliar. Comissão pendente não é dinheiro recebido.',[
  ['Resolver pendências','#pendencias'],['Consultar lançamentos','#lancamentos']],
  [['pendencias','Pendências'],['lancamentos','Lançamentos'],['caixa','Fluxo de caixa'],['rentabilidade','Rentabilidade'],['meta','Meta mensal'],['ceo','Decisões do CEO'],['historico','Histórico']],3,'Rentabilidade, metas e histórico'),
 '/admin/equipe':add('Equipe de IA','Abra o especialista para ver suas entregas. Executar uma rodada não é uma consulta.',[
  ['Ver especialistas','#especialistas'],['Consultar radares','/admin/radares-agentes',true]],
  [['especialistas','Especialistas'],['desempenho','Metas e aprendizado'],['laboratorio','Testes comerciais'],['team-proposals-panel','Propostas'],['team-conversations-panel','Conversas'],['diario','Diário']],3,'Propostas, conversas e diário'),
 '/admin/conexoes':add('Redes e conexões','Consulte permissões e contas antes de conectar, reconectar ou revogar acesso.',[
  ['Conferir Instagram','#instagram'],['Ver canais conectados','#canais']],
  [['metricas-redes','Métricas das redes'],['agentes-sociais','Equipe de redes'],['instagram','Instagram'],['canais','Canais e conexões']]),
 '/admin/automacoes':add('Automações','Confira as rotinas e o histórico antes de executar ou alterar um agendamento.',[
  ['Consultar rotinas','#rotinas'],['Ver saúde do Worker','#saude-worker']],
  [['rotinas','Rotinas'],['saude-worker','Saúde do Worker'],['execucoes','Histórico'],['copias-programadas','Cópias programadas']],3,'Backups agendados'),
 '/admin/seguranca':add('Segurança e backups','Diagnosticar e baixar backup não é restaurar uma versão nem mudar a proteção.',[
  ['Ver saúde da plataforma','#saude-plataforma'],['Consultar backups','#backup-conteudo']],
  [['saude-plataforma','Saúde'],['backup-conteudo','Backup'],['publicacoes','Histórico de publicações'],['protecao','Proteção de acesso']],3,'Proteção de acesso'),
 '/admin/infraestrutura':add('Infraestrutura','Use o diagnóstico para localizar falhas antes de mexer em serviços ou configurações.',[
  ['Diagnosticar ofertas','#diagnostico-ofertas'],['Consultar serviços','#servicos']],
  [['diagnostico-ofertas','Automação de ofertas'],['consumo-gemini','Consumo Gemini',true],['servicos','Serviços do painel']]),
};
export const previewOnlyRoutes=new Set(['/admin/aplicativo','/admin/mercado-radar','/admin/radares-agentes','/admin/bases-agentes','/admin/previews-redes','/admin/instagram-feed-preview']);
export const oldTabAliases={importar:'catalogo',aparencia:'conteudo',seo:'conteudo',versoes:'conteudo'};

export function panelLabel(raw){return String(raw||'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().trim().replace(/^[^a-z0-9]+/,'').replace(/\s+/g,' ');}
export function panelIntent({label='',intent='',classes=[],submit=false,filter=false,navigation=false}={}){
 const s=panelLabel(label);
 if(filter)return '';
 if(!intent&&/^(?:restaurar exemplo|limpar (?:selecao|filtros?)|cancelar)\b/.test(s))return 'read';
 if(intent==='critical'||intent==='danger'||intent==='destructive'||classes.some(c=>c==='btn-danger'||c==='btn-outline-danger')||
  /^(?:arquivar|excluir|apagar|remover|encerrar|revogar|desconectar|desativar|despublicar|restaurar|resetar|zerar|descartar)\b/.test(s))return 'critical';
 if(intent==='decision'||/^(?:aprovar|rejeitar|recusar|vetar|liberar|publicar|ativar|confirmar|autorizar)\b/.test(s))return 'decision';
 if(!intent&&/^(?:atualizar precos?|sincronizar|reprocessar|recalcular)\b/.test(s))return 'write';
 if(intent==='audit'||/^(?:ver|conferir|consultar|diagnosticar|simular|testar|copiar|baixar|exportar|visualizar|atualizar)\b/.test(s))return 'read';
 if(navigation)return 'navigate';
 if(intent==='ready'||/^(?:salvar|registrar|adicionar|criar|editar|importar|enviar|executar|gerar|solicitar|nova?\b)/.test(s)||submit)return 'write';
 return '';
}

// Preview phase 1: module ownership is presentation only; every destination is an existing route.
export const dailyGroup='Operação Diária';
export const previewNavigation=[
 [dailyGroup,[
  ['/admin','Início','layout'],
  ['/admin/aprovacoes#propostas','Aprovações','message'],
  ['/admin/publicacao#decisoes-publicacao','Publicação','megaphone'],
 ]],
 ['Loja',[
  ['/admin/editor#catalogo','Produtos','box'],
  ['/admin/ofertas','Ofertas','tag'],
  ['/admin/parceiros','Parceiros','compass'],
 ]],
 ['Conteúdo',[
  ['/admin/criativos','Estúdio','image'],
  [workspaceHref('/admin/publicacao','campanhas'),'Campanhas e links','tag'],
  ['/admin/conexoes','Redes Sociais','share'],
  ['/admin/equipe','Equipe e Conselho','sparkles'],
 ]],
 ['Dinheiro',[
  ['/admin/financeiro','Financeiro','chart'],
  [workspaceHref('/admin/financeiro','inteligencia'),'Inteligência','activity'],
 ]],
 ['Ajustes',[
  ['/admin/editor#conteudo','Aparência do site','edit'],
  ['/admin/erp','Operação ERP','activity'],
  [workspaceHref('/admin/sistema','automacoes'),'Automações','bolt'],
  [workspaceHref('/admin/sistema','seguranca'),'Segurança','shield'],
  [workspaceHref('/admin/sistema','infraestrutura'),'Infraestrutura','server'],
 ]],
];
const automatic=workspaceHref('/admin/sistema','automacoes');
const moduleOwners={
 '/admin/aplicativo':automatic,
 '/admin/sistema':automatic,
 '/admin/revisoes':'/admin/aprovacoes#propostas',
 '/admin/aprovacoes':'/admin/aprovacoes#propostas',
 '/admin/publicacao':'/admin/publicacao#decisoes-publicacao',
 '/admin/marketing':workspaceHref('/admin/publicacao','campanhas'),
 '/admin/instagram-feed-preview':'/admin/publicacao#decisoes-publicacao',
 '/admin/vitrine-criativos':'/admin/criativos',
 '/admin/previews-redes':'/admin/conexoes',
 '/admin/sala':'/admin/equipe',
 '/admin/recomendacoes':'/admin/equipe',
 '/admin/mercado-radar':'/admin/equipe',
 '/admin/radares-agentes':'/admin/equipe',
 '/admin/bases-agentes':'/admin/equipe',
 '/admin/automacoes':automatic,
 '/admin/inteligencia':workspaceHref('/admin/financeiro','inteligencia'),
 '/admin/seguranca':workspaceHref('/admin/sistema','seguranca'),
 '/admin/infraestrutura':workspaceHref('/admin/sistema','infraestrutura'),
};
export function previewModule(path,hash=''){
 if(path==='/admin/editor'){
  const tab=hash.replace(/^#/,'')||'catalogo';
  return ['catalogo','importar'].includes(tab)?'/admin/editor#catalogo':'/admin/editor#conteudo';
 }
 if((path==='/admin/sala'&&hash==='#fila-de-decisoes')||(path==='/admin/erp'&&hash==='#erp-decisions-tab'))
  return '/admin/aprovacoes#propostas';
 return Object.hasOwn(moduleOwners,path)?moduleOwners[path]:path;
}
export const previewTaskEntries=[
 [workspaceHref('/admin/aprovacoes','ia-local'),'IA local',dailyGroup,'rascunho educativo importar auditar checklist'],
 [workspaceHref('/admin/aprovacoes','pacotes'),'Pacotes de campanha',dailyGroup,'wan campanha revisão reels feed stories whatsapp'],
 ['/admin/erp#erp-decisions-tab','Decisões do ERP',dailyGroup,'erp aprovar em lote preços pendentes cotação decisões'],
 ['/admin/revisoes?view=precheck#propostas','Pré-conferência',dailyGroup,'cotação validação conferir agora aguardando preço'],
 ['/admin/revisoes?view=history#propostas','Histórico de aprovações',dailyGroup,'decisões antigas recusadas aprovadas'],
 ['/admin/revisoes?view=changes#propostas','Mudou desde a última revisão',dailyGroup,'versões diferenças'],
 ['/admin/sala#presidencia','Presidência do Conselho','Estratégia e IA','ceo parecer cadeira'],
];
export const previewQuickActions=[
 {key:'prices', title:'Preços pendentes', href:canonicalAdminHref('/admin/erp#erp-decisions-tab'), detail:'Ver cotações e acessar a aprovação em lote.'},
 {key:'council', title:'Alertas do Conselho', href:canonicalAdminHref('/admin/sala#fila-de-decisoes'), detail:'Ver os bloqueios que ainda exigem conferência.'},
 {key:'publication', title:'Prontos para publicar', href:'/admin/publicacao#decisoes-publicacao', detail:'Escolher a peça e o canal, incluindo WhatsApp.'},
];
