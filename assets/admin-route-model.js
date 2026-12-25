// Only presentation routes are canonicalized. Endpoints, fallbacks and callbacks keep their URLs.
export const adminWorkspaces={
 '/admin/aprovacoes':[
  ['propostas','Propostas','/admin/revisoes','propostas'],
  ['erp','Preços e decisões ERP','/admin/erp','erp-decisions-tab'],
  ['conselho','Conselho e CEO','/admin/sala','fila-de-decisoes'],
  ['pacotes','Pacotes de campanha','/admin/aprovacoes','pacotes-campanha'],
  ['ia-local','IA local','/admin/aprovacoes','ia-local-review'],
 ],
 '/admin/publicacao':[
  ['sala','Sala de Publicação','/admin/publicacao','decisoes-publicacao'],
  ['campanhas','Campanhas e links','/admin/marketing','fluxo'],
 ],
 '/admin/criativos':[
  ['estudio','Estúdio','/admin/criativos','direcao-maya'],
  ['previas','Prévia de Stories e Reels','/admin/vitrine-criativos',''],
 ],
 '/admin/conexoes':[
  ['conexoes','Contas e canais','/admin/conexoes','canais'],
  ['previas','Prévia e no ar','/admin/previews-redes',''],
 ],
 '/admin/equipe':[
  ['equipe','Especialistas','/admin/equipe','especialistas'],
  ['conselho','Sala do Conselho','/admin/sala','conversa-conselho'],
  ['recomendacoes','Recomendações','/admin/recomendacoes','acoes-recomendadas'],
 ],
 '/admin/financeiro':[
  ['financeiro','Financeiro','/admin/financeiro','pendencias'],
  ['inteligencia','Inteligência','/admin/inteligencia','prioridades'],
 ],
 '/admin/sistema':[
  ['automacoes','Automações','/admin/automacoes','rotinas'],
  ['seguranca','Segurança e backups','/admin/seguranca','saude-plataforma'],
  ['infraestrutura','Infraestrutura','/admin/infraestrutura','servicos'],
  ['aparencia','Aparência do painel','/admin/editor',''],
 ],
};
const origin='https://feature-control-theme.meccartplace.pages.dev';
const legacy={
 '/admin/revisoes':['/admin/aprovacoes','propostas'],
 '/admin/marketing':['/admin/publicacao','campanhas'],
 '/admin/vitrine-criativos':['/admin/criativos','previas'],
 '/admin/previews-redes':['/admin/conexoes','previas'],
 '/admin/sala':['/admin/equipe','conselho'],
 '/admin/recomendacoes':['/admin/equipe','recomendacoes'],
 '/admin/inteligencia':['/admin/financeiro','inteligencia'],
 '/admin/automacoes':['/admin/sistema','automacoes'],
 '/admin/seguranca':['/admin/sistema','seguranca'],
 '/admin/infraestrutura':['/admin/sistema','infraestrutura'],
};
const cleanPath=url=>url.pathname.replace(/\/$/,'');
export function workspaceView(url){
 const routes=adminWorkspaces[cleanPath(url)];
 if(!routes)return null;
 const view=url.searchParams.get('aba');
 return routes.find(x=>x[0]===view)||routes[0];
}
export function workspaceHref(path,key,{search='',hash=''}={}){
 const routes=adminWorkspaces[path],view=routes?.find(x=>x[0]===key);
 if(!view)return '';
 const q=new URLSearchParams(search);q.delete('aba');
 if(view!==routes[0])q.set('aba',view[0]);
 return path+(q.size?'?'+q:'')+(hash||(view[3]?'#'+view[3]:''));
}
export function canonicalAdminHref(href){
 if(typeof href!=='string'||!href.startsWith('/admin/')||href.startsWith('//'))return href;
 const url=URL.parse(href,origin);
 if(!url||url.origin!==origin)return href;
 const path=cleanPath(url);
 const approvalAnchors={
  '/admin/erp':{ '#erp-decisions-tab':'erp' },
  '/admin/sala':{ '#fila-de-decisoes':'conselho','#ceo-pendencias':'conselho' },
 };
 const approvals=Object.hasOwn(approvalAnchors,path)&&Object.hasOwn(approvalAnchors[path],url.hash)?approvalAnchors[path][url.hash]:null;
 const target=approvals?['/admin/aprovacoes',approvals]:Object.hasOwn(legacy,path)?legacy[path]:null;
 if(!target)return href;
 return workspaceHref(...target,{search:url.search,hash:url.hash});
}
