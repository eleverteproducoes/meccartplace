import { linkContext,preferredLinkSelection,linkHref,publicationHref } from './editorial-paths.js';
const section=document.getElementById('links-afiliado');
if(section){
 const $=id=>section.querySelector('#'+id);
 const select=$('release-item'),affiliate=$('release-link'),listing=$('release-listing'),check=$('release-confirm'),
  form=$('release-form'),button=$('release-save'),status=$('release-status'),open=$('release-open'),
  next=$('release-shopee-next'),back=$('release-publication-next'),title=$('release-listing-label');
 const context=linkContext(location.search);
 let options=new Map(),busy=false;
 const selected=()=>options.get(select.value);
 function fill(){
  const value=selected();check.checked=false;
  affiliate.value=value?.blocked?'':value?.link||''; listing.value=value?.listing||''; listing.readOnly=value?.scope==='shopee';
  open.hidden=!value||value.blocked; if(value&&!value.blocked)open.href=value.link;else open.removeAttribute('href');
  button.disabled=busy||!value||value.blocked;check.disabled=Boolean(value?.blocked);
  const match=value&&!value.blocked&&(value.scope==='shopee'?context.campaign===value.id&&context.partner!=='mercadolivre':
   context.product===value.id&&context.partner!=='shopee');
  if(back){back.hidden=!(context.review&&match&&value.confirmed);back.href=publicationHref(context.review);}
  next.hidden=Boolean(value&&!value.blocked)||context.partner==='mercadolivre';
  next.href=linkHref({...context,register:true});
  title.textContent=value?.scope==='shopee'?'Anúncio Shopee registrado nesta campanha':'Anúncio direto do Mercado Livre';
  status.textContent=value?.blocked?'Anúncio de outro produto. O link não pode ser conferido nem publicado para esta campanha.':value?.confirmed?'Link conferido. A conferência vale por 30 dias ou até o produto ou link mudar.':
   value?.scope==='shopee'?'Abra o link Shopee, confira a variante e marque a caixa. A conferência não publica.':
   value?'Esta opção é do Mercado Livre. Para Shopee, selecione a campanha correspondente.':
   context.partner==='shopee'&&context.campaign?'O link desta campanha Shopee ainda não está disponível para conferência. Não selecionamos um anúncio do Mercado Livre.':
   'Selecione um link. Se a campanha Shopee não aparecer, registre primeiro o link de afiliado.';

 }
 function render(result,requested=''){
  const old=requested||select.value;
  const rows=[...result.products.map(x=>({...x,scope:'catalog',key:'catalog:'+x.id})),...result.shopee.map(x=>({...x,scope:'shopee',key:'shopee:'+x.id}))];
  options=new Map(rows.map(x=>[x.key,x]));
  select.replaceChildren(new Option('Selecione o link',''),...rows.map(x=>new Option((x.scope==='shopee'?'Shopee · campanha · ':'Mercado Livre · vitrine · ')+x.name+(x.blocked?' · bloqueado: anúncio de outro produto':x.confirmed?' · conferido':' · pendente'),x.key)));
  if(options.has(old))select.value=old;
  else {
   select.value=preferredLinkSelection(context,options);
  }
  fill();
 }
 async function request(body,requested=''){
  if(busy)return;busy=true;button.disabled=true;select.disabled=true;status.textContent='Consultando a conferência…';
  try{
   const response=await fetch('/admin/affiliate-link-guard',{cache:'no-store',headers:{Accept:'application/json',...(body?{'Content-Type':'application/json'}:{})},
    ...(body?{method:'POST',body:JSON.stringify(body)}:{})});
   const result=await response.json();
   if(!response.ok){
    if(['wrong_partner','shopee_pending','listing_changed'].includes(result.code))next.hidden=false;
    throw Error(result.error||'A conferência está indisponível.');
   }
   render(result,requested);
   if(body)status.textContent=selected()?.confirmed?'Link conferido. A publicação continua manual.':
    'A confirmação não apareceu na lista. Atualize antes de continuar.';

  }catch(e){status.textContent=e.message;}finally{busy=false;button.disabled=!selected()||selected().blocked;select.disabled=false;}
 }
 select.onchange=fill;
 $('release-refresh').onclick=()=>request();
 document.addEventListener('shopee-link-registered',e=>request(undefined,'shopee:'+e.detail));
 form.addEventListener('invalid',e=>{
  if(e.target===check)status.textContent='Marque a caixa depois de conferir o link, destino e variante.';
  if(e.target===listing)status.textContent='Preencha o anúncio direto completo, começando com https://.';
 },true);
 form.onsubmit=e=>{
  e.preventDefault();const v=selected();if(!v||v.blocked)return;
  request({action:'verify',scope:v.scope,productId:v.productId||v.id,campaignId:v.scope==='shopee'?v.id:undefined,
   link:v.link,listing:listing.value.trim(),confirmed:check.checked});
 };
 request();
}
