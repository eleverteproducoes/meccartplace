(() => {
 const list=document.getElementById('operator-queue');
 const refresh=document.getElementById('operator-refresh');
 const status=document.getElementById('operator-status');
 const date=new Intl.DateTimeFormat('pt-BR',{dateStyle:'short',timeStyle:'short',timeZone:'America/Sao_Paulo'});
 const kinds={update_image:'Foto principal',add_gallery_images:'Galeria',create_product:'Novo produto',campaign_draft:'Campanha',social_reply:'Resposta social',social_creative:'Story e Reel'};
 function node(tag,text,cls){
  const e=document.createElement(tag);
  if(text!==undefined)e.textContent=text;
  if(cls)e.className=cls;
  return e;
 }
 const param=(name,value)=>'?'+new URLSearchParams({[name]:value});
 function age(now,since){
  if(!since||since>now)return 'Idade indisponível';
  const h=Math.floor((now-since)/3600000);
  if(h>=24)return 'Criada há '+Math.floor(h/24)+' d';
  return h?'Criada há '+h+' h':'Criada há menos de 1 h';
 }
 const groups=[
  {key:'offers',title:'Ofertas a conferir',href:'/admin/ofertas',action:'Conferir oferta',
   row:item=>[item.name,item.reason+(item.clicks===null?'':' · '+item.clicks+' cliques em 7 dias'),
    '/admin/ofertas'+param('product',item.id)]},
  {key:'reviews',title:'Propostas aguardando aprovação',href:'/admin/revisoes#propostas',action:'Abrir proposta',
   row:(item,now)=>[item.title,kinds[item.kind]+' · '+age(now,item.created_at),
    '/admin/revisoes'+param('id',item.id)+'#propostas']},
  {key:'agents',title:'Falhas dos agentes',href:'/admin/equipe#especialistas',action:'Inspecionar agente',
   row:item=>[item.name,(item.status==='blocked'?'Bloqueado':'Falha')+
     (item.last_summary?' · '+item.last_summary:'')+(item.last_run?' · '+date.format(item.last_run):''),
    '/admin/equipe'+param('agent',item.id)+'#especialistas']},
 ];
 function render(data){
  list.replaceChildren(...groups.map(group=>{
   const value=data[group.key];
   const card=node('section',undefined,'operator-card');
   const title=node('h3',group.title);
   card.append(title);
   if(!value)card.append(node('p','Consulta indisponível.','hint'));
   else if(!value.total)card.append(node('p','Nenhuma pendência neste bloco.','hint'));
   else{
    card.append(node('small',value.total+' no total'+(value.total>value.items.length?' · mostrando '+value.items.length:''),'hint'));
    const rows=node('ul');
    for(const item of value.items){
     const [name,detail,href]=group.row(item,data.now);
     const row=node('li'),link=node('a',group.action,'btn btn-sm btn-outline-secondary');
     link.href=href;link.setAttribute('aria-label',group.action+': '+name);
     row.append(node('strong',name),node('p',detail,'hint'),link);
     rows.append(row);
    }
    card.append(rows);
   }
   const all=node('a','Abrir módulo →','operator-more');
   all.href=group.href;all.setAttribute('aria-label','Abrir módulo: '+group.title);
   card.append(all);
   return card;
  }));
 }
 async function load(){
  refresh.disabled=true;
  status.textContent='Consultando pendências…';
  try{
   const response=await fetch('/admin/operator-data',{cache:'no-store',headers:{Accept:'application/json'},signal:AbortSignal.timeout(15000)});
   if(!response.ok)throw Error();
   const data=await response.json();
   render(data);status.textContent='Atualizada em '+date.format(data.now)+'.';
  }catch{
   status.textContent='Não foi possível atualizar a fila.'+(list.children.length?' Exibindo a última consulta.':'');
  }finally{refresh.disabled=false;}
 }
 refresh.addEventListener('click',load);
 load();
})();
