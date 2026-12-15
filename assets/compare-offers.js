import { evidencePanel, matchedErp, registeredEvidence, routinePreview, sourceText } from './routine-evidence.js';
const routine=routinePreview();
import {rankOffers} from './offer-ranking.js';
const el=id=>document.getElementById('cmp-'+id);
const product=el('product'),place=el('place'),status=el('status'),list=el('list');
const labels={manual:'Manual',mercadolivre:'Mercado Livre',facebook:'Facebook / Meta',magalu:'Magalu'};
const money=c=>Number.isSafeInteger(c)?(c/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'}):'Pendente';
const node=(tag,text,cls='')=>{
  const n=document.createElement(tag);
  n.className=cls;
  n.textContent=text;
  return n;
};
let data,requestId=0,timer,received,requested,erp=[];
function render(){
  if(!data)return;
  clearTimeout(timer);
  const now=data.now+Date.now()-received;
  const {eligible,tied,winner,savings}=rankOffers(data.offers,place.value,now);
  const name=o=>labels[o.source]+' · '+(o.vendor||'Vendedor pendente');
  status.textContent=!data.offers.length&&data.unlinked?'Há cotações sem link de referência válido. Registre uma nova cotação com o link HTTPS do anúncio para comparar.'
    :!data.offers.length?'Sem anúncios vinculados. Registre uma cotação com o link do anúncio e avalie a entrega no Score.'
    :tied?'Empate em custo, Score e prazo entre as melhores ofertas.'
    :winner?'Melhor custo-benefício entre '+eligible.length+' ofertas elegíveis · '+name(winner)+' · '+money(winner.cost)+
      (savings?' · Economia de '+money(savings)+' sobre a segunda colocada.':winner.total>eligible[1].total?' · Desempate pelo Score.':' · Desempate pelo prazo.')
    :eligible.length+' de 2 ofertas elegíveis necessárias. Confira preço, destino, frete e Score.';
  el('missing').hidden=!data.unlinked||!data.offers.length;
  list.replaceChildren();
  const sorted=[...eligible,...data.offers.filter(o=>!eligible.includes(o))];
  for(const o of sorted){
    const card=node('article','','card panel');
    const fresh=o.fresh && now-o.checked<=86400000;
    const reason=!fresh?'Cotação vencida':o.blocked?'Recomendação bloqueada':o.total!==null&&o.total<75?'Score abaixo de 75':
      o.verdict?.kind==='wait'?'Aguardar':!o.destination?'Informe o destino no Score':o.destination!==place.value?'Outro destino':o.total===null?'Score pendente':
      o===winner?'Recomendada':eligible.length===1?'Elegível':'Posição '+(eligible.indexOf(o)+1);
    card.append(node('span',reason,'badge align-self-start '+(o===winner?'bg-green-lt':'bg-blue-lt')),
      node('h3',name(o),'mt-3'),node('strong',money(o.cost),'fs-2'),
      node('p','Produto '+money(o.amount)+' + frete '+money(o.freight)),
      node('p','Score '+(o.total===null?'pendente':o.total+'/100')+' · '+(o.delivery==null?'Prazo pendente':o.delivery+' dias')+' · '+(o.destination||'Sem destino')),
      node('p','Coleta em '+new Date(o.checked).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo'}),'hint'));
    if(fresh && o.verdict)card.append(node('strong',o.verdict.title),node('p',o.verdict.reason,'hint'));
    if(o.reasons.length)card.append(node('p',o.reasons.join(' '),'hint'));
    if(routine){
      const evidence=matchedErp(erp,{id:product.value,link:o.link,amount:o.amount,source:o.source,observation:o.observation});
      const checkedSeller=o.criteria?.[1]?.points;
      const trust=evidence?.trustLabel||(o.fresh&&Number.isSafeInteger(checkedSeller)&&checkedSeller>=0&&checkedSeller<=100
        ?'Reputação avaliada: '+checkedSeller+'%':'');
      card.append(evidencePanel({trust,origin:sourceText(evidence?.collector||o.source)},{mobileOnly:true}));
    }
    const actions=node('div','','quick-actions');
    const link=node('a','Abrir anúncio ↗','btn btn-outline-secondary');
    link.href=o.link;link.target='_blank';link.rel='noopener noreferrer';
    actions.append(link);
    if(fresh){
      const review=node('button','Avaliar no Score','btn btn-outline-primary');
      review.type='button';
      review.onclick=()=>document.dispatchEvent(new CustomEvent('compare-review',{detail:{
        product:product.value,source:o.source,label:labels[o.source],observation:o.observation
      }}));
      actions.append(review);
    }
    card.append(actions);
    list.append(card);
  }
  const pending=data.offers.map(o=>o.checked+86400001-now).filter(ms=>ms>0);
  if(pending.length)timer=setTimeout(render,Math.min(...pending));
}
async function get(url){
  const r=await fetch(url,{cache:'no-store',signal:AbortSignal.timeout(15000)});
  if(!r.ok)throw Error();
  return r.json();
}
async function load(){
  const id=++requestId;
  clearTimeout(timer);
  data=null;
  list.replaceChildren();
  el('missing').hidden=true;
  place.disabled=true;
  status.textContent='Consultando anúncios…';
  try{
    if(!product.value){
      const site=await get('/admin/site');
      if(id!==requestId)return;
      product.replaceChildren(...site.products.filter(p=>p.visible).map(p=>new Option(p.name,p.id)));
    }
    if(requested){product.value=requested;requested=null;}
    if(!product.value){status.textContent='Nenhum produto visível.';return;}
    const [result,decisions]=await Promise.all([
      get('/admin/offer-history?compare=1&product='+encodeURIComponent(product.value)),routine?registeredEvidence():[],
    ]);
    if(id!==requestId)return;
    erp=decisions;
    data=result;
    received=Date.now();
    const locations=[...new Set(data.offers.map(o=>o.destination).filter(Boolean))];
    const selected=place.value;
    place.replaceChildren(...locations.map(v=>new Option(v,v,false,v===selected)));
    if(!locations.length)place.add(new Option('Aguardando avaliação',''));
    place.disabled=!locations.length;
    render();
  }catch{
    if(id===requestId)status.textContent='Comparação indisponível. Tente atualizar.';
  }
}
document.addEventListener('compare-product',e=>{
  requested=e.detail;
  window.adminWorkspace.show('comparar',{scroll:true});
});
product.onchange=el('refresh').onclick=load;
place.onchange=render;
document.addEventListener('admin-workspace-change',e=>{if(e.detail==='comparar')load();});
if(location.hash==='#comparar'||!location.hash)load();
