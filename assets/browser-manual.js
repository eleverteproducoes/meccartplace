const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const label={pending:'Cotação pendente',approved:'Aprovada',rejected:'Recusada',unavailable:'Indisponível',unconfirmed:'Não confirmado'};
const fmt=new Intl.DateTimeFormat('pt-BR',{dateStyle:'short',timeStyle:'short',timeZone:'America/Sao_Paulo'});
const option=(v,name,selected)=>'<option value="'+v+'"'+(v===selected?' selected':'')+'>'+name+'</option>';
for(const root of document.querySelectorAll('[data-browser-manual]')){
 const status=root.querySelector('[data-bm-status]'),grid=root.querySelector('[data-bm-products]'),refresh=root.querySelector('[data-bm-refresh]');
 let busy=false;
 async function load(){
  if(busy)return;busy=true;refresh.disabled=true;
  try{
   const response=await fetch('/admin/browser-manual',{cache:'no-store',headers:{Accept:'application/json'}}),data=await response.json();
   if(!response.ok)throw Error(data.error||'Falha na consulta.');
   if(!data.ready){status.textContent='Migration 004 pendente. Nenhuma conferência pode ser registrada.';grid.replaceChildren();return;}
   status.textContent=data.products.length+' produto(s) ativos · sem aprovação automática.';
   grid.innerHTML=data.products.map((p,i)=>`<article class="bm-card" data-bm-card>
    <h4>${esc(p.name)}</h4>
    <p class="hint">${p.last?esc(label[p.last.status]||p.last.status)+' · '+esc(fmt.format(p.last.at)):'Sem conferência manual'}</p>
    <a class="btn btn-outline-secondary bm-open" href="${esc(p.listing||p.link)}" target="_blank" rel="noopener noreferrer">Abrir anúncio ↗</a>
    ${p.listing? `<form data-bm-form data-product="${esc(p.id)}" data-link="${esc(p.link)}" data-revision="${esc(data.revision)}">
      <div class="bm-row"><label>Preço (R$)<input class="form-control" name="price" inputmode="decimal" autocomplete="off" placeholder="0,00" required maxlength="12"></label>
      <label>Condição<select name="condition" class="form-select">${option('regular','Regular',p.condition)}${option('pix','Pix',p.condition)}</select></label></div>
      <label>Disponibilidade<select name="availability" class="form-select">${option('available','Disponível',p.availability)}${option('unavailable','Indisponível',p.availability)}${option('unconfirmed','Não confirmado',p.availability)}</select></label>
      <label>URL do anúncio conferido<input class="form-control" type="url" name="listingUrl" value="${esc(p.listing)}" required maxlength="1200" autocomplete="off"></label>
      <details><summary>Vendedor, variante e evidência (opcionais)</summary>
        <label>Vendedor<input class="form-control" name="seller" value="${esc(p.seller)}" maxlength="100"></label>
        <label>Variante<input class="form-control" name="variant" value="${esc(p.variant)}" maxlength="100"></label>
        <label>Referência da evidência<input class="form-control" name="evidence" maxlength="240" placeholder="Sem dados pessoais"></label>
      </details>
      <label class="bm-confirm"><input type="checkbox" name="confirmed" required> Conferi a identidade, condição e disponibilidade deste anúncio, sem cupom.</label>
      <button class="btn btn-primary bm-submit" type="submit">Registrar cotação pendente</button>
      <p class="bm-result" role="status"></p>
    </form>`:'<p class="hint">Cadastro sem anúncio exato validado. Confira o vínculo do produto antes de registrar.</p>'}
   </article>`).join('');
   for(const form of grid.querySelectorAll('form')){form.dataset.request=crypto.randomUUID();syncAvailability(form);}
  }catch(e){status.textContent=e.message||'Conferência indisponível.';}
  finally{busy=false;refresh.disabled=false;}
 }
 function syncAvailability(form){
  const available=form.elements.availability.value==='available';
  form.elements.price.required=available;form.elements.price.disabled=!available;
  if(!available)form.elements.price.value='';
  form.querySelector('.bm-submit').textContent=available?'Registrar cotação pendente':'Registrar tentativa sem preço';
 }
 grid.addEventListener('change',e=>{const form=e.target.closest('form');if(form&&e.target.name==='availability')syncAvailability(form);});
 grid.addEventListener('submit',async e=>{
  const form=e.target.closest('form');if(!form)return;e.preventDefault();
  const submit=form.querySelector('.bm-submit'),message=form.querySelector('.bm-result');
  if(submit.disabled)return;submit.disabled=true;message.textContent='Registrando...';
  const fields=Object.fromEntries(new FormData(form));const body={...fields,confirmed:form.elements.confirmed.checked,requestId:form.dataset.request,productId:form.dataset.product,link:form.dataset.link,revision:Number(form.dataset.revision)};
  try{
   const r=await fetch('/admin/browser-manual',{method:'POST',headers:{'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify(body)}),out=await r.json();
   if(!r.ok)throw Error(out.error||'Falha no registro.');
   message.textContent=out.duplicate&&!out.pending?'Registro já recebido · '+(label[out.state]||out.state||'sem preço')+'.':out.pending?'Cotação pendente registrada. Revise abaixo.':'Tentativa registrada sem preço; validade não renovada.';
   for(const el of form.elements)el.disabled=true;
   document.getElementById('erp-refresh')?.click();
   document.querySelector('[data-collection-refresh]')?.click();
  }catch(err){message.textContent=err.message||'Falha de rede. Tente novamente.';submit.disabled=false;}
 });
 refresh.addEventListener('click',()=>{if(grid.querySelector('form input:checked')&&!confirm('Atualizar e descartar os formulários ainda não enviados?'))return;load();});load();
}
