import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluate } from '../lib/offer-score.js';

const now=Date.UTC(2026,11,13,12);
const evidence={vendor:'Teste',seller:100,stars:50,reviews:10,delivery:1,freight:0,warranty:12,support:true};
const rows=Array.from({length:8},(_,i)=>({amount:i?10000:8000,checked_at:now-i*86400000}));

test('Sem nota com histórico insuficiente, cotação vencida ou dados incompletos',()=>{
  for(const input of [[],rows.slice(1),rows.slice(0,7),Array(12).fill(rows[0])])
    assert.equal(evaluate(input,evidence,now).total,null);
  assert.equal(evaluate(rows,evidence,now+86400001).total,null);
  for(const extra of [{reviews:9},{seller:101},{freight:-1},{support:null}])
    assert.equal(evaluate(rows,{...evidence,...extra},now).total,null);
});
test('Média anterior, pesos e independência da comissão',()=>{
  const result=evaluate(rows,evidence,now);
  assert.equal(result.mean,10000);
  assert.equal(result.total,100);
  assert.deepEqual(result.criteria.map(c=>c.points),[30,25,20,15,10]);
  assert.deepEqual(result,evaluate(rows,{...evidence,commission:30000},now));
});
test('Pontuação alta não supera reputação ou qualidade baixa',()=>{
  for(const extra of [{seller:0},{seller:79},{stars:29}]){
    const score=evaluate(rows,{...evidence,...extra},now);
    assert.ok(score.total>=75);
    assert.equal(score.label,'Não recomendamos');
  }
});
