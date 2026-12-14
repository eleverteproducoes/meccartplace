import test from 'node:test';
import assert from 'node:assert/strict';
import {buyingVerdict} from '../lib/buy-verdict.js';
import {rankOffers} from '../assets/offer-ranking.js';
const now=Date.UTC(2026,11,13,12);
const score={total:75,amount:10000,mean:10000,days:7,checked:now,fresh:true};
const evidence={seller:90,stars:41,reviews:100};
const verdict=(extra={})=>buyingVerdict({...score,...extra},evidence,now);
test('Limites de compra, espera e risco',()=>{
  assert.equal(verdict().kind,'buy');
  assert.equal(verdict({total:74}).kind,'wait');
  assert.equal(verdict({total:60}).kind,'wait');
  assert.equal(verdict({total:59}).kind,'avoid');
  assert.equal(buyingVerdict({...score,blocked:true},{...evidence,seller:79},now).kind,'avoid');
});
test('Preço acima da média impede recomendação e vitória no comparador',()=>{
  const v=verdict({amount:10001,total:95});
  assert.equal(v.kind,'wait');
  const a={...score,verdict:v,destination:'sp',cost:10001,delivery:1};
  assert.equal(rankOffers([a,{...a,verdict:verdict(),cost:11000}],'sp',now).winner,null);
});
test('Sem nota pública para cotações ausentes, vencidas ou incompletas',()=>{
  for(const data of [{checked:null},{checked:now+1},{checked:now-86400000},{days:6},{total:null}]){
    const v=verdict(data);
    assert.equal(v.kind,'pending');
    assert.equal(v.score,undefined);
  }
});
