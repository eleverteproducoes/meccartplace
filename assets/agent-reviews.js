import { creativeReview } from './social-creative.js';
const status=document.getElementById('review-status');
const items=document.getElementById('review-items');
const alerts=document.getElementById('review-alerts');
const requested=new URLSearchParams(location.search).get('id');
const clock=new Intl.DateTimeFormat('pt-BR',{dateStyle:'short',timeStyle:'short',timeZone:'America/Sao_Paulo'});
let focusPending=Boolean(requested);
const labels={update_image:'Foto principal',add_gallery_images:'Galeria',create_product:'Novo produto',
  campaign_draft:'Rascunho de campanha',social_reply:'Resposta de Instagram',social_creative:'Story e Reel da Maya'};

function element(tag,text){
  const node=document.createElement(tag);
  node.textContent=text;
  return node;
}

function render(item){
  const section=document.createElement('section');
  section.className='panel review-entry';
  section.tabIndex=-1;
  section.dataset.focused=String(item.id===requested);
  section.append(element('h3',item.title),element('p',labels[item.kind]+' · '+item.detail));
  if(item.created_at>0)section.append(element('small','Proposta de '+clock.format(item.created_at)));
  if(item.executive_rationale)section.append(element('p','Parecer do CEO: '+item.executive_rationale));
  const p=item.payload;
  if(item.kind==='social_creative'){
    section.append(creativeReview(item));
    if(item.status==='reviewed')return section;
  }
  const lines=item.kind==='social_creative'?[]:[p.productId,p.product?.name,p.product?.description,p.link||p.sourceLink||p.product?.link,
    p.imageUrl||p.product?.image,...(p.imageUrls||[]),p.caption,p.comment,p.reply].filter(Boolean);
  for(const line of lines)section.append(element('p',line));
  if(item.kind==='social_reply'){
    try{
      const url=new URL(p.url);
      if(['https://www.instagram.com','https://instagram.com'].includes(url.origin)){
        const link=element('a','Abrir publicação no Instagram');
        link.href=url.origin+url.pathname;
        link.target='_blank';
        link.rel='noopener noreferrer';
        section.append(link);
      }
    }catch{}
    if(item.status==='reviewed')return section;
  }
  const actions=document.createElement('div');
  actions.className='actions';
  for(const approve of [true,false]){
    const button=element('button',approve?'Aprovar':'Recusar');
    button.type='button';
    button.className=approve?'btn btn-primary':'btn btn-outline-secondary';
    button.onclick=async()=>{
      const buttons=actions.querySelectorAll('button');
      buttons.forEach(el=>{el.disabled=true});
      try{
        const response=await fetch('/admin/review-data',{method:'POST',headers:{'Content-Type':'application/json'},
          body:JSON.stringify({id:item.id,approve})});
        const result=await response.json();
        if(!response.ok)throw Error(result.error);
        await load(approve?'Aprovação registrada.':'Recusa registrada.');
      }catch(error){
        status.textContent=error.message||'Falha na revisão.';
        buttons.forEach(el=>{el.disabled=false});
      }
    };
    actions.append(button);
  }
  section.append(actions);
  return section;
}

async function load(message){
  try{
    const response=await fetch('/admin/review-data'+(requested?'?id='+encodeURIComponent(requested):''),{cache:'no-store'});
    if(!response.ok)throw Error('Fila de revisão indisponível.');
    const data=await response.json();
    alerts.replaceChildren(...(data.alerts.length?data.alerts.map(agent=>
      element('li',agent.name+' · '+(agent.status==='blocked'?'Execução bloqueada':'Falha na execução'))):
      [element('li','Nenhuma falha urgente no momento.')]));
    items.replaceChildren(...data.items.map(render));
    if(focusPending){
      focusPending=false;
      const target=items.querySelector('[data-focused=true]');
      if(target){target.focus({preventScroll:true});target.scrollIntoView({block:'start'});}
      else if(!message)message='A proposta solicitada saiu da fila de revisão.';
    }
    status.textContent=message||(data.items.length?'Selecione uma decisão para cada proposta pendente.':'Nenhuma proposta pendente.');
  }catch(error){status.textContent=error.message;}
}
load();
