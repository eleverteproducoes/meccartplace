const el=name=>document.getElementById('redmi-manual-'+name);
const root=el('pilot'), check=el('check'), prepare=el('prepare');
const endpoint='/admin/redmi-manual-pilot';
let data, busy=false, timer;
const clock=new Intl.DateTimeFormat('pt-BR',{hour:'2-digit',minute:'2-digit',timeZone:'America/Sao_Paulo'});
const money=new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'});
function say(text){el('status').textContent=text;}
async function get(body){
 const response=await fetch(endpoint,{cache:'no-store',headers:{Accept:'application/json',...(body?{'Content-Type':'application/json'}:{})},...(body?{method:'POST',body:JSON.stringify(body)}:{})});
 const result=await response.json();
 if(!response.ok)throw Object.assign(Error(result.error||'Não foi possível concluir.'),{status:response.status});
 return result;
}
function clearCopy(){
 el('copy').hidden=true;
 for(const key of ['ig','story','wa'])el(key).value='';
}
function render(value){
 data=value;clearTimeout(timer);clearCopy();
 const pilot=value.pilot, receipt=value.receipt;
 el('links').hidden=!pilot;check.hidden=!pilot||!!receipt;prepare.hidden=!receipt;
 if(!pilot){say('Piloto retido: confira se a campanha editorial do Redmi e o link Shopee estão confirmados, e se não há outra campanha ativa.');return;}
 el('listing').href=pilot.listing;el('affiliate').href=pilot.link;
 el('variant').options[1]=new Option(pilot.variant,pilot.variant);
 if(receipt){
  say('Conferido manualmente: '+money.format(receipt.price/100)+' · válido até '+clock.format(receipt.expiresAt)+' (Brasília). Nada publicado.');
  timer=setTimeout(()=>{prepare.reset();check.reset();render({...value,receipt:null});say('A conferência expirou. Abra o anúncio e confira novamente.');},Math.max(receipt.expiresAt-Date.now(),0));
 }else say('Confira a variante preta no anúncio e registre o preço sem cupom. O valor não aparece no texto da publicação.');
}
async function run(form,job){
 if(busy)return;
 const button=form?.querySelector('button');
 busy=true;if(button)button.disabled=true;
 try{await job();}
 catch(error){
  clearCopy();
  if(error.status===409){try{render(await get());}catch{data=null;prepare.hidden=true;check.hidden=true;}}
  say(error.message);
 }finally{busy=false;if(button)button.disabled=false;}
}
if(root){
 // Keep the closed card free of additional requests during normal queue work.
 const load=()=>run(null,async()=>render(await get()));
 root.addEventListener('toggle',()=>{if(root.open)load();});
 if(new URLSearchParams(location.search).get('piloto')==='redmi'){
  root.open=true;
  requestAnimationFrame(()=>{root.scrollIntoView({block:'start'});root.querySelector('summary').focus({preventScroll:true});});
 }
 check.addEventListener('submit',event=>{
  event.preventDefault();
  run(check,async()=>{
   if(!data?.pilot)return;
   render(await get({action:'check',token:data.pilot.token,variant:el('variant').value,
    price:el('price').value,confirmed:el('checked').checked}));
   check.reset();prepare.reset();
  });
 });
 prepare.addEventListener('submit',event=>{
  event.preventDefault();
  run(prepare,async()=>{
   if(!data?.receipt)return;
   const copy=await get({action:'prepare',token:data.pilot.token,receipt:data.receipt.id,approved:true,priceFreeMedia:el('media').checked});
   if(copy.expiresAt<=Date.now())throw Object.assign(Error('A conferência expirou. Confira novamente.'),{status:409});
   el('ig').value=copy.instagram;el('story').value=copy.storyLink;el('wa').value=copy.whatsapp;
   el('copy').hidden=false;
   say('Textos prontos para copiar até '+clock.format(copy.expiresAt)+' (Brasília). Nenhum envio foi feito.');
  });
 });
 for(const key of ['ig','story','wa'])el(key).addEventListener('focus',event=>event.currentTarget.select());
}
