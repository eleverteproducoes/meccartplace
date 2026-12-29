import { channelHref,publicationHref,reviewHref,reviewKey,fixLabel } from './editorial-paths.js';
const publication=document.getElementById('decisoes-publicacao');
if(publication){
 const preview=location.origin==='https://feature-control-theme.meccartplace.pages.dev';
 const focus=reviewKey(new URLSearchParams(location.search).get('revisao'));
 const $=id=>document.getElementById(id);
 const elements=(tag,text='',className='')=>{const e=document.createElement(tag);e.textContent=text;if(className)e.className=className;return e;};
 const names={ready:'Liberadas',hold:'Com pendência',review:'Em revisão',closed:'Não liberadas',recorded:'Envios registrados'};
 const kind={organic_editorial:'Legenda editorial',social_creative:'Story e Reel',campaign_draft:'Campanha de oferta'};
 const states=Object.keys(names);
 const controls=$('pub-decisions-filters'), list=$('pub-decisions-list'), status=$('pub-decisions-status'), refresh=$('pub-decisions-refresh');
 const context=$('pub-focused-version');
 const autoStatus=$('pub-auto-status');
 let rows=[],loaded=false,busy=false,selection='';
 const href=(text,url,css='btn btn-outline-secondary')=>Object.assign(elements('a',text,css),{href:url});
 async function request(action,row){
  const response=await fetch('/admin/review-publication',{method:'POST',cache:'no-store',headers:{'Content-Type':'application/json',Accept:'application/json'},
   body:JSON.stringify({action,id:row.id,version:row.version,...(action==='record'?{confirmed:true}:{})})});
  const data=await response.json();
  if(!response.ok)throw Error(data.error||'Confira a versão aprovada.');
  return data;
 }
 function render(){
  for(const button of controls.querySelectorAll('button')){
   const k=button.dataset.decision;button.textContent=names[k]+' · '+rows.filter(r=>r.state===k).length;button.setAttribute('aria-pressed',String(selection===k));
  }
  const focused=focus?rows.find(r=>r.id===focus&&r.state!=='recorded')||rows.find(r=>r.id===focus):null;
  const filtered=focus?(focused?[focused]:[]):rows.filter(r=>r.state===selection);
  const show=filtered.slice(0,12);
  list.replaceChildren();
  controls.hidden=Boolean(focus);
  if(context){
   context.hidden=!focus;context.replaceChildren();
   if(focus)context.append(elements('p',focused?'Acompanhando apenas este material.':'O material solicitado não está disponível. Nenhum outro foi selecionado.'),
    href('Ver todos os materiais',publicationHref()));
  }
  if(!show.length&&!focus)list.append(elements('p','Nenhum item nesta etapa.','hint'));
  for(const row of show){
   const item=elements('article','','pub-decision-row');
   const actions=elements('div','','actions');
   const extras=elements('div','','actions');
   item.append(elements('h3',row.title),elements('p',kind[row.kind]+' · '+row.reason,'hint'));
   if(preview&&row.reauthorize){
    const exactHash=row.reviewFingerprint;
    if(reviewKey(row.id)&&/^[a-f0-9]{64}$/.test(exactHash||''))actions.append(href('Rever aprovação da versão exata','/admin/revisoes?'+new URLSearchParams({id:row.id,exata:'1',versao:exactHash,origem:'publicacao'})+'#propostas','btn btn-primary'));
    else item.append(elements('p','A versão exata está indisponível. Atualize a fila.','hint'));
   }else if(row.state==='ready'){
    actions.append(href('Escolher canal de publicação',channelHref(row.id),'btn btn-primary'));
    if(row.kind!=='social_creative'&&!row.autoVisible){
     const approve=elements('button',preview?'Publicar agora na vitrine Preview':'Aprovar para vitrine Preview','btn btn-outline-primary');approve.type='button';
     approve.onclick=async()=>{
      if(busy)return;busy=true;approve.disabled=true;
      try{
       const packet=await request('prepare',row);
       if(!window.confirm((preview?'Publicar esta versão exata agora na vitrine Preview? Não será agendado nem enviado às redes.':'Publicar automaticamente na vitrine Preview quando as conferências e o ritmo permitirem?')+'\n\nLink conferido: '+packet.url))return;
       const response=await fetch('/admin/review-publication',{method:'POST',cache:'no-store',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({action:'approve_vitrine',id:row.id,version:row.version,url:packet.url,confirmed:true})});
       const result=await response.json();
       if(!response.ok)throw Error(result.error||'A versão mudou.');
       status.textContent=result.published?'Publicada na vitrine Preview.':preview?'Publicação não confirmada. Nenhuma publicação automática foi agendada.':'Aguardando conferências e limite de campanha. Nada saiu no Instagram.';
      }catch(error){status.textContent=error.message;}
      finally{busy=false;approve.disabled=false;await load(true);}
     };
     actions.append(approve);
    }
   }else if(row.fix){
    const label=fixLabel(row.fix,location.origin);
    if(label)actions.append(href(label,row.fix,'btn btn-primary'));
   }
   if(row.review&&!(preview&&row.reauthorize)){
    const label=row.state==='review'?'Abrir esta proposta em Revisões':row.state==='ready'&&row.kind==='social_creative'?
      'Ver versão aprovada e baixar material':'Ver decisão desta versão';
    const primary=!actions.children.length;
    (primary?actions:extras).append(href(label,reviewHref(row.id,{fromPublication:true}),primary?'btn btn-primary':undefined));
   }
   if(row.review&&!['closed','recorded'].includes(row.state)&&!(preview&&row.reauthorize)){
    const params=new URLSearchParams({revisao:row.id,versao:row.version});
    actions.append(href('Simular nas redes','/admin/previews-redes?'+params));
   }
   extras.append(href('Ver histórico desta versão',publicationHref(row.id,true)));
   item.append(actions);
   if(extras.children.length){
    const more=elements('details','','route-options');
    more.append(elements('summary','Mais opções deste material'),extras);item.append(more);
   }
   list.append(item);
  }
  if(filtered.length>show.length)list.append(elements('p','Mostrando os 12 itens mais recentes desta etapa. Outros itens continuam em Revisões.','hint'));
 }
 async function load(keepStatus=false){
  if(busy)return;busy=true;refresh.disabled=true;
  if(!keepStatus)status.textContent='Conferindo as decisões…';
  try{
   const response=await fetch('/admin/review-publication',{cache:'no-store',headers:{Accept:'application/json'}}),data=await response.json();
   if(!response.ok)throw Error(data.error||'A fila está indisponível.');
   rows=data.items.map(row=>({...row,autoVisible:data.automatic?.some(entry=>entry.id===row.id&&entry.visible)}));
   if(autoStatus)autoStatus.replaceChildren(...(data.automatic?.length?
    data.automatic.map(entry=>elements('li',entry.title+' · '+(entry.visible?'Visível na vitrine Preview.':entry.reason)))
    :[elements('li',preview?'Nenhuma publicação automática está autorizada.':'Nenhuma nova aprovação entrou no teste.')]));

   selection=focus?(rows.find(r=>r.id===focus)?.state||'ready'):(selection||states.find(k=>rows.some(r=>r.state===k))||'ready');
   controls.hidden=false;loaded=true;render();
   if(!keepStatus)status.textContent=focus&&!rows.some(r=>r.id===focus)?
    'A proposta solicitada não está entre as versões atuais.':
    'A fila segue a última decisão. O registro manual não envia nada à rede.';
  }catch(e){status.textContent=e.message;list.replaceChildren();controls.hidden=true;loaded=false;}
  finally{busy=false;refresh.disabled=false;}
 }
 controls.onclick=e=>{const key=e.target.closest('button')?.dataset.decision;if(loaded&&!busy&&states.includes(key)){selection=key;render();}};
 refresh.onclick=()=>load();
 document.addEventListener('admin-workspace-change',e=>{if(e.detail==='decisoes-publicacao')load();});
 window.addEventListener('focus',()=>{if(!publication.hasAttribute('data-workspace-inactive'))load();});
 if(!location.hash||location.hash==='#decisoes-publicacao')load();
}
