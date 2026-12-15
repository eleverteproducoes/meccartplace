export const pilotProductId='redmi-buds-6-play';
export const pilotSource=Object.freeze({title:'Xiaomi Brasil · Redmi Buds 6 Play',url:'https://www.mi.com/br/product/redmi-buds-6-play/'});
export const pilotReel=Object.freeze({
 version:'redmi-reel-v1',id:'compra',format:'9:16',duration:15,
 title:'Redmi Buds 6 Play · Chamadas ou música?',
 hook:'Quer abafar o barulho no ônibus?',
 scenes:Object.freeze([
  Object.freeze({seconds:3,text:'Quer abafar o barulho no ônibus?'}),
  Object.freeze({seconds:6,text:'Na ficha: redução nas chamadas'}),
  Object.freeze({seconds:6,text:'Para música, confira se há ANC'}),
 ]),
});
export const pilotCaption=[
 'Publicidade | Podemos receber comissão pelo link de afiliado.',
 'Quer ouvir música com menos barulho no ônibus? Antes de escolher, confira se o fone tem cancelamento ativo de ruído para esse uso.',
 'No Redmi Buds 6 Play, a Xiaomi descreve redução de ruído para chamadas. Isso não confirma cancelamento ativo de ruído para ouvir música.',
 'Você usa mais o fone para música ou ligações?',
].join('\n\n');
export const isPilotKit=(id,version)=>id===pilotProductId&&version===pilotReel.version;
