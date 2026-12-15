import { adminPanelPage,renderAdminWorkspace } from '../../lib/admin-views.js';
import { onRequestGet as revisoes } from './revisoes.js';
import { erpDecisionsAssets,erpDecisionsView } from './erp.js';
import { councilApprovalsAssets,councilApprovalsView } from './sala.js';

const views={
 propostas:context=>revisoes({...context,centralApprovals:true}),
 erp:()=>adminPanelPage({active:'/admin/erp',title:'Central de Aprovações',description:'Decisões do ERP e conferência de preço. Aprovar no ERP não libera uma publicação.',
  assets:erpDecisionsAssets,content:erpDecisionsView()}),
 conselho:()=>adminPanelPage({active:'/admin/sala',title:'Central de Aprovações',description:'Confira os bloqueios do Conselho e o que ainda aguarda o CEO.',
  assets:councilApprovalsAssets,tabs:[['fila-de-decisoes','Fila de decisões'],['ceo-pendencias','Pendências do CEO']],content:councilApprovalsView()}),
};
export function onRequestGet(context={}){
 return renderAdminWorkspace(context,'/admin/aprovacoes',views);
}
