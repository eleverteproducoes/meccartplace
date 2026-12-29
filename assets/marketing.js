import {channels,mediums,campaignStates,campaignLink,csvCell,instagramOffer,campaignId} from './marketing-model.js';
import {cents,today} from './finance-model.js';
(() => {
 const $=id=>document.getElementById(id),n=(tag,cls,txt)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(txt!==undefined)e.textContent=txt;return e};
 const num=v=>v.toLocaleString('pt-BR'),date=v=>v.split('-').reverse().join('/');
 let data=null,busy=false,editing=null,newCampaignId=null;
 const campaignView=$('campaign-views'), organized=Boolean(campaignView);
 const initialCampaign=new URLSearchParams(location.search).get('campanha');
 let campaignFocus=organized&&campaignId(initialCampaign)?initialCampaign:'';
 const openedGroups=new Set(),selectedDrafts=new Map(),listFilter=$('marketing-filter');
 let initialView=organized;
 if(organized)listFilter.value='active';
 const normalize=value=>String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
 const labels={active:'Ativas',planned:'Planejadas',finished:'Encerradas'};
 const setCampaignView=(view,resetSearch=false)=>{
  if(resetSearch)$('marketing-search').value='';
  campaignFocus='';selectedDrafts.clear();listFilter.value=view;campaigns();
 };
 const draftProduct=$('offer-draft-product'),draftPrice=$('offer-draft-price'),draftStatus=$('offer-draft-status');
 let offerDraft=null, linkedProduct=new URLSearchParams(location.search).get('product');
 const historyStatus=$('offer-history-status'),historyList=$('offer-history-list'),historySave=$('offer-history-save');
 const officialQueue=location.origin==='https://feature-control-theme.meccartplace.pages.dev';
 if(officialQueue)historySave.textContent='Conferir preço na Fila de Hoje';
 const currency=new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'});
 const checkedAt=new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Sao_Paulo',dateStyle:'short',timeStyle:'short'});
 let history=[],historyRequest=0;
 const button=(text,fn)=>{const b=n('button','btn btn-outline-secondary',text);b.type='button';b.onclick=fn;return b};
 const period=$('marketing-period');$('marketing-month').value=today().slice(0,7);
 async function load(payload,errorId="marketing-error"){
  if(busy)return false;busy=true;$('marketing-save').disabled=true;$('marketing-cancel').disabled=true;$('marketing-refresh').disabled=true;period.disabled=true;
  const clearSkeleton = window.adminFeedback.skeleton('marketing-metrics');
  window.adminFeedback.set('marketing-message', payload ? 'Salvando campanha…' : 'Buscando campanhas…', 'loading');
  try{const r=await fetch('/admin/marketing-data?days='+period.value,payload?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload),cache:'no-store'}:{cache:'no-store'});const d=await r.json();if(!r.ok)throw Error(d.error||'Falha');data=d;render();window.adminFeedback.set('marketing-message',payload?.action==='finish_drafts'?'Rascunhos encerrados.':payload?'Campanha salva.':'Dados atualizados.',payload?'success':'');$('marketing-new').disabled=$('marketing-export').disabled=false;return true}
  catch(e){window.adminFeedback.set('marketing-message',payload?'':e.message);if(payload)$(errorId).textContent=e.message;return false}finally{clearSkeleton();busy=false;$('marketing-save').disabled=$('marketing-cancel').disabled=$('marketing-refresh').disabled=period.disabled=false}
 }
 async function copy(text){try{await navigator.clipboard.writeText(text);window.adminFeedback.set('marketing-message','Copiado para a área de transferência.','success')}catch{$('marketing-message').textContent='Não foi possível copiar. Selecione o texto do link ou da legenda.'}}
 function stat(label,value){const e=n('section','card');e.append(n('h2','',label),n('strong','',value));return e}
 function render(){
  const selectedProduct=draftProduct.value;
  const linked=linkedProduct;
  linkedProduct=null;
  draftProduct.replaceChildren();
  for(const [id,name] of [['','Selecione um produto'],...data.products.map(p=>[p.id,p.name])]){
   const option=n('option','',name);option.value=id;draftProduct.append(option);
  }
  const target=selectedProduct||linked;
  draftProduct.value=data.products.some(p=>p.id===target)?target:'';
  if(linked&&draftProduct.value===linked)draftProduct.onchange();
  draftProduct.disabled=$('offer-draft-generate').disabled=!data.products.length;
  if(offerDraft&&!data.products.some(p=>p.id===offerDraft.product.id&&p.name===offerDraft.product.name))clearOfferDraft();
  $('marketing-metrics').replaceChildren(stat('Campanhas ativas',num(data.items.filter(c=>c.status==='active').length)),stat('Visualizações atribuídas',num(data.views)),stat('Cliques em ofertas',num(data.clicks)),stat('Cliques por 100 visualizações',data.views?(data.clicks/data.views*100).toFixed(1).replace('.',','):'—'));
  campaigns();calendar();
  const channel=$('marketing-channels');channel.replaceChildren();const max=Math.max(1,...Object.values(data.channels).map(x=>x.clicks));
  for(const [k,v] of Object.entries(data.channels).sort((a,b)=>b[1].clicks-a[1].clicks))bar(channel,channels[k]||k,num(v.views)+' visualizações · '+num(v.clicks)+' cliques',v.clicks,max);
  if(!Object.keys(data.channels).length)channel.append(n('p','hint','Nenhuma campanha cadastrada.'));
  const ranking=$('marketing-ranking');ranking.replaceChildren();const top=Math.max(1,...data.ranking.map(x=>x.clicks));
  for(const r of data.ranking)bar(ranking,r.name,num(r.clicks)+' cliques',r.clicks,top);
  if(!data.ranking.length)ranking.append(n('p','hint','Nenhum clique atribuído no período.'));
 }
 function bar(root,label,value,amount,max){const row=n('div','marketing-bar'),p=n('progress');p.max=max;p.value=amount;p.setAttribute('aria-label',label);row.append(n('strong','',label),n('small','',value),p);root.append(row)}
 function campaigns(){if(!data)return;const root=$('marketing-campaigns'),rawQuery=$('marketing-search').value.trim(),q=organized?normalize(rawQuery):rawQuery.toLowerCase();root.replaceChildren();
  const focused=data.items.find(c=>c.id===campaignFocus);
  if(initialView){
   listFilter.value=focused?.status||(data.items.some(c=>c.status==='active')?'active':data.items.some(c=>c.status==='planned')?'planned':'active');initialView=false;
  }
  const filter=listFilter.value,products=new Map(data.products.map(p=>[p.id,p.name]));
  const targetName=target=>target==='catalog'?'Catálogo completo':products.get(target)||'Produto não disponível ('+target+')';
  const ordered=data.items.filter(c=>(filter==='all'||filter===c.status)
   &&(organized?normalize(c.name+' '+targetName(c.target)+' '+channels[c.channel]).includes(q):c.name.toLowerCase().includes(q)));
  if(organized){
   const counts=data.items.reduce((out,c)=>(out[c.status]=(out[c.status]||0)+1,out),Object.create(null));
   for(const btn of campaignView.querySelectorAll('button')){
    const view=btn.dataset.campaignView;
    btn.textContent=labels[view]+' · '+(counts[view]||0);
    btn.setAttribute('aria-pressed',String(filter===view));
   }
   const eligible=new Map(ordered.filter(c=>c.status==='planned').map(c=>[c.id,c.version]));
   for(const [id,version] of selectedDrafts)if(eligible.get(id)!==version)selectedDrafts.delete(id);
   $('draft-batch').hidden=!eligible.size;refreshBatch();
   $('campaign-list-status').textContent=(ordered.length+' campanha(s) neste filtro.')+(filter==='planned'?' Rascunhos agrupados por produto e canal.':'');
  }
  const groups=new Map();
  for(const c of ordered){
   if(organized&&c.status==='planned'){
    const key=c.target+'|'+c.channel;
    if(!groups.has(key))groups.set(key,[]);
    groups.get(key).push(c);
   }else root.append(campaignCard(c,c.id===campaignFocus));
  }
  for(const [key,group] of groups){
   group.sort((a,b)=>(Number(b.created)||0)-(Number(a.created)||0)||b.date.localeCompare(a.date)||b.id.localeCompare(a.id));
   const box=n('details','campaign-group');
   const openForFocus=group.some(c=>c.id===campaignFocus);
   box.open=Boolean(q)||openForFocus||openedGroups.has(key);
   box.addEventListener('toggle',()=>{if(!q){if(box.open)openedGroups.add(key);else openedGroups.delete(key);}});
   const summary=n('summary','campaign-group-summary');
   const lead=n('span','campaign-group-heading');
   lead.append(n('strong','',targetName(group[0].target)),n('span','hint',channels[group[0].channel]+' · '+group.length+' rascunho(s)'));
   summary.append(lead,n('small','hint','Mais recente: '+group[0].name));
   const contents=n('div','campaign-group-items');
   for(const c of group)contents.append(campaignCard(c,c.id===campaignFocus));
   box.append(summary,contents);root.append(box);
  }
  if(!root.children.length){
   const empty=n('div','admin-empty');
   let note=data.items.length?'Nenhuma campanha corresponde aos filtros.':'Nenhuma campanha cadastrada.';
   let next=data.items.length?button('Limpar filtros',()=>setCampaignView('all',true)):button('Nova campanha',()=>$('marketing-new').click());
   if(organized&&filter==='active'&&!q&&data.items.length){
    note='Nenhuma campanha ativa. Os rascunhos continuam em Planejadas.';
    if(data.items.some(c=>c.status==='planned'))next=button('Ver planejadas',()=>setCampaignView('planned',true));
   }
   empty.append(n('p','',note),next);root.append(empty);
  }
 }
 async function releaseRequest(action,id,caption){
  const r=await fetch('/admin/affiliate-link-guard',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,id,caption}),cache:'no-store'});
  const data=await r.json();
  if(!r.ok)throw Error(data.error||'Confira o link de afiliado.');
  return data;
 }
 async function copyChecked(c,withCaption){
  try{
   const result=await releaseRequest('campaign',c.id);
   await copy(withCaption?[result.caption,result.url].filter(Boolean).join('\n\n'):result.url);
  }catch(e){window.adminFeedback.set('marketing-message',e.message,'error');}
 }
 function campaignCard(c,selected){
  const card=n('article','marketing-campaign'+(selected?' campaign-highlight':'')),head=n('div','marketing-campaign-head');head.append(n('strong','',c.name),n('span','marketing-tag',campaignStates[c.status]));
  const link=campaignLink(location.origin,c),info=n('div','marketing-stat');info.append(n('span','',channels[c.channel]+' · '+mediums[c.medium]),n('span','',date(c.date)),n('span','',num(c.views)+' visualizações'),n('span','',num(c.clicks)+' cliques'));
  const actions=n('div','actions');actions.append(button('Copiar link',()=>organized?copyChecked(c,false):copy(link)),button('Editar',()=>open(c)));
  if(organized&&c.status==='planned'){
   actions.append(button('Encerrar rascunho',()=>open(c,{finish:true})));
   const item=n('label','draft-select'),checkbox=n('input','form-check-input');
   checkbox.type='checkbox';checkbox.checked=selectedDrafts.has(c.id);
   checkbox.setAttribute('aria-label','Selecionar rascunho '+c.name+' · '+date(c.date));
   checkbox.onchange=()=>{
    if(checkbox.checked){
     if(selectedDrafts.size>=30){checkbox.checked=false;$('draft-batch-count').textContent='Limite de 30 por vez.';return;}
     selectedDrafts.set(c.id,c.version);
    }else selectedDrafts.delete(c.id);
    refreshBatch();
   };
   item.append(checkbox,n('span','','Selecionar'));actions.append(item);
  }
  if(c.channel==='instagram'&&c.target!=='catalog'&&['planned','active'].includes(c.status)){
   const ask=button('Pedir Story e Reel à Maya',async()=>{
    ask.disabled=true;$('marketing-message').textContent='Preparando material…';
    try{
     const r=await fetch('/admin/creative-data',{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({campaign:c.id}),cache:'no-store'});
     const result=await r.json();
     if(!r.ok)throw Error(result.error||'Material indisponível.');
     const review=n('a','btn btn-outline-secondary','Abrir material nas revisões');
     review.href='/admin/revisoes?id='+encodeURIComponent(result.id)+'#propostas';
     actions.append(review);
     $('marketing-message').textContent=result.status==='created'?'Material enviado para revisão.':'Esta campanha já tem um material registrado.';
     review.focus();
    }catch(error){$('marketing-message').textContent=error.message;ask.disabled=false;}
   });
   actions.append(ask);
  }
  const checked=organized&&c.target!=='catalog';
  const verification=n('a','btn btn-outline-secondary','Conferir link de afiliado');
  verification.href='/admin/marketing?campanha='+encodeURIComponent(c.id)+'&produto='+encodeURIComponent(c.target)+'#links-afiliado';
  if(checked)actions.append(verification);
  if(c.caption)actions.append(button('Copiar legenda + link',()=>organized?copyChecked(c,true):copy(c.caption+'\n\n'+link)));
  card.append(head,info,checked?n('p','hint','A cópia usa somente o link de afiliado conferido.'):n('p','marketing-link',link));
  if(c.caption)card.append(n('p','',c.caption));
  card.append(actions);
  return card;
 }
 function refreshBatch(){
  if(!organized)return;
  const count=selectedDrafts.size;
  $('draft-batch-open').disabled=$('draft-batch-clear').disabled=!count;
  $('draft-batch-count').textContent=count?count+' selecionada(s)':'Selecione até 30 rascunhos.';
 }
 if(organized){
  const close=$('draft-batch-dialog'),save=$('draft-batch-save'),cancel=$('draft-batch-cancel');let submitting=false;
  $('draft-batch-open').onclick=()=>{
   if(!data||!selectedDrafts.size||busy)return;
   const selected=data.items.filter(c=>selectedDrafts.has(c.id));
   $('draft-batch-review').replaceChildren(...selected.map(c=>n('li','',c.name+' · '+channels[c.channel]+' · '+date(c.date))));
   $('draft-batch-error').textContent='';close.showModal();
  };
  $('draft-batch-clear').onclick=()=>{selectedDrafts.clear();campaigns();};
  cancel.onclick=()=>{if(!submitting)close.close();};
  close.addEventListener('cancel',event=>{if(submitting)event.preventDefault();});
  $('draft-batch-form').onsubmit=async event=>{
   event.preventDefault();if(busy||submitting||!selectedDrafts.size)return;
   const rows=[...selectedDrafts].map(([id,version])=>({id,version}));
   submitting=save.disabled=cancel.disabled=true;
   try{if(await load({action:'finish_drafts',rows,confirmed:true},'draft-batch-error'))close.close();}
   finally{submitting=save.disabled=cancel.disabled=false;}
  };
 }
 function calendar(){if(!data)return;const root=$('marketing-calendar'),m=$('marketing-month').value;root.replaceChildren();for(const c of data.items.filter(c=>c.date.startsWith(m+'-')).sort((a,b)=>a.date.localeCompare(b.date))){const row=n('div','marketing-calendar-row');row.append(n('span','marketing-tag',date(c.date)),n('strong','',c.name),n('small','',campaignStates[c.status]),button('Editar',()=>open(c)));root.append(row)}if(!root.children.length)root.append(n('p','hint','Nenhuma publicação planejada para este mês.'))}
 function field(label,type,value,options=[]){const wrap=n('label','',label),input=n(type==='select'?'select':type==='textarea'?'textarea':'input','form-control');if(type==='select'){for(const [v,t] of options){const o=n('option','',t);o.value=v;input.append(o)}}else if(type!=='textarea')input.type=type;input.value=value;wrap.append(input);$('marketing-fields').append(wrap);return input}
 let inputs;
 function open(c=null,prefill=null){if(busy||!data)return;editing=c;newCampaignId=c?.id||'c-'+crypto.randomUUID().replaceAll('-','').slice(0,24);$('marketing-title').textContent=prefill?.finish?'Encerrar rascunho':c?'Editar campanha':'Nova campanha';$('marketing-fields').replaceChildren();$('marketing-error').textContent='';
 const targetOptions=[['catalog','Catálogo completo'],...data.products.map(p=>[p.id,p.name])];if(c&& !targetOptions.some(x=>x[0]===c.target))targetOptions.push([c.target,'Produto não disponível']);
 inputs={name:field('Nome da campanha','text',c?.name||prefill?.name||''),channel:field('Canal','select',c?.channel||'instagram',Object.entries(channels)),medium:field('Tipo de divulgação','select',c?.medium||'social',Object.entries(mediums)),target:field('Destino','select',c?.target||prefill?.target||'catalog',targetOptions),status:field('Situação','select',prefill?.finish?'finished':c?.status||'planned',Object.entries(campaignStates)),date:field('Data planejada','date',c?.date||today()),caption:field('Legenda da divulgação (opcional)','textarea',c?.caption||prefill?.caption||'')};
 inputs.name.required=inputs.date.required=true;inputs.name.maxLength=100;inputs.caption.maxLength=1500;
 if(c){for(const k of ['channel','medium','target'])inputs[k].disabled=true;$('marketing-fields').append(n('p','hint','Canal, tipo e destino ficam fixos para preservar a atribuição dos links. Crie outra campanha para alterá-los.'))}
 if(prefill?.finish)$('marketing-fields').append(n('p','hint','Ao salvar como Encerrada, a campanha sai dos rascunhos. O histórico, o link e os dados são preservados.'));
 $('marketing-dialog').showModal();
 }
 $('marketing-form').onsubmit=async e=>{e.preventDefault();if(busy)return;const campaign={id:newCampaignId};for(const [k,v] of Object.entries(inputs))campaign[k]=v.value;if(await load({campaign,version:editing?.version||0,...(organized?{confirmed:true}:{})})){$('marketing-dialog').close();document.dispatchEvent(new Event('marketing-saved'))}};
 $('marketing-cancel').onclick=()=>{if(!busy)$('marketing-dialog').close()};$('marketing-dialog').addEventListener('cancel',e=>{if(busy)e.preventDefault()});
 function clearOfferDraft(){
  offerDraft=null;
  $('offer-draft-caption').value='';
  $('offer-draft-result').hidden=true;
  draftStatus.textContent='';
 }
 function renderHistory(){
  const last=history[0];
  const amount=offerDraft?.amount;
  const price=value=>currency.format(value/100);
  historyList.replaceChildren(...history.map(row=>n('li','',price(row.amount)+' · '+checkedAt.format(row.checked_at))));
  historyList.hidden=!history.length;
  if(!last){historyStatus.textContent='Ainda não há preços registrados para este link.';return}
  const base='Último preço registrado: '+price(last.amount)+'.';
  if(!amount||offerDraft.saved){historyStatus.textContent=base;return}
  const difference=last.amount-amount;
  const comparison=difference>0?'Preço informado '+price(difference)+' abaixo do último registro.'
   :difference<0?'Preço informado '+price(-difference)+' acima do último registro.':'Preço igual ao último registro.';
  historyStatus.textContent=base+' '+comparison;
 }
 async function requestHistory(product,payload){
  const response=await fetch('/admin/offer-history?product='+encodeURIComponent(product),payload
   ?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload),cache:'no-store'}
   :{cache:'no-store'});
  const result=await response.json();
  if(!response.ok)throw Error(result.error||'Histórico indisponível.');
  return result.history;
 }
 draftProduct.onchange=async()=>{
  clearOfferDraft();
  const request=++historyRequest,product=draftProduct.value;
  history=[];
  renderHistory();
  historyStatus.textContent=product?'Consultando histórico…':'Selecione um produto para consultar o histórico.';
  if(!product)return;
  try{
   const entries=await requestHistory(product);
   if(request!==historyRequest)return;
   history=entries;renderHistory();
  }catch(e){if(request===historyRequest)historyStatus.textContent=e.message}
 };
 draftPrice.oninput=()=>{clearOfferDraft();if(history.length)renderHistory()};
 $('offer-draft-form').onsubmit=e=>{
  e.preventDefault();
  clearOfferDraft();
  offerDraft=instagramOffer(data?.products.find(p=>p.id===draftProduct.value),draftPrice.value,today());
  if(!offerDraft){draftStatus.textContent='Escolha um produto e informe um preço válido, como 149,90.';return}
  offerDraft.amount=cents(draftPrice.value);
  offerDraft.id=crypto.randomUUID();
  historySave.disabled=false;
  if(history.length)renderHistory();
  $('offer-draft-caption').value=offerDraft.caption;
  $('offer-draft-result').hidden=false;
  draftStatus.textContent='Rascunho pronto para revisão.';
 };
 historySave.onclick=async()=>{
  const draft=offerDraft;
  if(!draft||historySave.disabled)return;
  if(officialQueue){location.href='/admin/aprovacoes#fila-hoje';return;}
  historySave.disabled=true;
  const request=++historyRequest;
  try{
   const entries=await requestHistory(draft.product.id,{id:draft.id,amount:draft.amount});
   if(request===historyRequest){history=entries;draft.saved=true;renderHistory()}
   if(offerDraft===draft)window.adminFeedback.set('offer-draft-status','Preço registrado no histórico.','success');
  }catch(e){
   if(offerDraft===draft){draftStatus.textContent=e.message;historySave.disabled=false}
  }
 };
 $('offer-draft-copy').onclick=async()=>{
  if(!offerDraft)return;
  const draft=offerDraft; let content=draft.caption;
  try{if(organized)content+='\n\n'+(await releaseRequest('product',draft.product.id,draft.caption)).url;}
  catch(e){draftStatus.textContent=e.message;return;}
  if(offerDraft!==draft)return;
  try{await navigator.clipboard.writeText(content);window.adminFeedback.set('offer-draft-status','Legenda copiada.','success')}
  catch{$('offer-draft-caption').value=content;$('offer-draft-caption').select();draftStatus.textContent='Selecione e copie o conteúdo exibido.'}
 };
 $('offer-draft-campaign').onclick=()=>{
  if(!offerDraft)return;
  open(null,{name:('Instagram · '+offerDraft.product.name).slice(0,100),target:offerDraft.product.id,caption:offerDraft.caption});
 };
 $('offer-draft-story').onclick=async()=>{
  if(!offerDraft)return;
  const draft=offerDraft;
  if(organized){try{await releaseRequest('product',draft.product.id,draft.caption);}catch(e){draftStatus.textContent=e.message;return;}}
  if(offerDraft!==draft)return;
  const canvas=n('canvas');
  canvas.width=1080;canvas.height=1920;
  const ctx=canvas.getContext('2d');
  if(!ctx){draftStatus.textContent='Este navegador não conseguiu gerar a imagem.';return}
  ctx.fillStyle='#171719';ctx.fillRect(0,0,1080,1920);
  ctx.strokeStyle='#d6b66b';ctx.lineWidth=4;ctx.strokeRect(64,160,952,1600);
  ctx.textAlign='center';
  ctx.fillStyle='#d6b66b';ctx.font='bold 44px sans-serif';ctx.fillText('MECCARTPLACE',540,340);
  ctx.fillStyle='#fff';ctx.font='bold 62px sans-serif';
  // Fit the name to the card without breaking the layout on long catalog entries.
  const words=draft.product.name.trim().split(/\s+/);
  const lines=[];
  let line='';
  for(const word of words){
   const next=line?line+' '+word:word;
   if(line&&ctx.measureText(next).width>830){lines.push(line);line=word}
   else line=next;
  }
  if(line)lines.push(line);
  const lineHeight=Math.min(76,400/lines.length);
  lines.forEach((text,i)=>ctx.fillText(text,540,510+i*lineHeight,830));
  ctx.fillStyle='#d6b66b';ctx.font='bold 96px sans-serif';ctx.fillText(draft.price,540,1040,820);
  ctx.fillStyle='#eee';ctx.font='36px sans-serif';ctx.fillText('Preço conferido em '+draft.date,540,1120,820);
  ctx.fillText('Consulte preço, frete e estoque no Mercado Livre.',540,1210,820);
  ctx.fillStyle='#d6b66b';ctx.font='bold 41px sans-serif';ctx.fillText('Confira pelo link deste Story',540,1450,820);
  ctx.fillStyle='#eee';ctx.font='31px sans-serif';ctx.fillText(draft.disclosure,540,1630,820);
  canvas.toBlob(blob=>{
   if(!blob){draftStatus.textContent='Não foi possível gerar a imagem.';return}
   const url=URL.createObjectURL(blob),link=n('a');
   link.href=url;link.download='meccartplace-story-'+draft.product.id+'.png';
   document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
  },'image/png');
 };
 $('marketing-new').onclick=()=>open();$('marketing-refresh').onclick=()=>load();period.onchange=()=>load();$('marketing-search').oninput=()=>{if(organized&&$('marketing-search').value.trim()){listFilter.value='all';campaignFocus='';}selectedDrafts.clear();campaigns();};
 $('marketing-filter').onchange=()=>{campaignFocus='';selectedDrafts.clear();campaigns();};
 if(organized)for(const btn of campaignView.querySelectorAll('button'))btn.onclick=()=>setCampaignView(btn.dataset.campaignView,true);$('marketing-month').onchange=calendar;
 $('marketing-export').onclick=()=>{if(!data)return;const rows=[['Campanha','Canal','Situação','Visualizações','Cliques','Período (dias)'],...data.items.map(c=>[c.name,channels[c.channel],campaignStates[c.status],c.views,c.clicks,data.days])];const url=URL.createObjectURL(new Blob(['\uFEFF',rows.map(r=>r.map(csvCell).join(';')).join('\r\n')],{type:'text/csv;charset=utf-8'}));const a=n('a');a.href=url;a.download='meccartplace-marketing.csv';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000)};
 load();
})();
