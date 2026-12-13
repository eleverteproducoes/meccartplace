export function commercialReport({entries,campaigns,products,metrics,month},dimension){
 const campaignMap=new Map(campaigns.map(c=>[c.id,c]));
 const productMap=new Map(products.map(p=>[p.id,p.name]));
 const groups=new Map();
 const traffic=dimension!=='partner' && Array.isArray(metrics);
 function row(key){
   if(!groups.has(key)){
     const c=campaignMap.get(key);
     const label=!key?'Sem atribuição':dimension==='campaign'?(c?.name||'Campanha removida')+' · '+key.slice(-6)
       :dimension==='product'?(productMap.get(key)||'Produto removido · '+key.slice(-6)):key;
     groups.set(key,{key,label,received:0,paid:0,net:0,clicks:traffic&&key?0:null});
   }
   return groups.get(key);
 }
 if(traffic)for(const m of metrics){
   const c=campaignMap.get(m.campaign);
   if(!c||m.event==='view'||(c.target!=='catalog'&&m.event!==c.target))continue;
   row(dimension==='product'?m.event:c.id).clicks+=m.clicks;
 }
 for(const e of entries){
   if(!e.cash_date?.startsWith(month+'-')||!['received','paid'].includes(e.status))continue;
   const campaign=campaignMap.get(e.campaign_id);
   const key=dimension==='partner'?(e.kind==='commission'?e.category:e.expense_partner)
      :dimension==='campaign'?campaign?.id:campaign?.target==='catalog'?null:campaign?.target;
   const r=row(key||null);
   r[e.status]+=e.amount;
   r.net=r.received-r.paid;
 }
 const rows=[...groups.values()].sort((a,b)=>Number(!a.key)-Number(!b.key)||b.net-a.net||b.received-a.received||b.clicks-a.clicks||a.label.localeCompare(b.label,'pt-BR'));
 for(const r of rows){
   r.epc=r.clicks?Math.round(r.received/r.clicks):null;
   r.margin=r.received?100*r.net/r.received:null;
 }
 return {rows,unassigned:groups.get(null),traffic};
}
