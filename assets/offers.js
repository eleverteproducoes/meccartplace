import {setupAlerts} from './price-alerts.js';
const timers=new WeakMap();
let busy=false;
const alerts=setupAlerts(refresh);
async function refresh(){
  if(busy)return;
  busy=true;
  try{await updateOffers();}catch{alerts.update();}
  finally{busy=false;}
}
async function updateOffers() {
  const response = await fetch('/api/offers',{cache:'no-store',signal:AbortSignal.timeout(15000)});
  if (!response.ok)throw Error();
  const { offers, verdicts } = await response.json();
  alerts.update(offers,verdicts);
  const currency = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
  const time = new Intl.DateTimeFormat('pt-BR', {
    dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Sao_Paulo',
  });

  document.querySelectorAll('[data-product]').forEach(card => {
    const offer = offers?.[card.dataset.product];
    const detail = card.querySelector('.offer-detail');
    const button = card.querySelector('.product-button');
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
