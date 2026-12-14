const DAY=86400000;
const money=value=>(value/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});

export function pending(reason){
  return {kind:'pending',title:'Em análise',reason};
}

export function buyingVerdict(score,evidence,now){
  const {total,amount,checked,mean,days,blocked}=score;
  if(!Number.isSafeInteger(checked))return pending('Ainda não temos uma cotação vinculada a este anúncio.');
  if(checked>now || now-checked>=DAY || !score.fresh)
    return pending('A última cotação precisa ser atualizada.');
  if(days<7 || !mean)
    return pending('Histórico de '+days+' de 7 dias anteriores necessários para avaliar o preço.');
  if(!evidence || total===null)
    return pending(evidence?.reviews<10?'Ainda há menos de 10 avaliações do produto.':'Falta confirmar as condições do anúncio.');
  const change=100*(amount-mean)/mean;
  const relative=Math.abs(change)<0.05?'na média':Math.abs(change).toLocaleString('pt-BR',{maximumFractionDigits:1})+'% '+(change<0?'abaixo':'acima')+' da média';
  const price=money(amount)+' sem frete, '+relative+' de '+money(mean)+' em '+days+' dias com registros anteriores.';
  let kind='buy',title='Comprar agora',reason='A oferta atingiu os 75 pontos necessários e o preço está na média ou abaixo dela.';
  if(blocked || total<60){
    kind='avoid';title='Evitar';
    reason=blocked ? [evidence.seller<80?'Reputação do vendedor abaixo de 80%.':'',evidence.stars<30?'Produto com menos de 3 estrelas.':''].filter(Boolean).join(' ')
      : 'A avaliação conjunta de preço, vendedor, produto, entrega e garantia ficou abaixo de 60 pontos.';
  }else if(total<75 || amount>mean){
    kind='wait';title='Esperar';
    reason=amount>mean?'O preço supera a média recente. Vale acompanhar novas cotações.':'A oferta ainda não atingiu os 75 pontos necessários. Compare outras opções.';
  }
  return {kind,title,amount,reason:reason+' '+price,score:total,checked,expires:checked+DAY};
}
