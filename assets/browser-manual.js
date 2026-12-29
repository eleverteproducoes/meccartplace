const preview=location.origin==='https://feature-control-theme.meccartplace.pages.dev';
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const labels={pending:'Cotação pendente',approved:'Aprovada',rejected:'Recusada',unavailable:'Indisponível',unconfirmed:'Não confirmado'};
const fmt=new Intl.DateTimeFormat('pt-BR',{dateStyle:'short',timeStyle:'short',timeZone:'America/Sao_Paulo'});
const option=(v,name,selected)=>'<option value="'+v+'"'+(v===selected?' selected':'')+'>'+name+'</option>';
const reviewHref=id=>'/admin/aprovacoes?aba=erp&decisao='+encodeURIComponent(id)+'#erp-decisions-tab';
const reviewLink=id=>'<a class="btn btn-primary bm-review" href="'+esc(reviewHref(id))+'">'+(preview?'Abrir revisão da cotação ↗':'Revisar e aprovar esta cotação ↗')+'</a>';
for(const root of document.querySelectorAll('[data-browser-manual]')){
 const status=root.querySelector('[data-bm-status]'),grid=root.querySelector('[data-bm-products]'),refresh=root.querySelector('[data-bm-refresh]');
 let busy=false,revision=null,fresh=false;const deferred=new Set();
 function renderSkip(card,id){
  const skip=deferred.has(id),body=card.querySelector('.bm-body');
  body.hidden=skip;card.querySelector('.bm-skip').textContent=skip?'Retomar conferência':'Pular / adiar';
  card.querySelector('.bm-skip').setAttribute('aria-expanded',String(!skip));
 }
 async function load(){
  if(busy)return;busy=true;if(preview){fresh=false;for(const b of grid.querySelectorAll('.bm-submit'))b.disabled=true;}refresh.disabled=true;
  try{
   const response=await fetch('/admin/browser-manual',{cache:'no-store',headers:{Accept:'application/json'}}),data=await response.json();
   if(!response.ok)throw Error(data.error||'Falha na consulta.');
   if(!data.ready){status.textContent=preview?'Conferência protegida indisponível: verifique as migrations 004 e 013 (travas de vínculo). Nenhuma conferência pode ser registrada.':'Migration 004 pendente. Nenhuma conferência pode ser registrada.';grid.replaceChildren();return;}
   revision=data.revision;if(preview)fresh=true;status.textContent=data.products.length+' produto(s) ativos · sem aprovação automática.';
   grid.innerHTML=data.products.map(p=>{
    const last=p.last;const hint=last?esc(labels[last.status]||last.status)+' · '+esc(fmt.format(last.at)):'Sem conferência manual';
    const pendingLink=last?.reviewable===true&&typeof last.id==='string'?reviewLink(last.id):'';
    const blocked=p.blockedReason||'Cadastro sem anúncio exato validado. Confira o vínculo antes de registrar.';
    const attrs=' data-product="'+esc(p.id)+'" data-link="'+esc(p.link)+'" data-revision="'+esc(data.revision)+'"'+(preview?' data-link-observation="'+esc(p.linkObservation||'')+'"':'');
    const priceForm=p.listing?'<form data-bm-form'+attrs+'><div class="bm-row"><label>Preço (R$)<input class="form-control" name="price" inputmode="decimal" autocomplete="off" placeholder="0,00" required maxlength="12"></label><label>Condição<select name="condition" class="form-select">'+option('regular','Regular',p.condition)+option('pix','Pix',p.condition)+'</select></label></div><label>Disponibilidade<select name="availability" class="form-select">'+option('available','Disponível',p.availability)+option('unavailable','Indisponível',p.availability)+option('unconfirmed','Não confirmado',p.availability)+'</select></label><label>URL do anúncio conferido<input class="form-control" type="url" name="listingUrl" value="'+esc(p.listing)+'" required maxlength="1200" autocomplete="off"></label><details><summary>Vendedor, variante e evidência (opcionais)</summary><label>Vendedor<input class="form-control" name="seller" value="'+esc(p.seller)+'" maxlength="100"></label><label>Variante<input class="form-control" name="variant" value="'+esc(p.variant)+'" maxlength="100"></label><label>Referência da evidência<input class="form-control" name="evidence" maxlength="240" placeholder="Sem dados pessoais"></label></details><label class="bm-confirm"><input type="checkbox" name="confirmed" required> Conferi a identidade, condição e disponibilidade deste anúncio, sem cupom.</label><p class="hint bm-condition-note" role="status"></p><button class="btn btn-primary bm-submit" type="submit">Registrar cotação pendente</button><p class="bm-result" role="status"></p><div class="bm-next"></div></form>':'<p class="hint" role="status">'+esc(blocked)+'</p><details><summary>Conferir vínculo</summary><form data-bm-link'+attrs+'><p class="hint">Depois de abrir o link afiliado, cole a URL direta do anúncio exato. Esta operação somente registra o vínculo; não cotação ou aprovação.</p><label>URL direta do anúncio<input class="form-control" type="url" name="listingUrl" required maxlength="1200" autocomplete="off"></label><label class="bm-confirm"><input type="checkbox" name="confirmed" required> Abri o link e confirmei anúncio, variante e vínculo da minha conta.</label><button type="submit" class="btn btn-outline-primary bm-submit">Registrar vínculo verificado</button><p class="bm-result" role="status"></p></form></details>';
    return '<article class="bm-card" data-bm-card data-id="'+esc(p.id)+'" tabindex="-1"><h4>'+esc(p.name)+'</h4><p class="hint">'+hint+'</p><div class="bm-body"><a class="btn btn-outline-secondary bm-open" href="'+esc(p.listing||p.link)+'" target="_blank" rel="noopener noreferrer">'+(p.listing?'Abrir anúncio ↗':'Abrir link afiliado ↗')+'</a>'+pendingLink+(last?.reason&&!pendingLink?'<p class="hint">'+esc(last.reason)+'</p>':'')+priceForm+'</div><button class="btn btn-outline-secondary bm-skip" type="button" aria-expanded="true">Pular / adiar</button></article>';
   }).join('');
   if(preview)for(const form of grid.querySelectorAll('[data-bm-link]'))if(!form.dataset.linkObservation){
    form.querySelector('.bm-submit').disabled=true;
    form.querySelector('.bm-result').textContent='Migration 010 de recibos pendente; nenhuma confirmação nova pode ser registrada.';
   }
   for(const form of grid.querySelectorAll('[data-bm-form]')){form.dataset.request=crypto.randomUUID();syncAvailability(form);}
   for(const card of grid.querySelectorAll('[data-bm-card]'))renderSkip(card,card.dataset.id);
  }catch(e){status.textContent=(e.message||'Conferência indisponível.')+(preview?' Atualize a fila antes de registrar.':'');}
  finally{busy=false;refresh.disabled=false;}
 }
 function syncAvailability(form){
  const available=form.elements.availability.value==='available',pix=form.elements.condition.value==='pix';
  form.elements.price.required=available;form.elements.price.disabled=!available;
  if(!available)form.elements.price.value='';
  form.querySelector('.bm-submit').textContent=available?'Registrar cotação pendente':'Registrar tentativa sem preço';
  form.querySelector('.bm-condition-note').textContent=!available?'Sem preço ou disponibilidade confirmada; o prazo não será renovado.':pix?'Pix condicional: não libera preço regular. Pode adiar e seguir.':'Cotação regular pendente: revisão humana separada.';
 }
 grid.addEventListener('click',e=>{
  const b=e.target.closest('.bm-skip');if(!b)return;
  const card=b.closest('[data-bm-card]'),id=card.dataset.id;
  if(deferred.has(id)){deferred.delete(id);renderSkip(card,id);return}
  deferred.add(id);renderSkip(card,id);
  const cards=[...grid.querySelectorAll('[data-bm-card]')],index=cards.indexOf(card);
  const next=cards.slice(index+1).find(x=>!deferred.has(x.dataset.id))||cards.slice(0,index).find(x=>!deferred.has(x.dataset.id));
  if(next){next.focus({preventScroll:true});next.scrollIntoView({block:'center'})}
  else status.textContent='Todos os itens exibidos foram adiados neste acesso. Retome qualquer item ou revise outras decisões.';
 });
 grid.addEventListener('change',e=>{const form=e.target.closest('[data-bm-form]');if(form&&['availability','condition'].includes(e.target.name))syncAvailability(form);});
 grid.addEventListener('submit',async e=>{
  const form=e.target.closest('form');if(!form)return;e.preventDefault();
  const submit=form.querySelector('.bm-submit'),message=form.querySelector('.bm-result'),verify=form.hasAttribute('data-bm-link');
  if(submit.disabled||(preview&&!fresh))return;submit.disabled=true;message.textContent='Registrando...';
  const fields=Object.fromEntries(new FormData(form));
  const body={...fields,confirmed:form.elements.confirmed.checked,productId:form.dataset.product,link:form.dataset.link,revision:Number(form.dataset.revision),...(verify?{action:'verify_link',...(preview?{observation:form.dataset.linkObservation}:{})}:{requestId:form.dataset.request})};
  try{
   const r=await fetch('/admin/browser-manual',{method:'POST',headers:{'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify(body)}),out=await r.json();
   if(!r.ok){if(preview&&verify&&r.status===409){form.dataset.linkObservation='';form.elements.confirmed.checked=false;}throw Error(out.error||'Falha no registro.');}
   if(verify){message.textContent='Vínculo registrado. Agora confira o preço separadamente.';await load();return}
   const next=form.querySelector('.bm-next');next.replaceChildren();
   if(out.reviewable===true&&out.pending&&typeof out.id==='string'){
    message.textContent='Cotação pendente registrada. A aprovação ainda exige sua decisão.';next.innerHTML=reviewLink(out.id);
   }else message.textContent=out.reason||(out.duplicate&&!out.pending?'Registro já recebido · '+(labels[out.state]||out.state||'sem preço')+'.':out.pending?'Cotação pendente não elegível para aprovar preço regular.':'Tentativa registrada sem preço; validade não renovada.');
   for(const el of form.elements)el.disabled=true;
   document.getElementById('erp-refresh')?.click();
   document.querySelector('[data-collection-refresh]')?.click();
  }catch(err){message.textContent=err.message||'Falha de rede. Tente novamente.';submit.disabled=preview&&verify&&!form.dataset.linkObservation;}
 });
 refresh.addEventListener('click',()=>{if(grid.querySelector('form input:checked:not(:disabled)')&&!confirm('Atualizar e descartar os formulários ainda não enviados?'))return;load();});load();
}