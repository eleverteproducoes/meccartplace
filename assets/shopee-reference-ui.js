import { scanShopeeCsv,scanShopeeCatalog } from './shopee-reference-csv.js';
function canonical(value){
 try{
  const raw=new URL(value);
  const match=raw.pathname.match(/^\/product\/(\d+)\/(\d+)\/?$/)||raw.pathname.match(/-i\.(\d+)\.(\d+)\/?$/);
  return match&&raw.protocol==='https:'&&['shopee.com.br','www.shopee.com.br'].includes(raw.hostname)&&!raw.username&&!raw.password&&!raw.port
   ?'https://shopee.com.br/product/'+match[1]+'/'+match[2]:'';
 }catch{return '';}
}
const root=document.querySelector('#feed-referencia');
if(root){
 const el=x=>root.querySelector(x), status=el('[role=status]'), product=el('select'), listing=el('input[type=url]');
 const details=el('[data-reference]'), form=el('form'), input=el('input[type=file]');
 let catalog=[], ref=null, busy=false;
 const api=async(method='GET',data)=>{
  const url='/admin/shopee-reference'+(method==='GET'&&data?'?product='+encodeURIComponent(data):'');
  const r=await fetch(url,{method,...(method==='POST'?{headers:{'Content-Type':'application/json'},body:JSON.stringify(data)}:{})});
  if(!r.ok)throw Error((await r.json().catch(()=>null))?.error||'Não foi possível abrir a referência.');
  return r;
 };
 const option=(value,label)=>Object.assign(document.createElement('option'),{value,textContent:label});
 async function load(){
  ref=product.value?(await (await api('GET',product.value)).json()).reference:null;
  details.hidden=!ref;
  if(!ref)return;
  el('[data-ad]').textContent=ref.title+' · '+ref.seller+' · '+new Date(ref.collected_at).toLocaleString('pt-BR');
  el('[data-models]').textContent=ref.models?'Variantes no feed: '+ref.models:'O feed não trouxe variantes descritas. Confira no anúncio.';
  el('[data-listing]').href=ref.listing;
  el('[data-image]').replaceChildren(...ref.images.map((image,i)=>option(image,'Foto '+(i+1))));
  el('[data-view-image]').href=el('[data-image]').value;
  el('[data-rights]').value=ref.rights;
  el('[data-confirm]').checked=false;
  el('[data-stage]').textContent=ref.proposed_at?'Encaminhada ao Conselho; veja a fila de revisão.':ref.approved_image?'Foto preparada para Caio; nenhuma publicação automática.':'Foto candidata; sem permissão registrada.';
  el('[data-revoke]').hidden=!ref.approved_image;
  el('[data-prepare]').hidden=!!ref.approved_image;
 }
 async function run(fn){
  if(busy)return;
  busy=true;const controls=[...root.querySelectorAll('input,select,button')]; controls.forEach(x=>x.disabled=true);
  try{await fn();}catch(e){status.textContent=e.message;}finally{controls.forEach(x=>x.disabled=false);busy=false;}
 }
 product.addEventListener('change',()=>run(async()=>{
  const link=catalog.find(x=>x.id===product.value)?.link||'';
  listing.value=/^https:\/\/(?:www\.)?shopee\.com\.br\//i.test(link)?link:'';
  await load(); status.textContent='';
 }));
 el('[data-image]').addEventListener('change',()=>{el('[data-view-image]').href=el('[data-image]').value;});
 form.addEventListener('submit',e=>{e.preventDefault();void run(async()=>{
  const file=input.files?.[0];
  if(!file||!product.value)throw Error('Escolha o produto e o CSV do Feed 2.');
  const target=canonical(listing.value);
  if(!target)throw Error('Informe o link direto do anúncio Shopee, não o link curto.');
  status.textContent='Lendo o CSV neste aparelho…';
  const result=await scanShopeeCsv(file,target);
  if(!result.reference)throw Error('Anúncio ausente neste arquivo ('+result.rows.toLocaleString('pt-BR')+' linhas lidas).');
  await api('POST',{action:'import',productId:product.value,listing:target,...result.reference});
  await load();status.textContent='Referência guardada para os agentes. Nenhum preço, foto ou link da vitrine foi alterado.';
 });});
 el('[data-batch]').addEventListener('click',()=>run(async()=>{
  const file=input.files?.[0];
  if(!file)throw Error('Escolha o CSV do Feed 2.');
  const links=new Map(),duplicates=new Set();
  for(const p of catalog){
   const u=canonical(p.reference||p.link);
   if(u){
    if(links.has(u))duplicates.add(u);
    links.set(u,p.id);
   }
  }
  for(const u of duplicates)links.delete(u);
  if(!links.size)throw Error('Nenhum anúncio Shopee com link direto e único no catálogo. Vincule o primeiro manualmente.');
  status.textContent='Cruzando os anúncios do catálogo com o CSV…';
  const result=await scanShopeeCatalog(file,[...links.keys()]);
  let saved=0,failed=0;
  for(const [url,reference] of result.references){
   try{await api('POST',{action:'import',productId:links.get(url),listing:url,...reference});saved++;}
   catch{failed++;}
  }
  await load();
  status.textContent=saved+' referência(s) renovada(s) de '+links.size+' anúncio(s) elegíveis. '+(result.references.size-saved?failed+' exigem conferência. ':'')+'Nenhuma foto autorizada em lote.';
 }));
 el('[data-prepare]').addEventListener('click',()=>run(async()=>{
  const data={productId:product.value,version:ref.version,image:el('[data-image]').value,
   rights:el('[data-rights]').value.trim(),variantConfirmed:el('[data-confirm]').checked};
  if(!data.variantConfirmed||data.rights.length<20)throw Error('Confirme a variante e indique onde o uso desta foto foi autorizado.');
  status.textContent='Preparando uma cópia em WebP…';
  const blob=await (await api('POST',{action:'download',...data})).blob();
  const bitmap=await createImageBitmap(blob);
  const canvas=document.createElement('canvas'),scale=Math.min(1,900/Math.max(bitmap.width,bitmap.height));
  canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));
  canvas.getContext('2d').drawImage(bitmap,0,0,canvas.width,canvas.height);bitmap.close();
  let webp='';
  for(const q of [.85,.69,.54,.39]){
   const result=await new Promise(resolve=>canvas.toBlob(resolve,'image/webp',q));
   if(result?.type==='image/webp'&&result.size<=300000){
    webp=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result).split(',')[1]);reader.onerror=reject;reader.readAsDataURL(result);});break;
   }
  }
  if(!webp)throw Error('Não consegui converter esta foto para WebP.');
  const saved=await (await api('POST',{action:'prepare',...data,webp})).json();
  await load();status.textContent=saved.queued?'Foto encaminhada ao Conselho. Faltam 5 votos e sua liberação.':'Foto preparada para o Caio. Confira se há decisão de produto ou foto anterior na fila.';
 }));
 el('[data-revoke]').addEventListener('click',()=>run(async()=>{
  if(!confirm('Revogar a permissão bloqueia propostas pendentes. Fotos já publicadas não são removidas por aqui. Continuar?'))return;
  await api('POST',{action:'revoke',productId:product.value,version:ref.version});
  await load();status.textContent='Permissão revogada para novas publicações.';
 }));
 void run(async()=>{
  catalog=(await(await api()).json()).products;
  product.replaceChildren(option('','Escolha um produto'),...catalog.map(p=>option(p.id,p.name)));
  status.textContent='Pronto para ler o Feed 2.';
 });
}
