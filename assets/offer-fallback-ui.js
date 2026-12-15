const byId = id => document.getElementById(id);
const form=byId('fallback-form'), status=byId('fallback-status');
const dateFormat=new Intl.DateTimeFormat('pt-BR',{dateStyle:'short',timeStyle:'short',timeZone:'America/Sao_Paulo'});
let busy=false;
async function call(body) {
  const res=await fetch('/admin/offer-fallback-data',body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{cache:'no-store'});
  const data=await res.json().catch(()=>({}));
  if(!res.ok)throw new Error(data.error||'Não foi possível acessar as fontes alternativas.');
  return data;
}
async function load(message='') {
  const data=await call();
  const select=byId('fallback-product');
  const focusedProduct=new URLSearchParams(location.search).get('produto');
  const selected=select.value||focusedProduct;
  let products=data.products;
  if(!products) products=await fetch('/admin/offer-health',{cache:'no-store'}).then(r=>r.ok?r.json():{}).then(x=>x.offers||[]);
  select.replaceChildren(new Option('Selecione…',''),...products.map(x=>new Option(x.name||x.id,x.id)));
  if(products.some(x=>x.id===selected))select.value=selected;
  const list=byId('fallback-list');list.replaceChildren();
  const results={checking:'Em verificação',available:'Preço localizado',changed:'Preço mudou',unsupported:'Não suportada',
    unavailable:'Sem estoque',gone:'Anúncio não encontrado',unknown:'Inconclusiva'};
  for(const row of data.sources||[]){
    const key=row.productId||row.product_id, item=document.createElement('li');
    item.textContent=`${products.find(x=>x.id===key)?.name||key} · ${row.url} · ${row.enabled===false||row.enabled===0?'Inativa':'Ativa'} `;
    if(row.lastChecked) {
      item.append(document.createTextNode((results[row.lastResult]||'Sem resultado')+' · '+dateFormat.format(new Date(row.lastChecked))+' (São Paulo). '));
    }
    if(row.enabled!==false&&row.enabled!==0) {
      const b=document.createElement('button');b.type='button';b.className='btn btn-sm btn-outline-secondary';
      b.textContent='Desativar';
      b.addEventListener('click',()=>run(async()=>{await call({productId:key,url:row.url,action:'disable'});await load('Fonte alternativa desativada.');},b));
      item.append(b);
    }
    list.append(item);
  }
  if(!list.children.length){const empty=document.createElement('li');empty.textContent='Nenhuma fonte alternativa cadastrada.';list.append(empty);}
  const effective = new Date(data.eligibleAfter);
  status.textContent=message||(Number.isFinite(+effective)&&effective>Date.now()
    ? 'Fontes novas não serão consultadas antes de '+dateFormat.format(effective)+' (São Paulo).'
    : 'O Worker só consulta fontes habilitadas e mantém o limite do agendamento.');
  form.querySelector('button').disabled=!products.length;
}
async function run(fn,button){
  if(busy)return;busy=true; if(button)button.disabled=true;
  try{await fn();}catch(err){status.textContent=err.message;}finally{busy=false;if(button)button.disabled=false;}
}
form.addEventListener('submit',e=>{
  e.preventDefault();run(async()=>{await call({productId:byId('fallback-product').value,url:byId('fallback-url').value,authorized:byId('fallback-authorized').checked});form.reset();await load('Fonte alternativa cadastrada. Os links originais não mudaram.');},e.submitter);
});
byId('fallback-refresh').addEventListener('click',()=>load().catch(e=>{status.textContent=e.message;}));
load().catch(e=>{status.textContent=e.message;});
