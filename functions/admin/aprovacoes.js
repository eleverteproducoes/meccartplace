import { adminPanelPage,renderAdminWorkspace } from '../../lib/admin-views.js';
import { onRequestGet as revisoes } from './revisoes.js';
import { erpDecisionsAssets,erpDecisionsView } from './erp.js';
import { councilApprovalsAssets,councilApprovalsView } from './sala.js';

const views={
 propostas:context=>revisoes({...context,centralApprovals:true}),
 erp:()=>adminPanelPage({active:'/admin/erp',title:'Central de Aprovações',description:'Revise os preços pendentes. Aprovar no ERP não publica.',
  assets:erpDecisionsAssets,content:erpDecisionsView()}),
 conselho:()=>adminPanelPage({active:'/admin/sala',title:'Central de Aprovações',description:'Alertas do Conselho e pendências do CEO, apenas para consulta.',
  assets:councilApprovalsAssets,tabs:[['fila-de-decisoes','Fila de decisões'],['ceo-pendencias','Pendências do CEO']],content:councilApprovalsView()}),
};
export function onRequestGet(context={}){
 return renderAdminWorkspace(context,'/admin/aprovacoes',views);
}
