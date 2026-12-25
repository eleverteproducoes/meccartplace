import { adminPanelPage,renderAdminWorkspace } from '../../lib/admin-views.js';
import { onRequestGet as revisoes } from './revisoes.js';
import { erpDecisionsAssets,erpDecisionsView } from './erp.js';
import { councilApprovalsAssets,councilApprovalsView } from './sala.js';

const packageView='<section id="pacotes-campanha" class="cp-workspace" aria-labelledby="cp-title">'+
 '<div class="cp-toolbar"><div><h2 id="cp-title">Pacotes de campanha</h2><p>Uma decisão para as peças do pacote. Aprovar libera o pacote para a próxima etapa, sem publicar.</p></div>'+
 '<button type="button" class="btn btn-outline-secondary" data-cp-refresh>Atualizar fila</button></div>'+
 '<p role="status" data-cp-status>Carregando pacotes…</p><noscript>Ative o JavaScript para visualizar a fila de pacotes.</noscript>'+
 '<div data-cp-list aria-busy="true"></div></section>';
const localIaView='<section id="ia-local-review" class="card panel" aria-labelledby="ia-local-title">'+
 '<h2 id="ia-local-title">Rascunhos da IA local</h2><p>Importe somente arquivos exportados após o checklist da Central de Operações IA. Esta consulta não insere ofertas nem autoriza a publicação.</p>'+
 '<div class="ia-local-toolbar"><label>Pacote JSON da IA local<input class="form-control" type="file" accept=".json,application/json" multiple data-ia-file></label><button class="btn btn-outline-secondary" type="button" data-ia-clear disabled>Limpar visualização</button></div>'+
 '<p role="status" aria-live="polite" data-ia-status>Os arquivos são lidos apenas nesta aba do navegador. Não há envio ao servidor nem armazenamento remoto.</p><div data-ia-list></div></section>';
const views={
 'ia-local':()=>adminPanelPage({active:'/admin/aprovacoes',title:'Central de Aprovações',
  description:'IA local: rascunhos educativos para consulta, sem ações externas.',
  assets:'<link rel="stylesheet" href="/assets/local-ia-review.css"><script type="module" src="/assets/local-ia-review.js"></script>',
  content:localIaView}),
 pacotes:()=>adminPanelPage({active:'/admin/aprovacoes',title:'Central de Aprovações',
  description:'Confira a oferta e as peças de cada canal antes de liberar a campanha.',
  assets:'<link rel="stylesheet" href="/assets/campaign-packages.css"><script type="module" src="/assets/campaign-packages.js"></script>',
  content:packageView}),
 propostas:context=>revisoes({...context,centralApprovals:true}),
 erp:()=>adminPanelPage({active:'/admin/erp',title:'Central de Aprovações',description:'Revise os preços pendentes. Aprovar no ERP não publica.',
  assets:erpDecisionsAssets,content:erpDecisionsView()}),
 conselho:()=>adminPanelPage({active:'/admin/sala',title:'Central de Aprovações',description:'Alertas do Conselho e pendências do CEO, apenas para consulta.',
  assets:councilApprovalsAssets,tabs:[['fila-de-decisoes','Fila de decisões'],['ceo-pendencias','Pendências do CEO']],content:councilApprovalsView()}),
};
export function onRequestGet(context={}){
 return renderAdminWorkspace(context,'/admin/aprovacoes',views);
}
