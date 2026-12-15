import { adminPanelPage,renderAdminWorkspace } from '../../lib/admin-views.js';
import { onRequestGet as revisoes } from './revisoes.js';
import { erpDecisionsAssets,erpDecisionsView } from './erp.js';
import { councilApprovalsAssets,councilApprovalsView } from './sala.js';

const packageView='<section id="pacotes-campanha" class="cp-workspace" aria-labelledby="cp-title">'+
 '<div class="cp-toolbar"><div><h2 id="cp-title">Pacotes de campanha</h2><p>Uma decisão para as peças do pacote. Aprovar libera o pacote para a próxima etapa, sem publicar.</p></div>'+
 '<button type="button" class="btn btn-outline-secondary" data-cp-refresh>Atualizar fila</button></div>'+
 '<p role="status" data-cp-status>Carregando pacotes…</p><noscript>Ative o JavaScript para visualizar a fila de pacotes.</noscript>'+
 '<div data-cp-list aria-busy="true"></div></section>';
const views={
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
