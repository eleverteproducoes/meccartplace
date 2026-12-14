const root=document.getElementById('links-shopee');
if(root){
 const form=root.querySelector('form'), by=id=>root.querySelector('#'+id);
 const campaign=by('shopee-campaign'), notice=by('shopee-link-status'), results=by('shopee-link-results');
 const mode=by('shopee-link-mode'), manual=by('shopee-manual-fields'), url=by('shopee-origin');
 const link=by('shopee-short'),label=by('shopee-sub-id'),confirm=by('shopee-confirm'),submit=by('shopee-link-submit');
 const describe={queued:'Na fila da API',processing:'Em geração',generated:'Gerado pela API',manual:'Registrado manualmente',needs_review:'Geração não confirmada. Confira no portal; o sistema não repete sozinho.'};
 const el=(tag,content)=>Object.assign(document.createElement(tag),{textContent:content});
 let busy=false,ready=false;
 function sync(){
  manual.hidden=mode.value!=='manual'; link.required=label.required=!manual.hidden;
  submit.disabled=busy||!ready||!campaign.value;
 }
 function present({campaigns,jobs}){
  const prev=campaign.value;
  campaign.replaceChildren(new Option('Selecione uma campanha aprovada',''),...campaigns.map(c=>new Option(c.name,c.id)));
  if(campaigns.some(c=>c.id===prev))campaign.value=prev;
  else if(campaigns.some(c=>c.id===new URLSearchParams(location.search).get('campanha')))campaign.value=new URLSearchParams(location.search).get('campanha');
  results.replaceChildren();
  if(!jobs.length)results.append(el('p','Nenhum link registrado.'));
  for(const job of jobs){
   const item=el('div','');item.className='border rounded p-3 mb-2';
   const info=el('p',job.name+' · '+(describe[job.state]||'Situação desconhecida')+' · Sub ID: '+job.label);
   item.append(info);
   if(job.campaignStatus!=='planned')item.append(el('p','A campanha não está mais planejada. Este registro fica no histórico.'));
   if(/^https:\/\/(s\.shopee\.com\.br|shope\.ee)\/[a-zA-Z0-9]{4,40}$/.test(job.link)){
    const field=el('input','');field.type='url';field.readOnly=true;field.className='form-control';field.value=job.link;field.setAttribute('aria-label','Link de afiliado da campanha '+job.name);
    const copy=el('button','Copiar link');copy.type='button';copy.className='btn btn-outline-secondary mt-2';
    copy.onclick=async()=>{try{await navigator.clipboard.writeText(job.link);notice.textContent='Link copiado.';}catch{field.select();notice.textContent='Selecione e copie o endereço exibido.';}};
    item.append(field,copy);
   }
   results.append(item);
  }
  ready=true;sync();
 }
 async function request(payload){
  if(busy)return;busy=true;sync();notice.textContent='Consultando a fila…';
  try{
   const res=await fetch('/admin/shopee-links',{cache:'no-store',headers:{Accept:'application/json',...(payload?{'Content-Type':'application/json'}:{})},
    ...(payload?{method:'POST',body:JSON.stringify(payload)}:{})});
   const data=await res.json();
   if(!res.ok)throw Error(data.error||'Não foi possível consultar a fila.');
   present(data);
   notice.textContent=payload?'Solicitação registrada. Nenhuma publicação foi enviada.':
    data.campaigns.length?'Escolha uma campanha planejada que veio do Editorial orgânico.':'Nenhuma campanha elegível. Primeiro aprove uma recomendação no Editorial orgânico.';
   if(payload)confirm.checked=false;
  }catch(error){notice.textContent=error.message;}finally{busy=false;sync();}
 }
 mode.onchange=campaign.onchange=sync;
 by('shopee-refresh').onclick=()=>request();
 form.onsubmit=event=>{event.preventDefault();request({campaignId:campaign.value,action:mode.value,origin:url.value.trim(),
  confirmed:confirm.checked,...(mode.value==='manual'?{link:link.value.trim(),label:label.value.trim()}:{})});};
 sync();request();
}
