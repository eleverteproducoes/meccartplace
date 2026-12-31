import {checkTarget,parseTarget} from './alert-model.js';

export function setupAlerts(refresh){
  const byId=id=>document.getElementById(id);
  const dialog=byId('price-dialog'),open=byId('price-alerts'),news=byId('price-news');
  if(!dialog||!open||!news)return {update(){}};
  const form=byId('pa-form'),input=byId('pa-value'),list=byId('pa-list'),back=byId('pa-back');
  const key='meccartplace:price-alerts:v1';
  const money=c=>(c/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
  const time=t=>new Date(t).toLocaleString('pt-BR',{dateStyle:'short',timeStyle:'short',timeZone:'America/Sao_Paulo'});
  const node=(tag,text)=>{const n=document.createElement(tag);n.textContent=text;return n;};
  const action=(text,fn)=>{const b=node('button',text);b.type='button';b.onclick=fn;return b;};
  const products=new Map();
  let alerts=new Map(),editing=null,expiry,lastRefresh=0,failed=false;
  function read(){
    const rows=JSON.parse(localStorage.getItem(key)||'[]');
    if(!Array.isArray(rows))throw Error();
    return new Map(rows.filter(a=>a && typeof a.id==='string' && typeof a.name==='string' &&
      typeof a.link==='string' && Number.isSafeInteger(a.target) && a.target>0 && a.target<=100000000).map(a=>[a.id,a]));
  }
  function load(){
    try{alerts=read();failed=false;}catch{failed=true;}
  }
  function commit(id,value){
    try{
      const next=read();
      if(value)next.set(id,value);else next.delete(id);
      localStorage.setItem(key,JSON.stringify([...next.values()]));
      alerts=next;
      failed=false;
      return true;
    }catch{
      byId('pa-feedback').textContent='Não foi possível salvar. Verifique se o navegador permite armazenamento local.';
      return false;
    }
  }
  function show(id=null,message=''){
    editing=id;
    const p=products.get(id);
    form.hidden=!p;
    list.hidden=!!p;
    back.hidden=!p;
    byId('pa-feedback').textContent=message;
    byId('pa-error').textContent='';
    byId('price-title').textContent=p?(alerts.has(id)?'Editar alerta':'Criar alerta'):'Meus alertas';
    if(p){
      byId('pa-name').textContent=p.name;
      input.value=alerts.has(id)?(alerts.get(id).target/100).toFixed(2).replace('.',','):'';
    }
    render();
    if(!dialog.open)dialog.showModal();
    dialog.scrollTop=0;
    (p?input:byId('pa-close')).focus();
  }
  function render(){
    clearTimeout(expiry);
    const now=Date.now();
    let hits=0,next=Infinity;
    open.hidden=false;
    open.textContent='Meus alertas ('+alerts.size+')';
    for(const p of products.values())p.trigger.textContent='Criar alerta';
    if(!editing)list.replaceChildren();
    for(const a of alerts.values()){
      const p=products.get(a.id);
      const result=checkTarget(a,p,now);
      const hit=result.state==='hit';
      if(hit)hits++;
      if(result.expires)next=Math.min(next,result.expires);
      if(p)p.trigger.textContent=result.state==='changed'?'Revisar alerta':hit?'Preço atingido':('Alerta até '+money(a.target));
      if(editing)continue;
      const row=node('article','');
      row.append(node('h3',a.name),node('p','Seu limite · '+money(a.target)+' sem frete'));
      const line=node('strong',result.state==='changed'?'Anúncio alterado ou indisponível. Revise o alerta.':
        result.state==='unknown'?'Aguardando preço verificado':
        (hit?'Preço atingido · ':'Acima do limite · ')+money(result.amount));
      if(hit)line.className='pa-hit';
      row.append(line);
      if(result.checked)row.append(node('p',result.source+' · '+time(result.checked)+' (Brasília). Confira frete e veredito antes de comprar.'));
      const controls=node('div','');
      if(p){
        if(result.state!=='changed')controls.append(action('Ver produto',()=>{
          dialog.close();
          byId('catalog-reset').click();
          const actions=p.card.querySelector('.product-secondary');if(actions)actions.open=true;
          p.card.scrollIntoView({block:'center'});
          p.trigger.focus({preventScroll:true});
        }));
        controls.append(action(result.state==='changed'?'Usar anúncio atual':'Editar',()=>show(a.id)));
      }
      controls.append(action('Excluir',()=>{
        if(confirm('Excluir o alerta de '+a.name+' deste navegador?')&&commit(a.id,null))show(null,'Alerta excluído.');
      }));
      row.append(controls);
      list.append(row);
    }
    if(!editing&&!alerts.size)list.append(node('p',failed?'Armazenamento local indisponível.':'Use “Criar alerta” em um produto para escolher o seu preço.'));
    if(hits){
      if(news.dataset.hits!==String(hits))news.replaceChildren(action(hits===1?'1 produto atingiu seu preço · Ver alerta':hits+' produtos atingiram seu preço · Ver alertas',()=>show()));
    }else news.replaceChildren();
    news.dataset.hits=String(hits);
    news.hidden=!hits;
    if(Number.isFinite(next))expiry=setTimeout(render,next-now+1);
  }
  for(const card of document.querySelectorAll('#novidades [data-product]')){
    const btn=card.querySelector('.product-button'),title=card.querySelector('h3');
    if(!btn||!title)continue;
    const id=card.dataset.product,trigger=action('Criar alerta',()=>show(id));
    trigger.className='pa-trigger';
    trigger.setAttribute('aria-haspopup','dialog');
    const actions=card.querySelector('.product-secondary-actions');
    if(actions)actions.prepend(trigger);else btn.after(trigger);
    products.set(id,{card,trigger,name:title.textContent.trim(),link:btn.getAttribute('href')});
  }
  form.onsubmit=e=>{
    e.preventDefault();
    const target=parseTarget(input.value);
    if(!target){byId('pa-error').textContent='Informe um preço entre R$ 0,01 e R$ 1.000.000,00.';input.focus();return;}
    const {name,link}=products.get(editing);
    if(commit(editing,{id:editing,name,link,target})){
      show(null,'Alerta salvo neste navegador.');
      if(Date.now()-lastRefresh>60000)refresh();
    }
  };
  byId('pa-close').onclick=()=>dialog.close();
  back.onclick=open.onclick=()=>show();
  dialog.onclose=()=>{editing=null;};
  window.addEventListener('storage',e=>{if(e.key===key||e.key===null){load();render();}});
  const poll=()=>{if(alerts.size&&!document.hidden&&Date.now()-lastRefresh>=300000)refresh();};
  document.addEventListener('visibilitychange',()=>{if(!document.hidden){render();poll();}});
  window.addEventListener('pageshow',e=>{if(e.persisted){load();render();poll();}});
  setInterval(poll,30000);
  load();
  render();
  return {recheck:render,update(offers={},verdicts={}){
    for(const [id,p] of products){p.offer=offers[id];p.verdict=verdicts[id];}
    lastRefresh=Date.now();
    render();
  }};
}
