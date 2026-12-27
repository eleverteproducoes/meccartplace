const root=document.getElementById('council-actions-list');
const progress=document.getElementById('council-actions-status');let focusedProduct=false;
const title={ educational:'Conteúdo educativo',price_claim:'Alegação de preço',paid:'Anúncio pago' };
const destinations={educational:['/admin/criativos','Abrir Estúdio da Maya'],price_claim:['/admin/ofertas#fontes-alternativas','Conferir fontes'],paid:['/admin/marketing#conciliacao','Abrir conciliação']};
const mk=(tag, text, cls='')=>Object.assign(document.createElement(tag),{textContent:text,className:cls});
async function load(){
  try{
    const res=await fetch('/admin/council-action-data',{cache:'no-store'});
    if(!res.ok)throw new Error();
    const data=await res.json();
    root.replaceChildren();
    for(const item of data.items){
      const section=mk('article','','card panel'),list=mk('ul','');section.dataset.approvalProduct=String(item.productId||'');
      section.append(mk('h3',item.productName));
      for(const a of item.actions){
        const li=mk('li',''), hold=a.status==='hold';
        li.append(mk('strong',(title[a.kind]||'Ação')+' · '+(hold?'Segurar':'Levar à revisão')+': '),document.createTextNode(a.reason+' '));
        if(destinations[a.kind]){
          const [url,label]=destinations[a.kind], link=mk('a',label);link.href=url;li.append(link);
        }
        list.append(li);
      }
      section.append(list);root.append(section);
    }
    const requested=new URLSearchParams(location.search).get('produto');if(requested&&!focusedProduct){focusedProduct=true;const match=[...root.children].find(n=>n.dataset.approvalProduct===requested);if(match){match.tabIndex=-1;match.focus({preventScroll:true});match.scrollIntoView({block:'center'})}}
    progress.textContent=data.items.length
      ? `${data.items.length} produtos com decisão sugerida. Nada foi aprovado nem publicado.`
      : 'Nenhum produto visível para revisar.';
  }catch{progress.textContent='Não foi possível consultar as decisões agora.';}
}
document.getElementById('council-actions-refresh').addEventListener('click',load);
load();
