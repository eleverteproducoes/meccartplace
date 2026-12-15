const root=document.querySelector('#pacotes-campanha');
const api='/admin/campaign-packages';
const statuses={pending_review:'Pendente de revisão',approved:'Aprovado',rejected:'Rejeitado',published:'Publicado',expired:'Expirado'};
const allowedId=/^[a-zA-Z0-9_-]{1,128}$/;
function node(tag,text,cls){
 const n=document.createElement(tag);
 if(text!==undefined)n.textContent=text;
 if(cls)n.className=cls;
 return n;
}
function button(text,cls='btn btn-outline-secondary'){
 const b=node('button',text,cls);b.type='button';return b;
}
function safeLink(input){
 try{
  const u=new URL(input);
  if(u.protocol==='https:'&&!u.username&&!u.password)return u.href;
 }catch{}
 return null;
}
function date(value){
 if(value==null||value==='')return 'Não informado';
 const d=new Date(value);
 if(!Number.isFinite(+d))return 'Não informado';
 return new Intl.DateTimeFormat('pt-BR',{dateStyle:'short',timeStyle:'short',timeZone:'America/Sao_Paulo'}).format(d);
}
function money(price){
 if(!Number.isSafeInteger(price?.amount)||price.amount<=0||!/^[A-Z]{3}$/.test(price.currency||''))return 'Preço não informado';
 return new Intl.NumberFormat('pt-BR',{style:'currency',currency:price.currency}).format(price.amount/100);
}
function previewStage(label,sub,kind,id,show,image=kind==='feed'){
 const section=node('section',undefined,'cp-stage');const header=node('div',undefined,'cp-stage-title');
 header.append(node('h4',label),node('small',sub));section.append(header);
 if(!kind)return section;
 const display=node('div',undefined,'cp-media');
 const needed=image?(kind==='feed'?'capa':'imagem'):'vídeo';
 const load=button('Carregar '+needed,'btn btn-sm btn-outline-secondary');
 if(!show)display.append(node('p','Mídia indisponível.'));
 else {
  load.onclick=()=>{
   const m=node(image?'img':'video');
   if(image){m.alt='Criativo para '+label;m.decoding='async';}
   else{
    m.muted=true;m.defaultMuted=true;m.playsInline=true;m.loop=true;m.controls=true;m.preload='metadata';
    m.setAttribute('muted','');m.setAttribute('playsinline','');m.setAttribute('aria-label','Prévia de '+label);
   }
   m.addEventListener('error',()=>{display.replaceChildren(node('p','Não foi possível carregar.'),load);load.textContent='Tentar novamente';},{once:true});
   m.src=api+'/'+encodeURIComponent(id)+'/media?kind='+kind;
   display.replaceChildren(m);
  };
  display.append(load);
 }
 section.append(display);return section;
}
async function getJSON(url,init={}){
 const r=await fetch(url,{cache:'no-store',credentials:'same-origin',redirect:'error',...init,headers:{Accept:'application/json',...init.headers}});
 const data=await r.json().catch(()=>null);
 if(!r.ok||!data)throw Error(data?.error||'Não foi possível concluir a operação.');
 return data;
}
function card(item,onDecision){
 const id=item.id, staticOffer=item.format==='offer_images', article=node('article',undefined,'cp-package');
 article.dataset.packageId=id;
 const status=item.status, expired=Number.isFinite(+new Date(item.expiresAt))&&item.expiresAt!=null&&+new Date(item.expiresAt)<=Date.now();
 const reviewable=status==='pending_review'&&!expired&&Number.isSafeInteger(item.version)&&item.version>0;
 const hasMedia=item.mediaReady===true&&!expired&&['pending_review','approved'].includes(status);
 const affiliate=safeLink(item.affiliateUrl),listing=safeLink(item.listingUrl);
 const h=node('header',undefined,'cp-header'), title=node('div');
 title.append(node('small','Campanha · '+date(item.createdAt)),node('h3',item.title||'Pacote sem título'));
 h.append(title,node('span',status==='pending_review'&&expired?'Expirado':statuses[status]||'Estado não informado','cp-state'));
 const meta=node('dl',undefined,'cp-meta');
 for(const [key,value] of [['Preço registrado',money(item.price)],['Conferência',date(item.price?.checkedAt)],
  ['Fonte',item.price?.source==='official'?'Cotação oficial':item.price?.source||'Não informada'],['Confiança da loja',item.trust?.label||'Não informada'],...(item.sellerKey?[['Vendedor conferido',String(item.sellerKey)]]:[]),['Prazo da mídia',date(item.expiresAt)]]){
  const group=node('div');group.append(node('dt',key),node('dd',value));meta.append(group);
 }
 article.append(h,meta);
 if(listing){const evidence=node('p'), a=node('a','Conferir anúncio original','cp-link');a.href=listing;a.target='_blank';a.rel='noopener noreferrer';evidence.append(a);article.append(evidence);}
 const reason=item.blockedReason||(reviewable&&!hasMedia?'Falta mídia confirmada para aprovar.':reviewable&&!affiliate?'Falta link de afiliado confirmado.':null);
 if(reason)article.append(node('p',reason,'cp-notice'));
 article.append(node('p',staticOffer?'Deslize para comparar Feed e Story / WhatsApp.':'Deslize para comparar os quatro canais.','cp-mobile-tip'));
 const rail=node('div',undefined,'cp-rail'+(staticOffer?' cp-rail-offer':''));rail.tabIndex=0;rail.setAttribute('role','region');rail.setAttribute('aria-label',staticOffer?'Prévia de Feed e Story / WhatsApp':'Prévia de quatro canais');
 const feed=previewStage('Feed',staticOffer?'Imagem do Instagram':'Imagem / capa','feed',id,hasMedia);
 feed.append(node('p',money(item.price)),node('small',item.trust?.label||'Confiança não informada'));
 const reel=staticOffer?null:previewStage('Reel','Vertical · 9:16','reel',id,hasMedia);
 (reel||feed).append(node('p',item.igCaption||'Legenda não informada.','cp-caption'));
 const story=previewStage(staticOffer?'Story / WhatsApp':'Story',staticOffer?'Imagem vertical · 9:16':'Vertical · 9:16','story',id,hasMedia,staticOffer);
 story.append(node('p',affiliate?'Destino: link de afiliado conferido.':'Destino de afiliado não confirmado.'));
 const whatsapp=staticOffer?story:previewStage('WhatsApp','Pronto para copiar');
 const pre=node('p',item.whatsappCopy||'Texto não informado.','cp-caption');whatsapp.append(pre);
 if(affiliate)whatsapp.append(node('p',affiliate,'cp-link'));
 const copy=button('Copiar texto e link','btn btn-sm btn-outline-secondary');
 copy.disabled=!affiliate||!item.whatsappCopy||status!=='approved'||expired||Boolean(item.blockedReason);
 copy.title='O texto só pode ser copiado após aprovar o pacote.';
 const feedback=node('p',undefined,'cp-feedback');feedback.setAttribute('role','status');
 if(copy.disabled&&reviewable)whatsapp.append(node('small','Disponível após a aprovação.'));
 copy.onclick=async()=>{
  const raw=item.whatsappCopy.trim(), text=raw.includes(affiliate)?raw:raw+'\n\n'+affiliate;
  try{
   if(!navigator.clipboard)throw Error();
   await navigator.clipboard.writeText(text);
   feedback.textContent='Copiado. Isso não envia nem registra publicação.';
  }catch{
   const fallback=node('textarea');fallback.readOnly=true;fallback.value=text;fallback.setAttribute('aria-label','Texto e link para copiar manualmente');
   copy.after(fallback);fallback.focus();fallback.select();
   feedback.textContent='Copie manualmente o texto selecionado.';
  }
 };
 whatsapp.append(copy);rail.append(feed);
 if(reel)rail.append(reel);rail.append(story);
 if(!staticOffer)rail.append(whatsapp);article.append(rail);
 if(status==='pending_review'){
  const actions=node('div',undefined,'cp-actions'), approve=button('Aprovar campanha','btn btn-primary'),reject=button('Rejeitar / Refazer','btn btn-outline-danger');
  approve.disabled=!reviewable||!hasMedia||!affiliate||Boolean(reason);reject.disabled=!reviewable;
  approve.dataset.intent='decision';reject.dataset.intent='critical';
  approve.onclick=()=>onDecision(item,'approve',feedback,[approve,reject]);
  reject.onclick=()=>{if(confirm('Rejeitar esta versão? As mídias temporárias entram na limpeza; os originais ficam no PC.'))onDecision(item,'reject',feedback,[approve,reject]);};
  actions.append(approve,reject);article.append(actions);
 }
 if(status==='approved'&&!expired){
  const next=node('a','Abrir na Sala de Publicação','btn btn-outline-primary');
  next.href='/admin/publicacao?pacote='+encodeURIComponent(id)+'#pacotes-publicacao';
  article.append(next);
 }
 article.append(feedback);
 return article;
}
if(root){
 const focus=new URLSearchParams(location.search).get('pacote');
 const list=root.querySelector('[data-cp-list]'),status=root.querySelector('[data-cp-status]'), refresh=root.querySelector('[data-cp-refresh]');
 let loadVersion=0,pending=false;
 async function load(message=''){
  const version=++loadVersion;refresh.disabled=true;list.setAttribute('aria-busy','true');
  try{
   const data=await getJSON(api);
   if(version!==loadVersion)return;
   list.replaceChildren();
   if(data.enabled!==true){status.textContent='Fila desativada no Preview. Os originais ficam no Windows.';return;}
   const rows=Array.isArray(data.items)?data.items.filter(item=>item&&typeof item.id==='string'&&allowedId.test(item.id)&&(!focus||item.id===focus)):[];
   status.textContent=message||(rows.length?'Pacotes disponíveis para conferência.':focus?'O pacote solicitado não está nesta fila.':'Nenhum pacote neste momento.');
   list.append(...rows.map(item=>card(item,decide)));
  }catch(e){
   if(version===loadVersion){status.textContent=e.message;list.replaceChildren();}
  }finally{
   if(version===loadVersion){refresh.disabled=false;list.setAttribute('aria-busy','false');}
  }
 }
 async function decide(item,action,feedback,buttons){
  if(pending)return;
  pending=true;refresh.disabled=true;
  const states=buttons.map(b=>b.disabled);for(const b of buttons)b.disabled=true;
  try{
   await getJSON(api+'/'+encodeURIComponent(item.id)+'/decision',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,version:item.version})});
   await load(action==='approve'?'Pacote aprovado. Nada foi publicado.':'Pacote rejeitado. A limpeza da mídia temporária será processada.');
  }catch(e){
   feedback.textContent=e.message+' Atualize a fila antes de tentar novamente.';
   buttons.forEach((b,i)=>b.disabled=states[i]);
  }finally{pending=false;refresh.disabled=false;}
 }
 refresh.onclick=()=>{if(!pending)load();};
 load();
}
