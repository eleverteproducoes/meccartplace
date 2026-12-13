export const fields=[
 ['views','Visualizações no mês 1',0,10000000],
 ['growth','Crescimento mensal (%)',-100,100],
 ['ctr','Cliques por 100 visualizações',0,100],
 ['conversion','Compras por 100 cliques',0,100],
 ['ticket','Ticket médio (R$)',0,100000],
 ['fee','Comissão (%)',0,100],
 ['loss','Cancelamentos (%)',0,100],
 ['fixed','Outras despesas mensais (R$)',0,10000000],
 ['ads','Anúncios por mês (R$)',0,10000000]
];
export const names=['Conservador','Base','Expansão'];
export const examples=[
 [3000,0,6,1,180,5,10,60,0],
 [5000,5,8,2,200,6,5,60,0],
 [8000,10,10,3,220,7,5,60,150]
].map(row=>Object.fromEntries(fields.map(([key],i)=>[key,row[i]])));
export function parseInput(raw,key){
 const text=String(raw).trim();
 if(!(key==='views'?/^\d+$/:/^-?\d+(?:[.,]\d{1,2})?$/).test(text))return NaN;
 const x=Number(text.replace(',','.'));
 const [,,min,max]=fields.find(f=>f[0]===key);
 return x>=min&&x<=max?x:NaN;
}
export function simulate(s,months){
 if(![1,3,6,12].includes(months)||fields.some(([key])=>parseInput(s[key],key)!==s[key]))throw Error('Revise os campos da simulação.');
 const rows=[];
 const costs=Math.round(s.fixed*100)+Math.round(s.ads*100);
 // Revenue in cents. Each percentage and monetary input has at most two decimal places.
 const perOrder=s.ticket*s.fee;
 const perView=s.ctr/100*s.conversion/100*(1-s.loss/100)*perOrder;
 const units=k=>BigInt(Math.round(s[k]*100));
 const numerator=units('ctr')*units('conversion')*(10000n-units('loss'))*units('ticket')*units('fee');
 const denominator=10n**16n;
 const required=costs===0?0:perView>0?Number((BigInt(costs)*denominator+numerator-1n)/numerator):null;
 let net=0,income=0,orders=0;
 for(let i=0;i<months;i++){
  const views=Math.round(s.views*(1+s.growth/100)**i);
  const clicks=views*s.ctr/100;
  const sales=clicks*s.conversion/100*(1-s.loss/100);
  const revenue=Number((BigInt(views)*numerator+denominator/2n)/denominator);
  if(!Number.isSafeInteger(revenue)||!Number.isSafeInteger(income+revenue))throw Error('Reduza o volume ou o horizonte da simulação.');
  net+=revenue-costs;income+=revenue;orders+=sales;
  rows.push({month:i+1,views,clicks,sales,revenue,costs,net:revenue-costs,cumulative:net});
 }
 return {rows,net,income,orders,expenses:costs*months,required};
}