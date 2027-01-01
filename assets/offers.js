import {setupAlerts} from './price-alerts.js';
import {pendingQuoteLabel} from './quote-presentation.js';
const timers=new WeakMap();
const expiryPreview=['https://meccartplace.pages.dev','https://feature-control-theme.meccartplace.pages.dev'].includes(location.origin);
const priceDeadlines=new Map();
const radarValidity=r=>expiryPreview&&r?.source==='official'?3600000:86400000;
function cancelExpiry(node){
 clearTimeout(timers.get(node));timers.delete(node);priceDeadlines.delete(node);
}
function expireDue(){
 const now=Date.now();let changed=false;
 for(const [node,entry] of [...priceDeadlines]){
  if(now<entry.deadline)continue;
  cancelExpiry(node);entry.expire();changed=true;
 }
 if(changed){comparison.recheck?.();alerts.recheck?.();}
 return changed;
}
function watchExpiry(node,deadline,expire){
 cancelExpiry(node);
 if(!expiryPreview){timers.set(node,setTimeout(expire,Math.max(0,deadline-Date.now())));return}
 if(!Number.isFinite(deadline))return;
 const entry={deadline,expire};priceDeadlines.set(node,entry);
 const tick=()=>{
  if(priceDeadlines.get(node)!==entry)return;
  if(Date.now()>=deadline)expireDue();
  else timers.set(node,setTimeout(tick,deadline-Date.now()+1));
 };
 timers.set(node,setTimeout(tick,Math.max(0,deadline-Date.now()+1)));
}
function hideExpiredPrice(node){
 node.hidden=true;if(expiryPreview)node.textContent='';
}
function resumePrices(){
 if(!expireDue()){comparison.recheck?.();alerts.recheck?.();}
}
let busy=false;
const alerts=setupAlerts(refresh);
async function refresh(){
  if(busy)return;
  busy=true;
  try{await updateOffers();}catch{if(expiryPreview)expireDue();comparison.refresh(null);alerts.update();document.querySelectorAll('.radar-data').forEach(n=>renderRadar(n,null,null,true));}
  finally{busy=false;}
}
async function updateOffers() {
  const response = await fetch('/api/offers',{cache:'no-store',signal:AbortSignal.timeout(15000)});
  if (!response.ok)throw Error();
  const { offers, verdicts, radar } = await response.json();
  alerts.update(offers,verdicts);
  comparison.refresh(radar);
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
    if(detail){cancelExpiry(detail);detail.hidden=true;}
    if(box){
      cancelExpiry(box);
      box.dataset.kind='pending';
      box.querySelector('strong').textContent='Dados insuficientes';
      box.querySelector('.verdict-reason').textContent='Sem evidência suficiente para recomendar a compra.';
      box.querySelector('.verdict-meta').hidden=true;
    }
    if(box && button && verdict && verdict.link===button.getAttribute('href')){
      const title=box.querySelector('strong'), reason=box.querySelector('.verdict-reason'), meta=box.querySelector('.verdict-meta');
      const expire=()=>{
        box.dataset.kind='pending';
        title.textContent='Cotação a atualizar';
        reason.textContent='O prazo da conferência terminou.';
        meta.hidden=true;
        meta.textContent='';
      };
      const deadline=expiryPreview?Math.min(verdict.expires,verdict.checked+86400000):verdict.expires;
      const ttl=deadline-Date.now();
      if(verdict.kind==='pending'){
        // A price can be known historically without a current recommendation.
        // Label stale quotations accurately; never turn "pending" into a score.
        const previous=radar?.[card.dataset.product];
        title.textContent=pendingQuoteLabel(previous,button.getAttribute('href'),Date.now(),radarValidity(previous));
        reason.textContent=verdict.reason;
      }
      else if(ttl>0 && ttl<=86400000 && (!expiryPreview||Number.isFinite(verdict.checked)&&verdict.checked<=Date.now())){
        box.dataset.kind=verdict.kind;
        title.textContent=verdict.title;
        reason.textContent=verdict.reason;
        meta.textContent='Score '+verdict.score+'/100 · Conferência manual em '+time.format(verdict.checked)+' (Brasília).';
        meta.hidden=false;
        watchExpiry(box,deadline,expire);
      }else expire();
    }
    const proof = card.querySelector('.offer-proof');
    const r = radar?.[card.dataset.product];
    const now = Date.now();
    const radarFresh = Boolean(button && r && r.link === button.getAttribute('href')
      && Number.isFinite(r.checked) && r.checked <= now && (now - r.checked) < radarValidity(r)
      && !r.changed && r.available !== false && Number.isFinite(r.amount) && r.amount > 0);
    if (proof) {
      if(expiryPreview)cancelExpiry(proof);
      proof.hidden = true;
      proof.textContent = '';
      delete proof.dataset.tone;
      if (radarFresh) {
        const cutoff = now - 30 * 86400000;
        const pts30 = (r.points || []).filter(p => p[0] >= cutoff).map(p => p[1]);
        if (pts30.length >= 2 && r.amount <= Math.min(...pts30)) {
          proof.dataset.tone = 'best';
          proof.textContent = 'Menor preço em 30 dias';
        } else if (r.mean && r.amount < r.mean * 0.97) {
          proof.dataset.tone = 'drop';
          proof.textContent = `${Math.round(100 * (1 - r.amount / r.mean))}% abaixo da média`;
        } else {
          proof.dataset.tone = 'fresh';
          proof.textContent = `Conferido em ${time.format(r.checked)}`;
        }
        proof.hidden = false;
        if(expiryPreview)watchExpiry(proof,r.checked+radarValidity(r),()=>{hideExpiredPrice(proof);delete proof.dataset.tone});
      }
    }
    if (detail && button && offer && Number.isFinite(offer.price) && offer.price > 0
      && offer.link === button.href && Number.isFinite(offer.checkedAt)) {
      const remaining = offer.checkedAt + 3600000 - now;
      if (remaining > 0 && remaining <= 3600000) {
        detail.textContent = currency.format(offer.price) + ' · Verificado em '
          + time.format(offer.checkedAt) + ' · Sem frete';
        detail.hidden = false;
        watchExpiry(detail,offer.checkedAt+3600000,()=>hideExpiredPrice(detail));
        return;
      }
    }
    if (detail && radarFresh) {
      detail.textContent = currency.format(r.amount / 100) + ' · Conferido em '
        + time.format(r.checked) + ' · Sem frete';
      detail.hidden = false;
      if(expiryPreview)watchExpiry(detail,r.checked+radarValidity(r),()=>hideExpiredPrice(detail));
    }
  });
}

const comparison=setupComparison();
if(expiryPreview){
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)resumePrices()});
 window.addEventListener('focus',resumePrices);
 window.addEventListener('pageshow',resumePrices);
}
refresh();

function renderRadar(root,r,link,failed){
 cancelExpiry(root);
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
 const validity=radarValidity(r),ttl=r.checked+validity-Date.now(),fresh=ttl>0&&ttl<=validity;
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
 if(fresh)watchExpiry(root,r.checked+validity,()=>renderRadar(root,r,link,false));
}

function setupComparison(){
 const cards=[...document.querySelectorAll('#novidades [data-product]')];
 const controls=document.querySelector('.catalog-actions');
 if(!controls||cards.length<2)return {refresh(){}};
 let radar,timer;
 const make=(tag,text)=>{const n=document.createElement(tag);n.textContent=text;return n};
 const open=make('button','Comparar produtos'),close=make('button','Fechar');
 open.type=close.type='button';open.className=close.className='catalog-button';
 const dialog=make('dialog',''),title=make('h2','Comparar produtos'),head=make('div','');
 title.id='radar-title';dialog.id='radar-dialog';dialog.setAttribute('aria-labelledby',title.id);
 head.className='radar-head';head.append(title,close);controls.append(open);
 const pair=make('div',''),area=make('div',''),note=make('p','');
 pair.className='radar-pair';
 const selectors=['Produto A','Produto B'].map(label=>{
  const field=make('label',label),select=make('select','');
  cards.forEach((c,i)=>select.append(new Option(c.querySelector('h3').textContent,String(i))));
  field.append(select);pair.append(field);return select;
 });
 function match(){
  const a=cards[selectors[0].selectedIndex];
  const same=cards.findIndex(c=>c!==a&&c.dataset.category===a.dataset.category);
  selectors[1].selectedIndex=same>=0?same:cards.indexOf(a)===0?1:0;
 }
 match();
 dialog.append(head,pair,area,note,make('p','Preços observados sem frete. Confirme o vendedor, a versão do produto e o total na loja. Podemos receber comissão pelos links.'));
 document.body.append(dialog);
 function render(){
  clearTimeout(timer);area.replaceChildren();
  const now=Date.now();
  const chosen=selectors.map(s=>cards[s.selectedIndex]);
  if(chosen[0]===chosen[1]){note.textContent='Escolha dois produtos diferentes.';return}
  note.textContent=chosen[0].dataset.category===chosen[1].dataset.category?'Compare também quantidade e características.':'Categorias diferentes. Os produtos podem atender a necessidades distintas.';
  const details=chosen.map(card=>{
   const link=card.querySelector('.product-button').getAttribute('href');
   const r=radar?.[card.dataset.product];
   const ok=r?.link===link&&r.checked<=now&&now-r.checked<radarValidity(r)&&!r.changed&&r.available!==false;
   return {card,r,ok};
  });
  for(const [label,get] of [
   ['Foto',({card})=>{const img=card.querySelector('.product-image img').cloneNode(false);img.removeAttribute('id');return img}],
   ['Preço recente',({r,ok})=>ok?(r.amount/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'}):'A confirmar'],
   ['Dias registrados em até 90 dias',({r,card})=>r?.link===card.querySelector('.product-button').getAttribute('href')?String(r.points.length):'—'],
   ['Loja',({r,ok})=>ok&&r.trust?.store?r.trust.store:'Não identificada'],
   ['Reputação',({r,ok})=>ok&&r.trust?r.trust.label:'Pendente'],
   ['Veredito',({card,ok})=>ok?card.querySelector('.buy-verdict strong').textContent:'Dados insuficientes'],
   ['Sobre o produto',({card})=>card.querySelector('h3 + p')?.textContent||'—']
  ]){
   const row=make('div','');row.className='radar-pair';
   for(const d of details){const cell=make('div','');cell.append(get(d));row.append(cell)}
   area.append(make('h3',label),row);
  }
  timer=setTimeout(render,Math.min(60000,...details.filter(d=>d.ok).map(d=>d.r.checked+radarValidity(d.r)-now+5)));
 }
 selectors[0].onchange=()=>{match();render()};
 selectors[1].onchange=render;
 open.onclick=()=>{dialog.showModal();render()};
 close.onclick=()=>dialog.close();
 dialog.onclose=()=>clearTimeout(timer);
 return {refresh(next){radar=next;if(dialog.open)queueMicrotask(render)},recheck(){if(dialog.open)render()}};
}

