import { trafficLabels, trafficSources } from './traffic-source.js';
const $=id=>document.getElementById(id),panel=$('traffic-sources-panel');
const fmt=new Intl.NumberFormat('pt-BR');
const date=new Intl.DateTimeFormat('pt-BR',{dateStyle:'short',timeStyle:'short',timeZone:'America/Sao_Paulo'});
function element(tag,content){
 const node=document.createElement(tag);node.textContent=content;return node;
}
if(panel){
 const status=$('traffic-sources-status'),grid=$('traffic-sources-grid'),btn=$('traffic-sources-refresh');
 let busy=false,loaded=false;
 async function refresh(){
  if(busy)return;
  busy=true;btn.disabled=true;status.textContent='Consultando cliques por canal…';
  try{
   const res=await fetch('/admin/traffic?sources=7',{cache:'no-store',signal:AbortSignal.timeout(10000)});
   if(!res.ok)throw Error('Atribuição indisponível. Tente atualizar.');
   const data=await res.json();
   grid.replaceChildren();
   if(data.status!=='available'){
    status.textContent=data.status==='migration_pending'?'Atribuição ainda não instalada neste banco. Total histórico: '+fmt.format(data.total)+' cliques.':
     'Atribuição indisponível. Nenhum canal foi contabilizado como zero.';
    return;
   }
   status.textContent=fmt.format(data.attributed)+' atribuídos de '+fmt.format(data.total)+' cliques · '+fmt.format(data.unattributed)+' sem origem histórica · '+date.format(data.updatedAt);
   const names=new Map(data.products.map(p=>[p.id,p.name]));
   for(const src of trafficSources){
    const channel=data.channels.find(x=>x.src===src);
    if(!channel)continue;
    const card=element('article','');card.className='traffic-source-card';
    card.append(element('h3',trafficLabels[src]),element('strong',fmt.format(channel.clicks)));
    const list=element('ol','');
    for(const item of channel.topProducts){
     list.append(element('li',(names.get(item.id)||'Produto removido · '+item.id)+' · '+fmt.format(item.clicks)));
    }
    card.append(list.childElementCount?list:element('p','Sem cliques atribuídos'));
    grid.append(card);
   }
  }catch{grid.replaceChildren();status.textContent='Não foi possível consultar as origens. Tente atualizar.';}
  finally{busy=false;loaded=true;btn.disabled=false;}
 }
 btn.addEventListener('click',refresh);
 // Query the 7-day window only when viewed or manually refreshed; do not rescan it every 15 seconds.
 const observer=new IntersectionObserver(entries=>{if(!loaded&&entries.some(e=>e.isIntersecting))refresh();});
 observer.observe(panel);
}
