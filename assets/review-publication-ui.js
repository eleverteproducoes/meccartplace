import { publicationHref,reviewHref,reviewKey,fixLabel } from './editorial-paths.js';
const publication=document.getElementById('decisoes-publicacao');
if(publication){
 const focus=reviewKey(new URLSearchParams(location.search).get('revisao'));
 const $=id=>document.getElementById(id);
 const elements=(tag,text='',className='')=>{const e=document.createElement(tag);e.textContent=text;if(className)e.className=className;return e;};
 const names={ready:'Liberadas',hold:'Com pendência',review:'Em revisão',closed:'Não liberadas',recorded:'Envios registrados'};
 const kind={organic_editorial:'Legenda editorial',social_creative:'Story e Reel',campaign_draft:'Campanha de oferta'};
 const states=Object.keys(names);
 const controls=$('pub-decisions-filters'), list=$('pub-decisions-list'), status=$('pub-decisions-status'), refresh=$('pub-decisions-refresh');
 const context=$('pub-focused-version');
 const feed=$('pub-feed-preview');
 if(feed&&focus)feed.href='/admin/previews-redes?'+new URLSearchParams({revisao:focus});
 const meta=$('pub-meta-check'), metaStatus=$('pub-meta-status'), autoStatus=$('pub-auto-status');
 const metaResult=new URLSearchParams(location.search).get('meta');
 const metaResultText={app:'A conexão de publicação da Meta ainda não está configurada no Preview.',
  'not-granted':'A Meta não concluiu o consentimento. A conexão anterior foi preservada.',
  'missing-scope':'O login não retornou a permissão de publicar. A conexão anterior foi preservada.',
  'missing-profile':'A permissão foi concedida, mas @meccartplace não veio entre os perfis autorizados. A conexão anterior foi preservada.',
  'declined':'A Meta registrou a permissão como recusada. A conexão anterior foi preservada.',
  'expired-scope':'A permissão retornou expirada. A conexão anterior foi preservada.',
  'unavailable':'A Meta não confirmou as permissões do novo login. A conexão anterior foi preservada.',
  granted:'Permissão verificada para @meccartplace. A publicação só acontece com seu clique no cartão final.'};
 if(metaStatus&&Object.hasOwn(metaResultText,metaResult))metaStatus.textContent=metaResultText[metaResult];
 if(meta)meta.onclick=async()=>{
  meta.disabled=true;metaStatus.textContent='Consultando permissão na Meta…';
  try{
   const response=await fetch('/admin/instagram-publication-permission',{cache:'no-store'});
   const data=await response.json();
   metaStatus.textContent=data.message||'Não foi possível verificar a permissão.';
  }catch{metaStatus.textContent='Não foi possível verificar a permissão.';}
  finally{meta.disabled=false;}
 };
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
   if(row.state==='ready'){
    const copy=elements('button','Copiar legenda e link','btn btn-primary');copy.type='button';copy.dataset.intent='ready';
    const record=elements('button','Registrar envio manual','btn btn-outline-secondary');record.type='button';record.dataset.intent='decision';
    const fallback=elements('textarea','','form-control');fallback.readOnly=true;fallback.hidden=true;fallback.setAttribute('aria-label','Legenda e link conferidos');
    const run=async(action)=>{
     if(busy)return;
     if(action==='record'&&!window.confirm('Você já divulgou esta versão aprovada?'))return;
     busy=true;copy.disabled=record.disabled=true;fallback.hidden=true;fallback.value='';
     let update=false;
     try{
      const result=await request(action,row);
      if(action==='record'){status.textContent='Envio manual registrado.';update=true;}
      else{
       const content=[result.caption,result.url].filter(Boolean).join('\n\n');
       try{await navigator.clipboard.writeText(content);status.textContent='Legenda e link conferido copiados.';}
       catch{fallback.value=content;fallback.hidden=false;fallback.select();status.textContent='Selecione e copie a legenda com o link.';}
      }
     }catch(error){status.textContent=error.message;update=true;}
     finally{busy=false;copy.disabled=record.disabled=false;if(update)await load(true);}
    };
    copy.onclick=()=>run('prepare');record.onclick=()=>run('record');
    actions.append(copy);extras.append(record);
    if(row.kind!=='social_creative'&&!row.autoVisible){
     const approve=elements('button','Aprovar para vitrine Preview','btn btn-outline-primary');approve.type='button';
     approve.onclick=async()=>{
      if(busy)return;busy=true;approve.disabled=copy.disabled=record.disabled=true;
      try{
       const packet=await request('prepare',row);
       if(!window.confirm('Publicar automaticamente na vitrine Preview quando as conferências e o ritmo permitirem?\n\nLink conferido: '+packet.url))return;
       const response=await fetch('/admin/review-publication',{method:'POST',cache:'no-store',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({action:'approve_vitrine',id:row.id,version:row.version,url:packet.url,confirmed:true})});
       const result=await response.json();
       if(!response.ok)throw Error(result.error||'A versão mudou.');
       status.textContent=result.published?'Publicada na vitrine Preview.':'Aguardando conferências e limite de campanha. Nada saiu no Instagram.';
      }catch(error){status.textContent=error.message;}
      finally{busy=false;approve.disabled=copy.disabled=record.disabled=false;await load(true);}
     };
     actions.append(approve);
    }
    item.append(fallback);
   }else if(row.fix){
    const label=fixLabel(row.fix,location.origin);
    if(label)actions.append(href(label,row.fix,'btn btn-primary'));
   }
   if(row.review){
    const label=row.state==='review'?'Abrir esta proposta em Revisões':row.state==='ready'&&row.kind==='social_creative'?
      'Ver versão aprovada e baixar material':'Ver decisão desta versão';
    const primary=!actions.children.length;
    (primary?actions:extras).append(href(label,reviewHref(row.id,{fromPublication:true}),primary?'btn btn-primary':undefined));
   }
   if(row.review&&!['closed','recorded'].includes(row.state)){
    const params=new URLSearchParams({revisao:row.id,versao:row.version});
    actions.append(href('Ver nas redes','/admin/previews-redes?'+params));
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
    :[elements('li','Nenhuma nova aprovação entrou no teste.')]));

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
