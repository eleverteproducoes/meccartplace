export const directionPilot = {
 version: 'redmi-direcao-v1',
 name: 'Redmi Buds 6 Play',
 goal: 'Explicar, mesmo sem som, por que redução de ruído nas chamadas não é prova de ANC ao ouvir música.',
 evidence: { title: 'Ficha oficial · Xiaomi Brasil', url: 'https://www.mi.com/br/product/redmi-buds-6-play/' },
 references: [
  {title:'Reel 02 · O que manter', lesson:'A onda animada mostra o que muda. O texto só nomeia o que o olho já entendeu.'},
  {title:'Reel 01 · O que evitar', lesson:'Não use uma sequência de cartões estáticos para explicar uma diferença que pode ser vista.'},
 ],
 directions: [
  {id:'visual',title:'A · O caminho do ruído',hook:'Um ruído. Dois caminhos.',
   thesis:'A mesma onda entra por dois caminhos. O público vê o que a ficha confirma e onde ela não serve de prova.',
   caption:'A redução de ruído citada pela Xiaomi para o Redmi Buds 6 Play se refere às chamadas. Isso não confirma cancelamento de ruído para ouvir música. Qual desses usos pesa mais pra você?\n\nPublicidade: podemos receber comissão por links de afiliado.',
   scenes:[
    {seconds:3,text:'Um ruído. Dois caminhos.',action:'Uma onda se divide entre microfone e fone.'},
    {seconds:6,text:'Chamadas: redução de ruído',action:'A onda irregular entra no microfone. Uma onda mais regular sai do outro lado, como ilustração da função.'},
    {seconds:6,text:'Música: isso não confirma ANC',action:'No caminho do fone, a onda permanece visível e surge o aviso de evidência insuficiente.'},
   ]},
  {id:'compra',title:'B · A pergunta antes de comprar',hook:'Quer abafar o barulho no ônibus?',
   thesis:'Em vez de explicar tecnologia primeiro, começa pela situação de compra e mostra o que conferir na ficha.',
   caption:'Se sua prioridade é ouvir música com menos barulho ao redor, procure confirmação de ANC para esse uso. Na ficha do Redmi Buds 6 Play, a redução de ruído é descrita para chamadas. Você compraria pensando em música ou ligações?\n\nPublicidade: podemos receber comissão por links de afiliado.',
   scenes:[
    {seconds:3,text:'Quer abafar o barulho no ônibus?',action:'O ruído da rua cruza a janela de um ônibus desenhado.'},
    {seconds:6,text:'Na ficha: redução nas chamadas',action:'Uma lupa destaca “Chamadas”. A ficha não é um teste do nosso time.'},
    {seconds:6,text:'Para música, confira se há ANC',action:'A lupa muda de posição e a pergunta de compra fica visível: “ANC para música?”.'},
   ]},
 ],
};
export const directionReasons = {
 gancho:'Gancho prende mais', clareza:'Diferença mais clara sem som',
 ritmo:'Ritmo visual melhor', fidelidade:'Mais fiel à ficha do produto',
};
export const findDirection = id => directionPilot.directions.find(d => d.id === id);
export function readDirectionReview(body) {
 if(body?.version!==directionPilot.version || !findDirection(body.direction) || !Object.hasOwn(directionReasons,body.reason)
  || !['choose','revise'].includes(body.action) || !Number.isSafeInteger(body.revision) || body.revision<0) return null;
 return [body.version,body.direction,body.reason,body.action==='choose'?'chosen':'revision',body.revision];
}
