// Only the exact Preview home activates legacy dashboard readers on demand.
// Keep all historical anchors and controls available; no background readers on Hoje.
const preview='https://feature-control-theme.meccartplace.pages.dev';
if(location.origin===preview&&location.pathname.replace(/\/$/,'')==='/admin'){
 const loaded=new Set();
 const modules={
  acoes:['admin-workdesk.js'],
  comando:['operator-queue.js','admin-funnel.js'],
  'funil-operacional':['admin-funnel.js','operator-queue.js'],
  auditoria:['operation-audit.js'],
  'visao-operacional':['operator-queue.js'],
  'piloto-automatico':['operator-queue.js'],
  trafego:['admin.js','traffic-sources-panel.js'],
  produtos:['admin.js'],
  'affiliate-overview':['affiliate-overview.js']
 };
 let activated=false;
 function activate(force=false){
  const hash=location.hash.slice(1);
  // Clear legacy polling and keep the command center's request budget on return.
  if(!hash&&force!==true){if(activated)location.reload();return;}
  activated=true;
  const selected=document.querySelector('[data-workspace-nav] a[aria-current=location]')?.hash?.slice(1);
  const target=modules[hash]||modules[document.getElementById(hash)?.closest('[data-workspace-for]')?.dataset.workspaceFor];
  for(const name of new Set([...(target||[]),...(modules[selected]||[]),'affiliate-overview.js'])){
   if(loaded.has(name))continue;
   loaded.add(name);
   const script=document.createElement('script');script.src='/assets/'+name;
   if(!['admin.js','admin-funnel.js'].includes(name))script.type='module';
   script.onerror=()=>{loaded.delete(name);};
   document.head.append(script);
  }
 }
 window.addEventListener('hashchange',activate);
 window.addEventListener('popstate',activate);
 document.addEventListener('admin-workspace-change',activate);
 activate();
 document.addEventListener('DOMContentLoaded',()=>{if(!document.documentElement.classList.contains('obs-ready'))activate(true);});
}
