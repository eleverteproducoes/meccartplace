import test from 'node:test';
import assert from 'node:assert/strict';
import {parseTarget,checkTarget} from '../assets/alert-model.js';
const now=Date.now(),link='https://meli.la/test';
const alert={target:15990,link};
const listing={link,offer:{link,price:159.9,checkedAt:now}};
test('Valores em reais e centavos',()=>{
  for(const v of ['159.90','159,90','R$ 159,90'])assert.equal(parseTarget(v),15990);
  assert.equal(parseTarget('1.250,59'),125059);
  for(const v of ['','0','1,999','-1','1e2','1000001','R$'])assert.equal(parseTarget(v),null);
});
test('Atingido no limite ou abaixo, sem arredondar reais',()=>{
  for(const [price,state] of [[159.9,'hit'],[159.89,'hit'],[159.91,'above'],[0,'unknown']])
    assert.equal(checkTarget(alert,{link,offer:{...listing.offer,price}},now).state,state);
});
test('Não usa anúncios trocados nem cotações antigas ou futuras',()=>{
  assert.equal(checkTarget(alert,undefined,now).state,'changed');
  assert.equal(checkTarget(alert,{...listing,link:'new'},now).state,'changed');
  assert.equal(checkTarget(alert,{link,offer:{...listing.offer,link:'other'}},now).state,'unknown');
  for(const t of [now-1,now+3600000])assert.equal(checkTarget(alert,listing,t).state,'unknown');
});
test('Cotação manual exige veredito completo e cede ao monitor atualizado',()=>{
  const verdict={link,amount:15000,kind:'wait',checked:now};
  assert.equal(checkTarget(alert,{link,verdict},now).state,'hit');
  assert.equal(checkTarget(alert,{link,verdict},now+86400000).state,'unknown');
  assert.equal(checkTarget(alert,{link,verdict:{...verdict,kind:'pending'}},now).state,'unknown');
  assert.equal(checkTarget(alert,{...listing,verdict},now).amount,15990);
});