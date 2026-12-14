(() => {
  const el=id=>document.getElementById('sc-'+id);
  const form=el('form'), product=el('product'), source=el('source');
  const names=['Histórico de preço','Vendedor','Produto','Entrega','Garantia e pós-venda'];
  const money=cents=>(cents/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
  let current, busy=false, expiry, target=null;
  document.addEventListener('compare-review',event=>{
    if(busy)return;
    target=event.detail;
    window.adminWorkspace.show('score',{scroll:true});
  });
  function render(data) {
    current=data;
    clearTimeout(expiry);
    if(data.fresh)expiry=setTimeout(()=>{
      el('result').textContent='Cotação vencida';
      el('verdict').textContent='Em análise · Atualize a cotação.';
      el('criteria').replaceChildren();
      el('reasons').textContent='Atualize o Score após registrar uma nova cotação.';
      el('detail').hidden=true;
      current=null;
    },Math.max(0,data.checked+86400001-Date.now()));
    el('result').textContent=data.total===null?data.label:'Score · '+data.total+' / 100';
    el('verdict').textContent=data.verdict.title+' · '+data.verdict.reason;
    el('price').textContent=data.amount
      ? money(data.amount)+' em '+new Date(data.checked).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo'})+' · '+data.days+' dias anteriores'+(data.mean?' · Média '+money(data.mean):'')
      : 'Sem registros vinculados a este anúncio nos últimos 30 dias.';
    el('link').href=data.link;
    el('target').textContent=target?'Anúncio selecionado no comparador · '+data.link:'Anúncio da vitrine';
    el('target').style.overflowWrap='anywhere';
    el('link').textContent=target?'Conferir anúncio selecionado ↗':'Conferir anúncio da vitrine ↗';
    el('reasons').replaceChildren(...data.reasons.map(text=>{
      const li=document.createElement('li');
      li.textContent=text;
      return li;
    }));
    el('criteria').replaceChildren();
    data.criteria.forEach(({weight,points},index)=>{
      const row=el('criteria').insertRow();
      for(const value of [names[index],weight+'%',points===null?'Pendente':points.toLocaleString('pt-BR')+' / '+weight])
        row.insertCell().textContent=value;
    });
    form.reset();
    el('detail').hidden=!data.fresh;
    el('detail').open=!!data.fresh&&!data.evidence;
    if(data.evidence)for(const [k,v] of Object.entries(data.evidence))
      form.elements.namedItem(k).value=k==='stars'?v/10:k==='freight'?v/100:String(v);
    el('output').hidden=false;
  }
  async function request(url,options={}) {
    const r=await fetch(url,{cache:'no-store',signal:AbortSignal.timeout(15000),...options});
    const data=await r.json();
    if(!r.ok)throw Error(data.error||'Falha ao consultar o Score.');
    return data;
  }
  async function load(save=false) {
    if(busy)return;
    busy=true;
    const controls=[product,source,el('refresh'),el('save')];
    controls.forEach(c=>c.disabled=true);
    el('status').textContent=save?'Salvando avaliação…':'Consultando dados…';
    if(!save)el('output').hidden=true;
    try {
      if(!product.value){
        const site=await request('/admin/site');
        product.replaceChildren(...site.products.filter(p=>p.visible).map(p=>new Option(p.name,p.id)));
        if(!product.value)throw Error('Nenhum produto visível.');
      }
      if(target){
        product.value=target.product;
        if(![...source.options].some(o=>o.value===target.source))
          source.add(new Option(target.label,target.source));
        source.value=target.source;
      }
      const url='/admin/offer-history?'+new URLSearchParams({product:product.value,score:source.value,...(target?{target:target.observation}:{})});
      const options={};
      if(save){
        const f=Object.fromEntries(new FormData(form));
        const evidence={destination:f.destination,vendor:f.vendor,seller:+f.seller,stars:Math.round(f.stars*10),reviews:+f.reviews,
          delivery:+f.delivery,freight:Math.round(f.freight*100),warranty:+f.warranty,support:f.support==='true'};
        options.method='POST';
        options.headers={'Content-Type':'application/json'};
        options.body=JSON.stringify({observation:current.observation,link:current.link,version:current.version,evidence});
        el('fields').disabled=true;
      }
      const data=await request(url,options);
      render(data);
      el('status').textContent=save?'Avaliação salva. A vitrine permanece inalterada.':'';
    } catch(error) {
      el('status').textContent=error.message||'Não foi possível carregar o Score.';
    } finally {
      busy=false;
      controls.forEach(c=>c.disabled=false);
      el('fields').disabled=false;
    }
  }
  form.onsubmit=e=>{e.preventDefault();if(current?.fresh)load(true);};
  el('refresh').onclick=()=>load();
  product.onchange=source.onchange=()=>{target=null;load();};
  document.addEventListener('admin-workspace-change',e=>{if(e.detail==='score')load();else if(!busy)target=null;});
  if(location.hash==='#score')load();
})();