const stages=[
 {id:'audit',num:'01',title:'Coletar e conferir',symbol:'⌕',note:'Fontes, anúncios e cotações. Sem aprovar material.',url:'/admin/parceiros#plataformas',
  links:[['/admin/parceiros#plataformas','Coleta e plataformas'],['/admin/ofertas#comparativo','Auditoria de cotações']]},
 {id:'decision',num:'02',title:'Decidir',symbol:'✓',note:'Aprovação humana de marca, produto e material.',url:'/admin/parceiros#selecao',
  links:[['/admin/parceiros#selecao','Seleção de marcas e produtos'],['/admin/revisoes#propostas','Revisões'],
   ['/admin/erp#erp-decisions-tab','Decisões do ERP'],['/admin/sala#fila-de-decisoes','Alertas do Conselho']]},
 {id:'ready',num:'03',title:'Liberar e acompanhar',symbol:'↗',note:'Só a versão aprovada e o link conferido.',url:'/admin/publicacao#decisoes-publicacao',
  links:[['/admin/marketing#fluxo','Próximo passo do marketing'],['/admin/marketing#links-afiliado','Conferir links de afiliado'],
   ['/admin/publicacao#decisoes-publicacao','Sala de Publicação'],['/admin/publicacao#historico-publicacao','O que mudou']]},
];
export const operationFinder=()=>'<template id="mc-operation-links">'+stages.flatMap(s=>s.links.map(([url,title])=>'<span data-op-url="'+url+'" data-task-area="'+s.title+'">'+title+'</span>')).join('')+'</template>';
export function operationRail(current=''){
 return '<nav class="ops-rail" aria-label="Etapas da operação">'+stages.map(s=>
  '<section class="ops-step" data-intent="'+s.id+'"><div class="ops-heading"><span class="ops-symbol" aria-hidden="true">'+s.symbol+'</span><span>Etapa '+s.num+'</span></div><a class="ops-title" href="'+s.url+'"'+(current===s.id?' aria-current="step"':'')+'>'+s.title+'</a><p>'+s.note+'</p></section>'
 ).join('')+'</nav>';
}
