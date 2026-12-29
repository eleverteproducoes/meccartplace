const section=document.getElementById('selecao');
if(section){
 const $=id=>document.getElementById(id),el=(tag,txt)=>{const n=document.createElement(tag);if(txt!==undefined)n.textContent=txt;return n;};
 const feedback=$('selection-status'), names={candidate:'Aguardando decisão',approved:'Aprovado',rejected:'Devolvido'};
 const clock=new Intl.DateTimeFormat('pt-BR',{dateStyle:'short',timeStyle:'short',timeZone:'America/Sao_Paulo'});
 let busy=false;
 const intent=(node,type)=>{node.dataset.intent=type;return node;};
 function field(form,key,text,type='text',seed=''){
  const label=el('label',text),input=el(type==='select'?'select':'input');
  if(type==='select'){input.className='form-select';for(const [value,n] of [['','Selecione o canal'],['shopee','Shopee'],['mercadolivre','Mercado Livre']])input.append(new Option(n,value));}
  else {input.type=type;input.className=type==='checkbox'?'form-check-input':'form-control';}
  input.name=key;input.maxLength=type==='url'?500:240;
  if(seed&&type!=='checkbox')input.value=seed;
  if(type==='checkbox')label.prepend(input);else label.append(input);
  form.append(label);return input;
 }
 function button(text,kind,callback){
  const n=intent(el('button',text),kind);n.type='button';n.className='btn btn-outline-secondary';n.onclick=callback;return n;
 }
 function source(item){
  const anchor=intent(el('a','⌕ Abrir ficha oficial'), 'audit');anchor.className='btn btn-outline-secondary';
  anchor.href=item.source;anchor.target='_blank';anchor.rel='noopener noreferrer';return anchor;
 }
 function entry(item,kind){
  const isBrand=kind==='brand', card=el('article');
  card.className='selection-card';card.id='selection-'+item.id+'-'+kind;
  const h=el('h3',item.name);card.append(h);
  const blocked=!isBrand&&item.brandStatus!=='approved';
  const approved=item.status==='approved'&&(isBrand||Boolean(item.brandVersionMatches));
  const badge=intent(el('span',blocked?'Aguardando aprovação da marca':item.status==='approved'&&!approved?'Marca revisada · reconferir produto':names[item.status]||'Candidato'),
    approved&&!blocked?'ready':'decision');badge.className='ops-state';
  card.append(badge,el('p',item.note),source(item));
  if(item.decided_at)card.append(el('p','Última decisão: '+clock.format(item.decided_at)));
  if(blocked)return card;
  const expand=el('details');expand.append(el('summary',approved?'Rever decisão':isBrand?'Documentar decisão sobre a marca':'Documentar conferência do produto'));
  const form=el('form');form.className='selection-form';form.onsubmit=e=>e.preventDefault();
  const channel=field(form,isBrand?'channel':'partner','Canal avaliado','select',isBrand?item.channel:item.partner);
  if(isBrand){
   field(form,'sourceConfirmed',' Conferi a fonte oficial e o canal para testar a marca.','checkbox');
  }else{
   field(form,'seller','Vendedor do anúncio','text',item.seller);
   field(form,'listing','Link direto do anúncio','url',item.listing);
   field(form,'affiliate','Link afiliado da nossa conta','url',item.affiliate);
   field(form,'variantConfirmed',' Conferi a variante e o anúncio exato.','checkbox');
   field(form,'rightsConfirmed',' Conferi os direitos de uso do material.','checkbox');
   field(form,'accountConfirmed',' Confirmei o link e a elegibilidade na nossa conta.','checkbox');
  }
  const rationale=field(form,'rationale','Motivo da decisão');
  const actions=el('div');actions.className='actions';
  const act=async(decision)=>{
   if(busy)return;
   if(rationale.value.trim().length<5){feedback.textContent='Informe o motivo da sua decisão.';return;}
   if(decision==='approved'&&!channel.value){feedback.textContent='Selecione o canal avaliado.';return;}
   const data={kind,id:item.id,version:item.version,decision,rationale:rationale.value,confirmed:true,...(!isBrand?{brandVersion:item.currentBrandVersion}:{})};
   for(const input of form.querySelectorAll('input,select'))if(input.name!=='rationale')data[input.name]=input.type==='checkbox'?input.checked:input.value.trim();
   if(decision==='approved'&&[...form.querySelectorAll('input[type=url]')].some(input=>!input.checkValidity())){feedback.textContent='Informe endereços completos do anúncio e do seu link.';return;}
   await load(data,card.id);
  };
  if(!approved)actions.append(button(isBrand?'✓ Aprovar marca para curadoria':'✓ Aprovar produto no piloto','decision',()=>act('approved')));
  actions.append(button(item.status==='approved'?'⚠ Suspender aprovação':'Devolver para ajuste',item.status==='approved'?'critical':'decision',()=>{
   if(item.status==='approved'&&!window.confirm(isBrand?'Suspender a marca bloqueia a divulgação de todos os produtos do piloto dela. Não remove posts já enviados.':'Suspender o produto bloqueia novas divulgações. Não remove posts já enviados.'))return;
   act('rejected');
  }));
  form.append(actions);expand.append(form);card.append(expand);return card;
 }
 function render(data){
  $('selection-brands').replaceChildren(...data.brands.map(x=>entry(x,'brand')));
  $('selection-products').replaceChildren(...data.products.map(x=>entry(x,'product')));
  $('selection-history').replaceChildren(...data.decisions.map(d=>el('li',[clock.format(d.reviewed_at),d.item_id,names[d.status],d.rationale].join(' · '))));
  if(!data.decisions.length)$('selection-history').append(el('li','Nenhuma decisão registrada.'));
 }
 async function load(body,focus=''){
  if(busy)return;busy=true;$('selection-refresh').disabled=true;
  feedback.textContent='Consultando a seleção…';
  try{
   const r=await fetch('/admin/brand-selection',{cache:'no-store',headers:{Accept:'application/json',...(body?{'Content-Type':'application/json'}:{})},
    ...(body?{method:'POST',body:JSON.stringify(body)}:{})});
   const data=await r.json();if(!r.ok)throw Error(data.error||'Seleção indisponível.');
   render(data);feedback.textContent=body?'Decisão registrada. Nada foi publicado.':'Primeiro a marca, depois cada produto.';
   const card=focus&&$(focus);if(card){card.tabIndex=-1;card.focus();}
  }catch(e){feedback.textContent=e.message;}finally{busy=false;$('selection-refresh').disabled=false;}
 }
 $('selection-refresh').onclick=()=>load();
 document.addEventListener('admin-workspace-change',e=>{if(e.detail==='selecao')load();});
 if(location.hash==='#selecao')load();
}
