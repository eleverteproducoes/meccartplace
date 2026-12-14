import { linkContext,linkHref } from './editorial-paths.js';
const root=document.getElementById('links-shopee');
if(root){
 const form=root.querySelector('form'), by=id=>root.querySelector('#'+id);
 const campaign=by('shopee-campaign'), notice=by('shopee-link-status'), results=by('shopee-link-results');
 const mode=by('shopee-link-mode'), manual=by('shopee-manual-fields'), url=by('shopee-origin');
 const link=by('shopee-short'),label=by('shopee-sub-id'),confirm=by('shopee-confirm'),submit=by('shopee-link-submit');
 const describe={queued:'Na fila da API',processing:'Em geração',generated:'Gerado pela API',manual:'Registrado manualmente',needs_review:'Geração não confirmada. Confira no portal; o sistema não repete sozinho.'};
 const el=(tag,content)=>Object.assign(document.createElement(tag),{textContent:content});
 const context=linkContext(location.search);
 let busy=false,ready=false;
 function setFromJob(job){
  if(!job)return;
  if(job.blocked){notice.textContent='O anúncio guardado pertence a outro produto. Não copie nem divulgue esse vínculo.';return;}
  url.value=job.origin||'';
  if(job.state==='manual'||job.state==='generated'){
   mode.value='manual';link.value=job.link;label.value=job.label;
  }
 }
 function sync(){
  manual.hidden=mode.value!=='manual'; link.required=label.required=!manual.hidden;
  submit.disabled=busy||!ready||!campaign.value;
  submit.textContent=mode.value==='manual'?'Registrar link existente':'Deixar pedido na fila';
 }
 function present({campaigns,jobs,moved=[],recoverable=null}){
  const prev=campaign.value;
  campaign.replaceChildren(new Option('Selecione uma campanha aprovada',''),...campaigns.map(c=>new Option(c.name,c.id)));
  if(campaigns.some(c=>c.id===prev))campaign.value=prev;
  else if(campaigns.some(c=>c.id===new URLSearchParams(location.search).get('campanha')))campaign.value=new URLSearchParams(location.search).get('campanha');
  results.replaceChildren();
  if(!jobs.length)results.append(el('p','Nenhum link registrado.'));
  for(const job of jobs){
   const item=el('div','');item.className='border rounded p-3 mb-2';
   const info=el('p',job.name+' · '+(job.blocked?'Bloqueado: anúncio de outro produto':describe[job.state]||'Situação desconhecida')+' · Sub ID: '+job.label);
   item.append(info);
   if(job.campaignStatus!=='planned')item.append(el('p','A campanha não está mais planejada. Este registro fica no histórico.'));
   if(!job.blocked&&/^https:\/\/(s\.shopee\.com\.br|shope\.ee)\/[a-zA-Z0-9]{4,40}$/.test(job.link)){
    const field=el('input','');field.type='url';field.readOnly=true;field.className='form-control';field.value=job.link;field.setAttribute('aria-label','Link de afiliado da campanha '+job.name);
    const verify=el('a','Conferir destino para divulgação');verify.className='btn btn-outline-secondary mt-2';
    const same=context.campaign===job.campaignId;
    verify.href=linkHref({campaign:job.campaignId,product:same?context.product:'',review:same?context.review:'',partner:'shopee'});
    if(same)verify.className='btn btn-primary mt-2';
    item.append(field,verify);
   }
   results.append(item);
  }
  for(const entry of moved){
   const info=el('p','Vínculo corrigido · '+entry.name+' → '+entry.toName+' · Sub ID: '+entry.label+'. A conferência anterior não foi transferida.');
   info.className='hint';results.append(info);
  }
  if(recoverable&&recoverable.to===campaign.value){
   const box=el('div','');box.className='border rounded p-3 mb-2';
   box.append(el('h3','Corrigir vínculo do link existente'),el('p','O anúncio pertence a '+recoverable.toName+
    ', mas o Sub ID '+recoverable.label+' está na campanha encerrada '+recoverable.fromName+'.'),
    el('p','Anúncio direto: '+recoverable.origin),el('p','O histórico fica guardado. Depois, confira o destino novamente antes de divulgar.'));
   const start=el('button','Corrigir vínculo do link existente');start.type='button';start.className='btn btn-outline-primary';
   const yes=el('button','Confirmar correção para esta campanha');yes.type='button';yes.className='btn btn-primary';yes.hidden=true;
   start.onclick=()=>{yes.hidden=false;start.hidden=true;yes.focus();};
   yes.onclick=()=>{yes.disabled=true;request({action:'move',campaignId:recoverable.to,from:recoverable.from,confirmed:true}).finally(()=>{yes.disabled=false;});};
   box.append(start,yes);results.prepend(box);
  }
  ready=true;sync();
  campaign.onchange=()=>{url.value='';link.value='';label.value='';confirm.checked=false;setFromJob(jobs.find(j=>j.campaignId===campaign.value));sync();if(campaign.value)request();};
  return jobs;
 }
 async function request(payload){
  if(busy)return;busy=true;sync();notice.textContent='Consultando a fila…';
  try{
   const selected=campaign.value||new URLSearchParams(location.search).get('campanha')||'';
   const res=await fetch('/admin/shopee-links'+(!payload&&selected?'?campanha='+encodeURIComponent(selected):''),{cache:'no-store',headers:{Accept:'application/json',...(payload?{'Content-Type':'application/json'}:{})},
    ...(payload?{method:'POST',body:JSON.stringify(payload)}:{})});
   const data=await res.json();
   if(!res.ok)throw Error(data.error||'Não foi possível consultar a fila.');
   const jobs=present(data);
   const job=jobs.find(j=>j.campaignId===campaign.value);
   if(payload){
    confirm.checked=false;
    if(job?.state==='manual'||job?.state==='generated'){
     notice.textContent=payload.action==='move'?
      'Vínculo corrigido. O link ficou no Redmi e ainda precisa de nova conferência. Nada foi publicado.':
      'Link de afiliado registrado. Agora clique em Conferir destino para divulgação e confirme o destino e a variante.';
     document.dispatchEvent(new CustomEvent('shopee-link-registered',{detail:job.campaignId}));
    }else notice.textContent='Pedido na fila. O anúncio direto foi salvo, mas o link de afiliado ainda não foi criado. Se já tem o link do portal, registre-o aqui.';
   }else{
    if(job)setFromJob(job);
    notice.textContent=data.recoverable?'Encontrei o link correto numa campanha encerrada. Use Corrigir vínculo do link existente.':data.campaigns.length?'Selecione a campanha. Se já tem um link do portal, use Registrar link já gerado.':'Nenhuma campanha elegível. Primeiro aprove uma recomendação no Editorial orgânico.';
   }
  }catch(error){notice.textContent=error.message;}finally{busy=false;sync();}
 }
 mode.onchange=()=>{confirm.checked=false;sync();};
 campaign.onchange=sync;
 form.addEventListener('invalid',e=>{
  if(e.target===url)notice.textContent='Informe o endereço completo do anúncio direto da Shopee.';
  else if(e.target===confirm)notice.textContent='Confira a variante e marque a confirmação.';
  else if(e.target===link||e.target===label)notice.textContent='Para registrar um link existente, preencha o link de afiliado e o Sub ID do portal.';
 },true);
 by('shopee-refresh').onclick=()=>request();
 form.onsubmit=event=>{event.preventDefault();request({campaignId:campaign.value,action:mode.value,origin:url.value.trim(),
  confirmed:confirm.checked,...(mode.value==='manual'?{link:link.value.trim(),label:label.value.trim()}:{})});};
 sync();request();
}
