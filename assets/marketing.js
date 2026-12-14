import {channels,mediums,campaignStates,campaignLink,csvCell,instagramOffer} from './marketing-model.js';
import {cents,today} from './finance-model.js';
(() => {
 const $=id=>document.getElementById(id),n=(tag,cls,txt)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(txt!==undefined)e.textContent=txt;return e};
 const num=v=>v.toLocaleString('pt-BR'),date=v=>v.split('-').reverse().join('/');
 let data=null,busy=false,editing=null,newCampaignId=null;
 const draftProduct=$('offer-draft-product'),draftPrice=$('offer-draft-price'),draftStatus=$('offer-draft-status');
 let offerDraft=null, linkedProduct=new URLSearchParams(location.search).get('product');
 const historyStatus=$('offer-history-status'),historyList=$('offer-history-list'),historySave=$('offer-history-save');
 const currency=new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'});
 const checkedAt=new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Sao_Paulo',dateStyle:'short',timeStyle:'short'});
 let history=[],historyRequest=0;
 const button=(text,fn)=>{const b=n('button','btn btn-outline-secondary',text);b.type='button';b.onclick=fn;return b};
 const period=$('marketing-period');$('marketing-month').value=today().slice(0,7);
 async function load(payload){
  if(busy)return false;busy=true;$('marketing-save').disabled=true;$('marketing-cancel').disabled=true;$('marketing-refresh').disabled=true;period.disabled=true;
  const clearSkeleton = window.adminFeedback.skeleton('marketing-metrics');
  window.adminFeedback.set('marketing-message', payload ? 'Salvando campanha…' : 'Buscando campanhas…', 'loading');
  try{const r=await fetch('/admin/marketing-data?days='+period.value,payload?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload),cache:'no-store'}:{cache:'no-store'});const d=await r.json();if(!r.ok)throw Error(d.error||'Falha');data=d;render();window.adminFeedback.set('marketing-message',payload?'Campanha salva.':'Dados atualizados.',payload?'success':'');$('marketing-new').disabled=$('marketing-export').disabled=false;return true}
  catch(e){window.adminFeedback.set('marketing-message',payload?'':e.message);if(payload)$('marketing-error').textContent=e.message;return false}finally{clearSkeleton();busy=false;$('marketing-save').disabled=$('marketing-cancel').disabled=$('marketing-refresh').disabled=period.disabled=false}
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
 function campaigns(){if(!data)return;const root=$('marketing-campaigns'),q=$('marketing-search').value.trim().toLowerCase(),filter=$('marketing-filter').value;root.replaceChildren();
 for(const c of data.items.filter(c=>c.name.toLowerCase().includes(q)&&(filter==='all'||filter===c.status))){
  const card=n('article','marketing-campaign'),head=n('div','marketing-campaign-head');head.append(n('strong','',c.name),n('span','marketing-tag',campaignStates[c.status]));
  const link=campaignLink(location.origin,c),info=n('div','marketing-stat');info.append(n('span','',channels[c.channel]+' · '+mediums[c.medium]),n('span','',date(c.date)),n('span','',num(c.views)+' visualizações'),n('span','',num(c.clicks)+' cliques'));
  const actions=n('div','actions');actions.append(button('Copiar link',()=>copy(link)),button('Editar',()=>open(c)));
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
  if(c.caption){actions.append(button('Copiar legenda + link',()=>copy(c.caption+'\n\n'+link)));card.append(head,info,n('p','marketing-link',link),n('p','',c.caption),actions)}else card.append(head,info,n('p','marketing-link',link),actions);
  root.append(card);
  }
  if (!root.children.length) {
   const empty = n('div', 'admin-empty');
   const next = data.items.length
    ? button('Limpar filtros', () => { $('marketing-search').value = ''; $('marketing-filter').value = 'all'; campaigns(); })
    : button('Nova campanha', () => $('marketing-new').click());
   empty.append(n('p', '', data.items.length ? 'Nenhuma campanha corresponde aos filtros.' : 'Nenhuma campanha cadastrada.'), next);
   root.append(empty);
  }
 }
 function calendar(){if(!data)return;const root=$('marketing-calendar'),m=$('marketing-month').value;root.replaceChildren();for(const c of data.items.filter(c=>c.date.startsWith(m+'-')).sort((a,b)=>a.date.localeCompare(b.date))){const row=n('div','marketing-calendar-row');row.append(n('span','marketing-tag',date(c.date)),n('strong','',c.name),n('small','',campaignStates[c.status]),button('Editar',()=>open(c)));root.append(row)}if(!root.children.length)root.append(n('p','hint','Nenhuma publicação planejada para este mês.'))}
 function field(label,type,value,options=[]){const wrap=n('label','',label),input=n(type==='select'?'select':type==='textarea'?'textarea':'input','form-control');if(type==='select'){for(const [v,t] of options){const o=n('option','',t);o.value=v;input.append(o)}}else if(type!=='textarea')input.type=type;input.value=value;wrap.append(input);$('marketing-fields').append(wrap);return input}
 let inputs;
 function open(c=null,prefill=null){if(busy||!data)return;editing=c;newCampaignId=c?.id||'c-'+crypto.randomUUID().replaceAll('-','').slice(0,24);$('marketing-title').textContent=c?'Editar campanha':'Nova campanha';$('marketing-fields').replaceChildren();$('marketing-error').textContent='';
 const targetOptions=[['catalog','Catálogo completo'],...data.products.map(p=>[p.id,p.name])];if(c&& !targetOptions.some(x=>x[0]===c.target))targetOptions.push([c.target,'Produto não disponível']);
 inputs={name:field('Nome da campanha','text',c?.name||prefill?.name||''),channel:field('Canal','select',c?.channel||'instagram',Object.entries(channels)),medium:field('Tipo de divulgação','select',c?.medium||'social',Object.entries(mediums)),target:field('Destino','select',c?.target||prefill?.target||'catalog',targetOptions),status:field('Situação','select',c?.status||'planned',Object.entries(campaignStates)),date:field('Data planejada','date',c?.date||today()),caption:field('Legenda da divulgação (opcional)','textarea',c?.caption||prefill?.caption||'')};
 inputs.name.required=inputs.date.required=true;inputs.name.maxLength=100;inputs.caption.maxLength=1500;
 if(c){for(const k of ['channel','medium','target'])inputs[k].disabled=true;$('marketing-fields').append(n('p','hint','Canal, tipo e destino ficam fixos para preservar a atribuição dos links. Crie outra campanha para alterá-los.'))}
 $('marketing-dialog').showModal();
 }
 $('marketing-form').onsubmit=async e=>{e.preventDefault();if(busy)return;const campaign={id:newCampaignId};for(const [k,v] of Object.entries(inputs))campaign[k]=v.value;if(await load({campaign,version:editing?.version||0})){$('marketing-dialog').close();document.dispatchEvent(new Event('marketing-saved'))}};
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
  try{await navigator.clipboard.writeText(offerDraft.caption);window.adminFeedback.set('offer-draft-status','Legenda copiada.','success')}
  catch{$('offer-draft-caption').select();draftStatus.textContent='Selecione e copie a legenda.'}
 };
 $('offer-draft-campaign').onclick=()=>{
  if(!offerDraft)return;
  open(null,{name:('Instagram · '+offerDraft.product.name).slice(0,100),target:offerDraft.product.id,caption:offerDraft.caption});
 };
 $('offer-draft-story').onclick=()=>{
  if(!offerDraft)return;
  const draft=offerDraft,canvas=n('canvas');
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
 $('marketing-new').onclick=()=>open();$('marketing-refresh').onclick=()=>load();period.onchange=()=>load();$('marketing-search').oninput=$('marketing-filter').onchange=campaigns;$('marketing-month').onchange=calendar;
 $('marketing-export').onclick=()=>{if(!data)return;const rows=[['Campanha','Canal','Situação','Visualizações','Cliques','Período (dias)'],...data.items.map(c=>[c.name,channels[c.channel],campaignStates[c.status],c.views,c.clicks,data.days])];const url=URL.createObjectURL(new Blob(['\uFEFF',rows.map(r=>r.map(csvCell).join(';')).join('\r\n')],{type:'text/csv;charset=utf-8'}));const a=n('a');a.href=url;a.download='meccartplace-marketing.csv';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000)};
 load();
})();
