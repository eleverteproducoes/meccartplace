const root=document.getElementById('historico-publicacao');
if(root){
 const $=id=>document.getElementById(id),date=new Intl.DateTimeFormat('pt-BR',{dateStyle:'medium',timeStyle:'short',timeZone:'America/Sao_Paulo'});
 const kinds={organic_editorial:'Editorial',campaign_draft:'Oferta',social_creative:'Story / Reel',studio:'Estúdio 9:16'};
 const states={awaiting_review:'Em revisão',pending_review:'Em revisão',voting:'Em votação',approved:'Aprovada',
  reviewed:'Revisada',applied:'Aplicada à campanha',rejected:'Rejeitada',vetoed:'Vetada',archived:'Arquivada',published:'Envio registrado',
  recorded:'Envio registrado',deleted:'Retirada do painel',held:'Retida',draft:'Rascunho',unchanged:'Sem mudança'};
 const labels={title:'Título',caption:'Legenda',product:'Produto / variante',link:'Link da peça',price:'Preço',photo:'Imagem',
  hook:'Chamada',cta:'Convite',scenes:'Roteiro',sources:'Fontes',facts:'Informações do produto',audience:'Público',caution:'Ressalva',
  format:'Formato',campaign:'Campanha',day:'Data da oferta'};
 let items=[],events=[],current='',ticket=0,selected='',error='';
 const stage=$('pt-stage'),listing=$('pt-list'),search=$('pt-search'),filter=$('pt-filter'),status=$('pt-status'),refresh=$('pt-refresh');
 const norm=text=>String(text).normalize('NFD').replace(/\p{Diacritic}/gu,'').toLowerCase();
 const el=(tag,text,css)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(css)e.className=css;return e;};
 const when=t=>Number.isFinite(t)&&t>0?date.format(t):'Data não registrada';
 const readable=status=>states[status]||'Estado registrado';
 const typeOf=item=>kinds[item.kind]||'Publicação';
 function highlight(before,after,value){
  if(!value)return el('p','Não registrado','pt-empty-value');
  const p=el('p',undefined,'pt-value');
  if(!before||!after){p.append(el('mark',value));return p;}
  let prefix=0,suffix=0;
  while(prefix<before.length&&prefix<after.length&&before[prefix]===after[prefix])prefix++;
  while(suffix<before.length-prefix&&suffix<after.length-prefix&&before[before.length-suffix-1]===after[after.length-suffix-1])suffix++;
  const end=value.length-suffix;
  if(prefix)p.append(document.createTextNode(value.slice(0,prefix)));
  if(end>prefix)p.append(el('mark',value.slice(prefix,end)));
  if(suffix)p.append(document.createTextNode(value.slice(end)));
  return p;
 }
 function compare(change){
  const row=el('section',undefined,'pt-diff'),grid=el('div',undefined,'pt-compare-grid');
  row.append(el('h4',change.label));
  for(const [field,label] of [['before','Antes'],['after','Depois']]){
   const side=el('div',undefined,'pt-side pt-'+field);
   side.append(el('span',label,'pt-side-label'));
   if(change.key==='photo'&&/^\/media\/[a-f0-9]{64}\.webp$/.test(change[field])){
    const img=el('img',undefined,'pt-photo');img.loading='lazy';img.decoding='async';img.alt='Imagem da peça · '+label;img.src=change[field];
    img.addEventListener('error',()=>img.remove(),{once:true});side.append(img);
   }
   side.append(highlight(change.before,change.after,change[field]));grid.append(side);
  }
  row.append(grid);return row;
 }
 function snapshot(values){
  const details=el('details',undefined,'pt-snapshot');details.append(el('summary','Ver dados da versão'));
  const dl=el('dl',undefined,'pt-data');
  for(const [k,v] of Object.entries(values))if(v){dl.append(el('dt',labels[k]||k),el('dd',v));}
  details.append(dl);return details;
 }
 function activeEvent(event){
  const view=el('article',undefined,'pt-inspector');
  if(event.event==='attempt'){
   const status=event.status==='published'?'Meta confirmou o identificador':event.status==='not-sent'?'Pedido de publicação não enviado':'Resultado não confirmado · não repetir';
   view.append(el('span','Tentativa Instagram','pt-chip'),el('h3',status),el('p',when(event.at),'pt-muted'),el('p',event.actor?'Responsável: '+event.actor+'…':'Responsável não registrado','pt-muted'));
   if(event.receiptFingerprint)view.append(el('p','Recibo '+event.receiptFingerprint.slice(0,16)+'…','pt-muted'));
   if(event.providerMedia)view.append(el('p','Identificador Meta: '+event.providerMedia,'pt-muted'));
   const payload=snapshot({caption:event.caption,link:event.link,'Anúncio':event.listing,format:event.channel});payload.open=true;view.append(payload);return view;
  }
  if(event.event==='sent'){
   view.append(el('span','Envio registrado manualmente','pt-chip'),el('h3','Material informado no envio'),el('p',when(event.at),'pt-muted'));
   view.append(el('p','Este registro é do painel; não verifica a publicação na rede.','pt-muted'));
   view.append(el('p',event.actor?'Responsável: '+event.actor+'…':'Registro antigo: responsável não comprovado.','pt-muted'));
   if(event.receiptFingerprint)view.append(el('p','Recibo '+event.receiptFingerprint.slice(0,16)+'…','pt-muted'));
   if(event.materialKnown){
    const payload=snapshot({caption:event.caption,link:event.link,format:event.channel});payload.open=true;view.append(payload);
   }else view.append(el('p','O registro antigo não guardou a legenda nem o link daquele envio. A versão atual não é usada para preencher a lacuna.','pt-muted'));
   return view;
  }
  view.append(el('span',readable(event.status),'pt-chip'),el('h3',event.title),el('p',when(event.at),'pt-muted'));
  if(!event.decisionTimeKnown)view.append(el('p','Versão já existente quando a captura começou. A data mostrada é da versão, não da decisão.','pt-muted'));
  if(event.beforeStatus&&event.beforeStatus!==event.status)view.append(el('p',readable(event.beforeStatus)+' → '+readable(event.status),'pt-transition'));
  if(event.changes.length){
   view.append(el('div',event.changes.length+' campo(s) alterado(s)','pt-diff-count'));
   for(const change of event.changes)view.append(compare(change));
  }else view.append(el('p',event.baseline?'Ponto de partida: não há uma versão anterior registrada para comparar.':'Não houve mudança nos campos da peça entre estas duas versões.','pt-muted'));
  view.append(snapshot(event.snapshot||{}));
  return view;
 }
 function dotTitle(e){
  if(e.event==='sent')return 'Envio registrado';
  if(e.event==='attempt')return 'Tentativa Instagram';
  if(e.event==='observed')return 'Versão existente';
  if(e.event==='created')return 'Versão criada';
  return e.changes.length?e.changes.length+' alteração(ões)':readable(e.status);
 }
 function paintStage(truncated=false){
  stage.replaceChildren();
  const piece=items.find(i=>i.id===current);
  if(!piece||!events.length){stage.append(el('p',error||'Não há versões registradas para esta seleção.','pt-muted'));return;}
  const top=el('div',undefined,'pt-detail-title');
  top.append(el('div',typeOf(piece),'pt-kicker'),el('h3',piece.title),el('p',events.length+' evento(s) mostrado(s) · escolha uma data para comparar.','pt-muted'));
  if(truncated)top.append(el('p','Mostrando as versões mais recentes. O primeiro item mostrado não tem a comparação anterior nesta janela.','pt-muted'));
  const tabs=el('div',undefined,'pt-track');tabs.setAttribute('role','group');tabs.setAttribute('aria-label','Versões e eventos da publicação');
  const inspector=el('div',undefined,'pt-inspector-wrap');
  function choose(id){
   selected=id;
   for(const b of tabs.querySelectorAll('button'))b.setAttribute('aria-pressed',String(b.dataset.ptEvent===id));
   inspector.replaceChildren(activeEvent(events.find(e=>e.id===id)));
  }
  for(const e of events){
   const b=el('button',undefined,'pt-event');b.type='button';b.dataset.ptEvent=e.id;
   b.append(el('strong',dotTitle(e)),el('span',when(e.at)));
   b.onclick=()=>choose(e.id);tabs.append(b);
  }
  stage.append(top,tabs,inspector);
  choose(events.some(e=>e.id===selected)?selected:events[0].id);
 }
 function paintList(){
  const query=norm(search.value.trim()),kind=filter.value;listing.replaceChildren();
  for(const item of items.filter(i=>(!kind||i.kind===kind)&&(!query||norm(i.title+' '+typeOf(i)).includes(query)))){
   const button=el('button',undefined,'pt-piece');button.type='button';button.setAttribute('aria-pressed',String(current===item.id));
   button.append(el('span',typeOf(item),'pt-kicker'),el('strong',item.title),el('span',readable(item.status)+' · '+item.eventCount+' registro(s)','pt-piece-meta'));
   button.onclick=()=>load(item.id);listing.append(button);
  }
  if(!listing.children.length)listing.append(el('p','Nenhuma publicação encontrada.','pt-muted'));
 }
 async function load(id=''){
  const run=++ticket;refresh.disabled=true;status.textContent='Buscando versões registradas…';error='';
  try{
   const response=await fetch('/admin/publication-timeline'+(id?'?id='+encodeURIComponent(id):''),{cache:'no-store',headers:{Accept:'application/json'}});
   const data=await response.json();
   if(!response.ok)throw Error(data.error||'Não foi possível carregar o histórico.');
   if(run!==ticket)return;
   items=data.items;events=data.events;if(current!==data.selected)selected='';current=data.selected;
   paintList();paintStage(data.truncated);
   status.textContent=data.focusFound===false?'O material solicitado não tem histórico guardado.':'Dados do painel, com origem e horário em cada evento.';
  }catch(e){
   if(run!==ticket)return;
   error=e.message;events=[];paintStage();status.textContent=e.message;
  }finally{if(run===ticket)refresh.disabled=false;}
 }
 refresh.onclick=()=>load(current);
 search.oninput=filter.onchange=paintList;
 const initial=new URLSearchParams(location.search).get('revisao');
 document.addEventListener('admin-workspace-change',event=>{if(event.detail==='historico-publicacao')load(current||initial||'');});
 if(location.hash==='#historico-publicacao')load(initial||'');
}
