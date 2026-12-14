const section=document.getElementById('links-afiliado');
if(section){
 const $=id=>section.querySelector('#'+id);
 const select=$('release-item'),affiliate=$('release-link'),listing=$('release-listing'),check=$('release-confirm'),
  form=$('release-form'),button=$('release-save'),status=$('release-status'),open=$('release-open');
 let options=new Map(),busy=false;
 const selected=()=>options.get(select.value);
 function fill(){
  const value=selected();check.checked=false;
  affiliate.value=value?.link||''; listing.value=value?.listing||''; listing.readOnly=value?.scope==='shopee';
  open.hidden=!value; if(value)open.href=value.link;else open.removeAttribute('href');
  button.disabled=busy||!value;
  if(value)status.textContent=value.confirmed?'Link conferido. A conferência vale por 30 dias ou até o produto ou link mudar.':'A divulgação fica bloqueada até a conferência.';
 }
 function render(result){
  const old=select.value;
  const rows=[...result.products.map(x=>({...x,scope:'catalog',key:'catalog:'+x.id})),...result.shopee.map(x=>({...x,scope:'shopee',key:'shopee:'+x.id}))];
  options=new Map(rows.map(x=>[x.key,x]));
  select.replaceChildren(new Option('Selecione o link',''),...rows.map(x=>new Option((x.scope==='shopee'?'Shopee · ':'Vitrine · ')+x.name+(x.confirmed?' · conferido':' · pendente'),x.key)));
  if(options.has(old))select.value=old;
  else {
   const q=new URLSearchParams(location.search),shoot='shopee:'+q.get('campanha'),store='catalog:'+q.get('produto');
   if(options.has(shoot))select.value=shoot;
   else if(options.has(store))select.value=store;
  }
  fill();
 }
 async function request(body){
  if(busy)return;busy=true;button.disabled=true;select.disabled=true;status.textContent='Consultando a conferência…';
  try{
   const response=await fetch('/admin/affiliate-link-guard',{cache:'no-store',headers:{Accept:'application/json',...(body?{'Content-Type':'application/json'}:{})},
    ...(body?{method:'POST',body:JSON.stringify(body)}:{})});
   const result=await response.json();
   if(!response.ok)throw Error(result.error||'A conferência está indisponível.');
   render(result);
   if(!selected())status.textContent='Selecione o link a conferir.';
   else if(body)status.textContent='Link conferido. A publicação continua manual.';
  }catch(e){status.textContent=e.message;}finally{busy=false;button.disabled=!selected();select.disabled=false;}
 }
 select.onchange=fill;
 $('release-refresh').onclick=()=>request();
 form.onsubmit=e=>{
  e.preventDefault();const v=selected();if(!v)return;
  request({action:'verify',scope:v.scope,productId:v.productId||v.id,campaignId:v.scope==='shopee'?v.id:undefined,
   link:v.link,listing:listing.value.trim(),confirmed:check.checked});
 };
 request();
}
