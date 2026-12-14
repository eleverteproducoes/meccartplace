const sum=xs=>xs.reduce((a,b)=>a+b,0);
const estimate=(a,b)=>a.map((x,i)=>(x+2*b[i])/3);
export function forecast(views,clicks){
 if([views,clicks].some(a=>!Array.isArray(a)||a.length!==21||a.some(x=>!Number.isSafeInteger(x)||x<0)))throw Error('Série inválida');
 const a=clicks.slice(0,7),b=clicks.slice(7,14),c=clicks.slice(14);
 const days=views.filter(v=>v>0).length,active=clicks.filter(v=>v>0).length;
 const recent=sum(c),prior=sum(b),total=sum(clicks);
 const base={days,active,total,recent,prior};
 const needs=[];
 if(days<21)needs.push((21-days)+(days===20?' dia':' dias')+' sem visualizações registradas');
 if(total<30)needs.push((30-total)+(total===29?' clique':' cliques')+' até o mínimo');
 if(active<7)needs.push((7-active)+(active===6?' dia':' dias')+' com cliques até o mínimo');
 if(needs.length)return {...base,state:'waiting',note:needs.join(' · ')};
 const previous=estimate(a,b);
 const error=sum(previous.map((x,i)=>Math.abs(x-c[i])))/7;
 const daily=estimate(b,c),expected=sum(daily);
 const noisy=error>Math.max(1,recent/14);
 const v1=sum(views.slice(7,14)),v2=sum(views.slice(14));
 const rate=recent*100/v2,old=prior*100/v1;
 let state='stable',note='Acompanhe a próxima semana antes de mudar a divulgação.';
 if(noisy){state='volatile';note='O erro recente é alto. Confira picos de tráfego e alterações de catálogo.'}
 else if(prior>=10&&recent<=prior*0.75){
  state='fall';note=rate>=old?'O tráfego da vitrine caiu. Confira a distribuição das campanhas.':'Confira preço, disponibilidade e o link da oferta.';
 }else if(prior>=10&&recent>=prior*1.25&&rate>old){
  state='rise';note='O produto ganhou cliques e participação por visualização. Considere testar outra chamada.';
 }else if(prior<10){state='limited';note='A semana anterior tem menos de 10 cliques. Aguarde mais dados para classificar a tendência.'}
 return {...base,state,note,expected,daily,error,rate};
}