const $=id=>document.getElementById(id);
const statuses={ready:'Evidência registrada. Pode ser enviada à revisão.',awaiting_review:'Aguarda sua revisão.',applied:'Campanha planejada após revisão.',rejected:'Versão recusada. Uma evidência nova pode gerar outra proposta.',archived:'Versão arquivada.',needs_evidence:'Ainda não há evidência editorial registrada.'};
function el(tag,text){
 const n=document.createElement(tag);if(text)n.textContent=text;return n;
}
function sourceLink(title,href){
 const url=URL.parse(href||'');if(url?.protocol!=='https:'||url.username||url.password)return null;
 const a=el('a',title);a.href=url.href;a.target='_blank';a.rel='noopener noreferrer';return a;
}
let products=[],busy=false;
const picker=$('organic-product'), state=$('organic-state'), evidence=$('organic-evidence'), button=$('organic-queue');
const review=$('organic-review'),feedback=$('organic-feedback');
async function request(payload){
 const response=await fetch('/admin/editorial-data',payload?{method:'POST',headers:{'Content-Type':'application/json'},cache:'no-store',body:JSON.stringify(payload)}:{cache:'no-store'});
 const result=await response.json();
 if(!response.ok)throw Error(result.error||'Editorial indisponível.');
 return result;
}
function display(){
 const p=products.find(row=>row.id===picker.value);
 state.textContent=statuses[p?.status]||'Selecione um produto da vitrine.';
 button.disabled=busy||p?.status!=='ready';
 review.hidden=!p?.proposalId;
 if(p?.proposalId)review.href='/admin/revisoes?'+(p.status==='awaiting_review'?'':'view=history&')+'id='+encodeURIComponent(p.proposalId)+'#propostas';
 evidence.replaceChildren();
 if(p?.brief){
  const b=p.brief;
  evidence.append(el('p',b.variant),el('p',b.facts),el('p','Indicação: '+b.fits),el('p','Ressalva: '+b.caution),
    el('p','Comissão: não confirmada nesta etapa.'));
  const links=el('ul');
  for(const source of b.sources){const a=sourceLink(source.title,source.url);if(a){const li=el('li');li.append(a);links.append(li);}}
  evidence.append(links);
 }
}
async function load(preferred){
 const result=await request();
 products=result.products||[];
 picker.replaceChildren(...products.map(x=>{const o=el('option',x.name);o.value=x.id;return o;}));
 picker.value=preferred&&products.some(x=>x.id===preferred)?preferred:(products.find(x=>x.id==='lattafa-asad')||products[0])?.id||'';
 picker.disabled=!products.length;display();
}
async function stage(data){
 if(busy)return false;
 busy=true;display();
 try{
  const result=await request(data);
  await load(data.productId);
  feedback.textContent=result.created?'Proposta na fila de revisão. Nada foi divulgado.':'A versão já está na fila ou no histórico.';
  return true;
 }catch(e){feedback.textContent=e.message;return false;}
 finally{busy=false;display();}
}
picker.onchange=display;
button.onclick=()=>stage({action:'queue',productId:picker.value});
$('organic-form').onsubmit=async event=>{
 event.preventDefault();const form=event.currentTarget,submit=form.querySelector('button');
 const {sourceTitle,sourceUrl,attested,...values}=Object.fromEntries(new FormData(form));
 submit.disabled=true;
 try{
  if(await stage({action:'register',productId:picker.value,sources:[{title:sourceTitle,url:sourceUrl}],attested:attested==='on',...values})){
   form.reset();$('organic-registration').open=false;
  }
 }finally{submit.disabled=false;}
};
$('organic-lookup').onsubmit=async event=>{
 event.preventDefault();const form=event.currentTarget,submit=form.querySelector('button'),out=$('organic-lookup-status');
 submit.disabled=true;out.textContent='Buscando ficha pública…';
 try{
  const data=await request({action:'lookup',code:$('organic-code').value.trim()});
  if(data.status==='candidate'){
   out.textContent=[data.name,data.brand,data.quantity].filter(Boolean).join(' · ')+'. Confira antes de usar. ';
   const a=sourceLink('Abrir ficha no Open Beauty Facts',data.url);if(a)out.append(a);
  }else out.textContent=data.status==='missing'?'Não encontrei ficha para esse código. Isso não significa que o produto não existe.':'Base temporariamente indisponível. Tente mais tarde ou consulte o fabricante.';
 }catch(e){out.textContent=e.message;}finally{submit.disabled=false;}
};
load().catch(e=>{state.textContent=e.message;});
