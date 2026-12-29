import { linkContext,preferredLinkSelection,linkHref,publicationHref } from './editorial-paths.js';
const section=document.getElementById('links-afiliado');
if(section){
 const $=id=>section.querySelector('#'+id);
 const select=$('release-item'),affiliate=$('release-link'),listing=$('release-listing'),check=$('release-confirm'),
  form=$('release-form'),button=$('release-save'),status=$('release-status'),open=$('release-open'),
  next=$('release-shopee-next'),back=$('release-publication-next'),title=$('release-listing-label');
 const context=linkContext(location.search);
 let options=new Map(),busy=false,auditReady=false;
 const formatTime=new Intl.DateTimeFormat('pt-BR',{dateStyle:'short',timeStyle:'short',timeZone:'America/Sao_Paulo'});
 const auditDetails=document.createElement('details'),auditTitle=document.createElement('summary'),auditList=document.createElement('ul');
 auditDetails.hidden=true;auditTitle.textContent='Histórico de recibos de vínculo (até 30)';auditDetails.append(auditTitle,auditList);section.append(auditDetails);
 function renderAudit(rows){
  auditDetails.hidden=!auditReady;
  const values=Array.isArray(rows)?rows.slice(0,30):[];
  auditList.replaceChildren(...values.map(row=>{
   const li=document.createElement('li');
   const method=row.method==='browser_manual'?'Fila de Hoje':'Marketing';
   li.textContent=formatTime.format(row.verified_at)+' · '+method+' · '+row.product_id+' · recibo '+row.id;
   const detail=document.createElement('details'),summary=document.createElement('summary'),p=document.createElement('p');
   summary.textContent='Identidade e evidência';p.textContent='Sessão: '+row.actor+' | revisão '+row.site_revision+' | link '+row.link+' | anúncio '+row.listing+' | observação '+row.observation;
   p.style.overflowWrap='anywhere';detail.append(summary,p);li.append(detail);return li;
  }));
  if(!values.length){const li=document.createElement('li');li.textContent='Nenhum recibo humano C4 registrado. Vínculos anteriores não são retroatribuídos.';auditList.append(li);}
 }
 const selected=()=>options.get(select.value);
 function fill(){
  const value=selected();check.checked=false;
  affiliate.value=value?.blocked?'':value?.link||''; listing.value=value?.listing||''; listing.readOnly=value?.scope==='shopee';
  open.hidden=!value||value.blocked; if(value&&!value.blocked)open.href=value.link;else open.removeAttribute('href');
  button.disabled=busy||!auditReady||!value?.observation||value.blocked;check.disabled=Boolean(value?.blocked);
  const match=value&&!value.blocked&&(value.scope==='shopee'?context.campaign===value.id&&context.partner!=='mercadolivre':
   context.product===value.id&&context.partner!=='shopee');
  if(back){back.hidden=!(context.review&&match&&value.confirmed);back.href=publicationHref(context.review);}
  next.hidden=Boolean(value&&!value.blocked)||context.partner==='mercadolivre';
  next.href=linkHref({...context,register:true});
  title.textContent=value?.scope==='shopee'?'Anúncio Shopee registrado nesta campanha':'Anúncio direto do Mercado Livre';
  status.textContent=value?.blocked?'Anúncio de outro produto. O link não pode ser conferido nem publicado para esta campanha.':value?.confirmed?(value.receipt?'Link conferido com recibo humano. A conferência vale por 30 dias ou até o produto ou link mudar.':
   'Vínculo histórico válido, sem recibo de identidade C4. Nenhum responsável presumido.'):!auditReady?'Migration 010 de recibos pendente. Nenhum novo vínculo pode ser confirmado.':
   value?.scope==='shopee'?'Abra o link Shopee, confira a variante e marque a caixa. A conferência não publica.':
   value?'Esta opção é do Mercado Livre. Para Shopee, selecione a campanha correspondente.':
   context.partner==='shopee'&&context.campaign?'O link desta campanha Shopee ainda não está disponível para conferência. Não selecionamos um anúncio do Mercado Livre.':
   'Selecione um link. Se a campanha Shopee não aparecer, registre primeiro o link de afiliado.';

 }
 function render(result,requested=''){
  const old=requested||select.value;
  auditReady=result.auditReady===true;renderAudit(result.receiptHistory);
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
    if(response.status===409){const current=selected();if(current)current.observation='';check.checked=false;}
    if(['wrong_partner','shopee_pending','listing_changed'].includes(result.code))next.hidden=false;
    throw Error(result.error||'A conferência está indisponível.');
   }
   render(result,requested);
   if(body)status.textContent=selected()?.confirmed?'Link conferido. A publicação continua manual.':
    'A confirmação não apareceu na lista. Atualize antes de continuar.';

  }catch(e){status.textContent=e.message;}finally{busy=false;button.disabled=!auditReady||!selected()?.observation||selected().blocked;select.disabled=false;}
 }
 select.onchange=fill;
 $('release-refresh').onclick=()=>request();
 document.addEventListener('shopee-link-registered',e=>request(undefined,'shopee:'+e.detail));
 form.addEventListener('invalid',e=>{
  if(e.target===check)status.textContent='Marque a caixa depois de conferir o link, destino e variante.';
  if(e.target===listing)status.textContent='Preencha o anúncio direto completo, começando com https://.';
 },true);
 form.onsubmit=e=>{
  e.preventDefault();const v=selected();if(!auditReady||!v?.observation||v.blocked)return;
  request({action:'verify',scope:v.scope,productId:v.productId||v.id,campaignId:v.scope==='shopee'?v.id:undefined,
   link:v.link,observation:v.observation,listing:listing.value.trim(),confirmed:check.checked});
 };
 request();
}
