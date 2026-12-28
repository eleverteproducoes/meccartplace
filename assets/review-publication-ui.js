import { pilotReel } from './maya-pilot-kit.js';
import { pilotPlayer } from './maya-pilot-player.js';
import { evidencePanel, publicationEvidence } from './routine-evidence.js';
import { channelHref,publicationHref,reviewHref,reviewKey,fixLabel } from './editorial-paths.js';
const publication=document.getElementById('decisoes-publicacao');
if(publication){
 const focus=reviewKey(new URLSearchParams(location.search).get('revisao'));
 const $=id=>document.getElementById(id);
 const elements=(tag,text='',className='')=>{const e=document.createElement(tag);e.textContent=text;if(className)e.className=className;return e;};
 const names={ready:'Liberadas',hold:'Com pendência',review:'Em revisão',closed:'Não liberadas',recorded:'Envios registrados'};
 const kind={organic_editorial:'Legenda editorial',social_creative:'Story e Reel',campaign_draft:'Campanha de oferta'};
 const states=Object.keys(names), actionable=['hold','review','ready'];
 const labels={ready:'Pronto',hold:'Bloqueado',review:'Em revisão',closed:'Não liberado',recorded:'Registrado'};
 const tones={ready:'ready',hold:'blocked',review:'pending',closed:'blocked',recorded:'waiting'};

 const controls=$('pub-decisions-filters'), list=$('pub-decisions-list'), status=$('pub-decisions-status'), refresh=$('pub-decisions-refresh');
 const context=$('pub-focused-version');
 const autoStatus=$('pub-auto-status');
 let rows=[],loaded=false,busy=false,selection='';
 const href=(text,url,css='btn btn-outline-secondary')=>Object.assign(elements('a',text,css),{href:url});
 async function request(action,row,channel){
  const response=await fetch('/admin/review-publication',{method:'POST',cache:'no-store',headers:{'Content-Type':'application/json',Accept:'application/json'},
   body:JSON.stringify({action,id:row.id,version:row.version,...(channel?{channel}:{}),...(action==='record'?{confirmed:true}:{})})});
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
  if(!show.length&&!focus){
   const clear=!rows.some(row=>actionable.includes(row.state));
   const empty=elements('p',clear?'✓ Sem pendências':'Nenhum item nesta etapa.','clean-status-line');
   empty.dataset.cleanTone=clear?'ready':'waiting';list.append(empty);
  }
  for(const row of show){
   const item=elements('article','','pub-decision-row clean-card');
   const actions=elements('div','','actions clean-card-actions');
   const extras=elements('div','','actions');
   const top=elements('div','','clean-card-top');
   const badge=elements('span',labels[row.state]||'Aguardando','clean-badge');
   badge.dataset.cleanTone=tones[row.state]||'waiting';
   top.append(elements('span',kind[row.kind]||'Material'),badge);
   item.append(top,elements('h3',row.title,'clean-card-value'),evidencePanel(publicationEvidence(row)));
   if(row.state==='ready'){
    const copy=elements('button','Copiar disparo WhatsApp','btn btn-outline-primary routine-mobile-only');
    const help=elements('p','','hint routine-copy-status routine-mobile-only');
    const manual=elements('textarea','','form-control routine-copy-text routine-mobile-only');
    copy.type='button'; help.setAttribute('role','status');manual.setAttribute('aria-label','Mensagem de WhatsApp para copiar');
    manual.readOnly=true;manual.hidden=true;
    copy.onclick=async()=>{
      if(busy)return;
      busy=true;copy.disabled=true;manual.hidden=true;help.textContent='Conferindo a versão aprovada…';
      try{
        const data=await request('prepare',row,'whatsapp');
        const link=URL.parse(data.url||'');
        if(!data.caption||link?.protocol!=='https:')throw Error('A versão não retornou legenda e link válidos para WhatsApp.');
        const text=data.caption.includes(link.href)?data.caption:data.caption+'\n\n'+link.href;
        try{
          await navigator.clipboard.writeText(text);
          help.textContent='Legenda e link copiados. Nenhuma mensagem foi enviada.';
        }catch{
          manual.value=text;manual.hidden=false;manual.focus();manual.select();
          help.textContent='Selecione e copie a mensagem. Nenhuma mensagem foi enviada.';
        }
      }catch(error){help.textContent=error.message||'Não foi possível conferir esta versão.';}
      finally{busy=false;copy.disabled=false;}
    };
    extras.append(copy);
    item.dataset.routinePublication='';
    extras.append(help,manual);
    if(row.kit===pilotReel.version){
     const open=elements('button','Abrir pacote aprovado','btn btn-primary');
     open.type='button';
     const kit=elements('div'),notice=elements('p','','hint');
     notice.setAttribute('role','status');
     open.onclick=async()=>{
      if(busy)return;
      busy=true;open.disabled=true;kit.replaceChildren();notice.textContent='Conferindo a versão e o link…';
      try{
       const packet=await request('prepare',row);
       if(packet.kit!==pilotReel.version||!packet.caption||URL.parse(packet.url)?.protocol!=='https:')throw Error('Pacote ou link não confirmado.');
       const caption=elements('textarea','','form-control');
       caption.value=packet.caption+'\n\n'+packet.url;caption.rows=6;caption.readOnly=true;
       caption.setAttribute('aria-label','Legenda e link conferidos');
       kit.append(pilotPlayer(),caption);
       notice.textContent='Pacote conferido. Baixar ou copiar não confirma publicação.';
      }catch(err){notice.textContent=err.message;}
      finally{busy=false;open.disabled=false;}
     };
     actions.append(open,notice,kit);
     extras.append(href('Escolher canal de publicação',channelHref(row.id)));
    }else actions.append(href('Escolher canal de publicação',channelHref(row.id),'btn btn-primary'));
    if(row.kind!=='social_creative'&&!row.autoVisible){
     const approve=elements('button','Aprovar para vitrine Preview','btn btn-outline-primary');approve.type='button';
     approve.onclick=async()=>{
      if(busy)return;busy=true;approve.disabled=true;
      try{
       const packet=await request('prepare',row);
       if(!window.confirm('Publicar automaticamente na vitrine Preview quando as conferências e o ritmo permitirem?\n\nLink conferido: '+packet.url))return;
       const response=await fetch('/admin/review-publication',{method:'POST',cache:'no-store',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({action:'approve_vitrine',id:row.id,version:row.version,url:packet.url,confirmed:true})});
       const result=await response.json();
       if(!response.ok)throw Error(result.error||'A versão mudou.');
       status.textContent=result.published?'Publicada na vitrine Preview.':'Aguardando conferências e limite de campanha. Nada saiu no Instagram.';
      }catch(error){status.textContent=error.message;}
      finally{busy=false;approve.disabled=false;await load(true);}
     };
     extras.append(approve);
    }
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
    extras.append(href('Simular nas redes','/admin/previews-redes?'+params));
   }
   extras.append(href('Ver histórico desta versão',publicationHref(row.id,true)));
   item.append(actions);
   if(extras.children.length){
    const more=elements('details','','route-options clean-card-details');
    more.append(elements('summary','Mais opções deste material'));
    if(row.reason)more.append(elements('p',row.reason,'hint'));
    more.append(extras);actions.append(more);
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

   selection=focus?(rows.find(r=>r.id===focus)?.state||'ready'):(selection||actionable.find(k=>rows.some(r=>r.state===k))||'ready');
   controls.hidden=false;loaded=true;render();
   if(!keepStatus)status.textContent=focus&&!rows.some(r=>r.id===focus)?
    'A proposta solicitada não está entre as versões atuais.':
    '';
  }catch(e){status.textContent=e.message;list.replaceChildren();controls.hidden=true;loaded=false;}
  finally{busy=false;refresh.disabled=false;}
 }
 controls.onclick=e=>{const key=e.target.closest('button')?.dataset.decision;if(loaded&&!busy&&states.includes(key)){selection=key;render();}};
 refresh.onclick=()=>load();
 document.addEventListener('admin-workspace-change',e=>{if(e.detail==='decisoes-publicacao')load();});
 window.addEventListener('focus',()=>{if(!publication.hasAttribute('data-workspace-inactive'))load();});
 if(!location.hash||location.hash==='#decisoes-publicacao')load();
}
