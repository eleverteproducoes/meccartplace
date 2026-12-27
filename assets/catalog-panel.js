import {catalogState,catalogPrice,paginate,priceSources} from './catalog-panel-model.js';
const id=x=>document.getElementById(x), el=(tag,cls,text)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text!==undefined)e.textContent=text;return e};
const button=(label,cb,cls='btn btn-outline-secondary')=>{const b=el('button',cls,label);b.type='button';b.onclick=cb;return b};
const norm=v=>String(v??'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().trim();
const money=new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'});
const date=new Intl.DateTimeFormat('pt-BR',{dateStyle:'short',timeStyle:'short',timeZone:'America/Sao_Paulo'});
async function read(url){try{const r=await fetch(url,{cache:'no-store',signal:AbortSignal.timeout(15000)});return r.ok?await r.json():null}catch{return null}}
export function mountCatalogPanel({getSite,getPublished,selection,open,toggle,remove,validImage,productError,bulkState}){
 let page=1,quotes=new Map(),serial=0,loading=false,expiryTimer;
 const stateKey='meccartplace:catalog-filters:v1',search=id('product-search'),filter=id('product-filter'),target=id('items');
 try{const v=JSON.parse(sessionStorage.getItem(stateKey)||'null');if(v){search.value=String(v.search||'');if([...filter.options].some(o=>o.value===v.filter))filter.value=v.filter;page=Number.isSafeInteger(v.page)?v.page:1}}catch{}
 function saveFilters(){try{sessionStorage.setItem(stateKey,JSON.stringify({search:search.value,filter:filter.value,page}))}catch{}}
 const status=p=>catalogState(p,getPublished()?.products??[]);
 const price=p=>catalogPrice(p,getPublished()?.products?.find(x=>x.id===p.id),quotes.get(p.id));
 function matching(){
  const q=norm(search.value),f=filter.value;
  return (getSite()?.products||[]).filter(p=>norm(p.name+' '+p.category).includes(q)&&(f==='all'||(f==='stale'?price(p).state==='stale':f==='no_local_media'?!String(p.image||'').startsWith('/media/'):f==='visible'?p.visible:status(p)===f)));
 }
 function reset(){page=1;saveFilters()}
 function setFilter(f){filter.value=f;selection.clear();reset();render()}
 for(const b of document.querySelectorAll('[data-catalog-filter]'))b.onclick=()=>setFilter(filter.value===b.dataset.catalogFilter?'all':b.dataset.catalogFilter);
 function render(){
  if(!getSite())return;
  clearTimeout(expiryTimer);
  const products=getSite().products,filtered=matching(),paged=paginate(filtered,page);page=paged.page;saveFilters();
  for(const b of document.querySelectorAll('[data-catalog-filter]')){
   b.querySelector('strong').textContent=String(products.filter(p=>status(p)===b.dataset.catalogFilter).length);
   b.setAttribute('aria-pressed',String(b.dataset.catalogFilter===filter.value));
  }
  id('catalog-count').textContent=filtered.length+' de '+products.length+' produtos';
  id('catalog-page-label').textContent='Página '+paged.page+' de '+paged.pages+(filtered.length?' · '+((page-1)*10+1)+'–'+Math.min(page*10,filtered.length):'');
  id('catalog-prev').disabled=page<=1;id('catalog-next').disabled=page>=paged.pages;
  target.replaceChildren();
  for(const p of paged.rows){
   const row=el('div','studio-product-row'),check=el('input');check.type='checkbox';check.checked=selection.has(p.id);check.setAttribute('aria-label','Selecionar '+p.name);check.onchange=()=>{check.checked?selection.add(p.id):selection.delete(p.id);bulkState()};
   const item=el('div','catalog-product'),img=el('img','product-thumbnail');img.alt='';if(validImage(p.image))img.src=p.image;
   const name=el('div','product-label');name.append(el('strong','',p.name||'Novo produto'),el('small','',p.category||'Sem categoria'));item.append(img,name);
   const q=price(p),qbox=el('div','catalog-price'),tag=el('span','',q.label);tag.dataset.priceState=q.state;
   qbox.append(el('strong','',q.amount===null?'—':money.format(q.amount/100)),tag);
   if(q.checkedAt)qbox.append(el('small','',date.format(q.checkedAt)+' · '+priceSources[q.source]));
   if(q.reason)qbox.append(el('small','',q.reason));
   const state=status(p),st=el('div','catalog-situation'),badge=el('span','product-state',({published:'Publicado',draft:'Rascunho',hidden:'Oculto'})[state]);badge.dataset.state=state;st.append(badge);
   if(state==='draft')st.append(el('small','',p.visible?'Visível no rascunho':'Oculto'));
   if(productError(p))st.append(el('small','', 'Dados incompletos'));
   const act=el('div','catalog-row-menu'),menu=el('details','catalog-actions-more'),summary=el('summary','','Mais'),options=el('div','catalog-dropdown');
   summary.setAttribute('aria-label','Mais ações: '+p.name);
   options.append(button(p.visible?'Ocultar da vitrine':'Exibir na vitrine',()=>{menu.open=false;toggle(p.id)}),button('Excluir produto',()=>{menu.open=false;remove(p.id)},'btn btn-outline-danger'));
   menu.append(summary,options);act.append(button('Editar',()=>open(p.id)),menu);
   row.append(check,item,qbox,st,act);target.append(row);
  }
  if(!paged.rows.length)target.append(el('p','hint','Nenhum produto encontrado.'));
  const now=Date.now(),next=Math.min(...products.map(p=>price(p).expires).filter(e=>e>now));
  if(Number.isFinite(next))expiryTimer=setTimeout(render,Math.max(1,next-now+10));
  bulkState();
 }
 id('catalog-prev').onclick=()=>{page--;render()};id('catalog-next').onclick=()=>{page++;render()};
 async function load(){
  loading=true;const run=++serial,base=getPublished(),old=new Map(quotes);id('catalog-price-refresh').disabled=true;id('catalog-price-status').textContent='Consultando registros existentes…';
  const [health,publicOffers]=await Promise.all([read('/admin/offer-health'),read('/api/offers')]);
  const next=new Map();
  for(const p of base.products){
   const h=health?.offers?.find(o=>o.id===p.id&&o.link===p.link);
   const r=publicOffers?.radar?.[p.id];const official=publicOffers?.offers?.[p.id];
   const previous=old.get(p.id)?.link===p.link?old.get(p.id):null;
   const same=official?.link===p.link?{source:'official',amount:Math.round(official.price*100),checkedAt:official.checkedAt}:null;
   // Failed reads preserve earlier evidence timestamps, never mark them current.
   const prior=previous?catalogPrice(p,p,previous):null;
   next.set(p.id,{link:p.link,health:h||null,radar:r?.link===p.link?r:(!publicOffers?previous?.radar:null),official:same||previous?.official||null,prior:prior?.amount?prior:null});
  }
  const items=base.products.filter(p=>p.visible&&next.get(p.id)?.health?.source!=='official');
  const historical=new Map();
  for(let i=0;i<items.length;i+=4)await Promise.all(items.slice(i,i+4).map(async p=>{
   const result=await read('/admin/offer-history?product='+encodeURIComponent(p.id)+'&days=90');
   const r=result?.rows?.filter(x=>x.source==='official'&&Number.isSafeInteger(x.checked_at)&&x.checked_at<=Date.now()&&Number.isSafeInteger(x.amount)&&x.amount>0).sort((a,b)=>b.checked_at-a.checked_at)[0];
   if(r)historical.set(p.id,{source:'official',amount:r.amount,checkedAt:r.checked_at});
  }));
  // This legacy history endpoint identifies products by ID only; reject results if the published revision changed while loading.
  if(historical.size){
   const fresh=await read('/admin/site');
   if(fresh?.revision===base.revision)for(const [pid,record] of historical){
    const entry=next.get(pid);if(entry&&fresh.products?.some(p=>p.id===pid&&p.link===entry.link)&&(!entry.official||entry.official.checkedAt<record.checkedAt))entry.official=record;
   }
  }
  if(run===serial){quotes=next;id('catalog-price-status').textContent=health&&publicOffers?'Última conferência de cada anúncio. Valores sem cotação válida não são preços atuais.':'Parte das consultas falhou. Datas anteriores mantidas; nenhuma validade foi renovada.';loading=false;id('catalog-price-refresh').disabled=false;render()}
 }
 id('catalog-price-refresh').onclick=load;
 return {render,matching,reset,load};
}
