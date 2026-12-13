import {setupAlerts} from './price-alerts.js';
const timers=new WeakMap();
let busy=false;
const alerts=setupAlerts(refresh);
async function refresh(){
  if(busy)return;
  busy=true;
  try{await updateOffers();}catch{alerts.update();document.querySelectorAll('.radar-data').forEach(n=>renderRadar(n,null,null,true));}
  finally{busy=false;}
}
async function updateOffers() {
  const response = await fetch('/api/offers',{cache:'no-store',signal:AbortSignal.timeout(15000)});
  if (!response.ok)throw Error();
  const { offers, verdicts, radar } = await response.json();
  alerts.update(offers,verdicts);
  const currency = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
  const time = new Intl.DateTimeFormat('pt-BR', {
    dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Sao_Paulo',
  });

  document.querySelectorAll('[data-product]').forEach(card => {
    const offer = offers?.[card.dataset.product];
    const detail = card.querySelector('.offer-detail');
    const button = card.querySelector('.product-button');
    const panel=card.querySelector('.radar-data');
    if(panel)renderRadar(panel,radar?.[card.dataset.product],button?.getAttribute('href'),radar==null);
    const box=card.querySelector('.buy-verdict');
    const verdict=verdicts?.[card.dataset.product];
    if(detail){clearTimeout(timers.get(detail));detail.hidden=true;}
    if(box){
      clearTimeout(timers.get(box));
      box.dataset.kind='pending';
      box.querySelector('strong').textContent='Em análise';
      box.querySelector('.verdict-reason').textContent='Ainda não há dados confirmados suficientes para orientar a compra deste anúncio.';
      box.querySelector('.verdict-meta').hidden=true;
    }
    if(box && button && verdict && verdict.link===button.getAttribute('href')){
      const title=box.querySelector('strong'), reason=box.querySelector('.verdict-reason'), meta=box.querySelector('.verdict-meta');
      const expire=()=>{
        box.dataset.kind='pending';
        title.textContent='Em análise';
        reason.textContent='A cotação precisa ser atualizada.';
        meta.hidden=true;
        meta.textContent='';
      };
      const ttl=verdict.expires-Date.now();
      if(verdict.kind==='pending')reason.textContent=verdict.reason;
      else if(ttl>0 && ttl<=86400000){
        box.dataset.kind=verdict.kind;
        title.textContent=verdict.title;
        reason.textContent=verdict.reason;
        meta.textContent='Score '+verdict.score+'/100 · Conferência manual em '+time.format(verdict.checked)+' (Brasília).';
        meta.hidden=false;
        timers.set(box,setTimeout(expire,ttl));
      }else expire();
    }
    if (!detail || !button || !offer || !Number.isFinite(offer.price) || offer.price <= 0
      || offer.link !== button.href || !Number.isFinite(offer.checkedAt)) return;
    const remaining = offer.checkedAt + 3600000 - Date.now();
    if (remaining <= 0 || remaining > 3600000) return;
    detail.textContent = currency.format(offer.price) + ' · Verificado em '
      + time.format(offer.checkedAt) + ' · Sem frete';
    detail.hidden = false;
    timers.set(detail,setTimeout(() => { detail.hidden = true; }, remaining));
  });
}

refresh();

function renderRadar(root,r,link,failed){
 clearTimeout(timers.get(root));
 root.replaceChildren();
 const add=(tag,cls,text)=>{
  const el=document.createElement(tag);el.className=cls;el.textContent=text;root.append(el);return el;
 };
 const fmt=n=>(n/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
 const date=t=>new Date(t).toLocaleDateString('pt-BR',{timeZone:'America/Sao_Paulo'});
 if(!r||r.link!==link||!r.points?.length){
  add('strong','radar-verdict',failed?'Histórico indisponível':'Histórico em formação');
  add('span','radar-range','Sem preço confirmado para este anúncio. Confira o vendedor, o frete e o valor final na loja.');
  return;
 }
 const ttl=r.checked+86400000-Date.now(),fresh=ttl>0&&ttl<=86400000;
 const trust=fresh&&!r.changed?r.trust:null;
 const status=!fresh?'Cotação vencida':r.changed?'Preço em revisão':r.available===false?'Produto indisponível':fmt(r.amount);
 add('strong','radar-price',status);
 add('span','radar-range',({manual:'Conferência manual',mercadolivre:'Mercado Livre',magalu:'Magalu',facebook:'Meta'})[r.source]+' · '+date(r.checked)+' · sem frete');
 add('span','radar-badge radar-trust-'+(trust?.level||'pendente'),trust?.label||'Reputação pendente');
 if(trust?.store)add('span','radar-store',trust.store);
 if(trust?.score!=null)add('span','radar-range','Indicador interno da loja · '+trust.score+'/100. Não garante a compra.');
 if(r.mean&&fresh&&!r.changed&&r.available!==false){
  const delta=100*(r.amount/r.mean-1);
  add('strong','radar-verdict',Math.abs(delta)<0.05?'Na média anterior':Math.abs(delta).toFixed(1).replace('.',',')+'% '+(delta>0?'acima':'abaixo')+' da média anterior');
  add('span','radar-range','Média anterior de '+fmt(r.mean)+' em '+(r.points.length-1)+' dias com registros.');
 }
 const values=r.points.map(p=>p[1]);
 add('span','radar-range','Últimos 90 dias · '+values.length+(values.length===1?' dia registrado':' dias registrados'));
 if(values.length>1)add('span','radar-range','Mín. '+fmt(Math.min(...values))+' · Máx. '+fmt(Math.max(...values)));
 const details=add('details','radar-series',''),summary=document.createElement('summary');
 summary.textContent='Consultar preços por data';details.append(summary);
 for(const [t,v] of r.points){
  const line=document.createElement('div');line.textContent=date(t)+' · '+fmt(v);details.append(line);
 }
 if(fresh)timers.set(root,setTimeout(()=>renderRadar(root,r,link,false),ttl));
}
