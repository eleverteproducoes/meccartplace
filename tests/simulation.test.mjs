import test from 'node:test';
import assert from 'node:assert/strict';
import {examples,parseInput,simulate} from '../assets/simulation-model.js';
const base=examples[1];
test('Indicadores de afiliado, gastos e ponto de equilíbrio',()=>{
 const r=simulate(base,1);
 assert.equal(r.rows[0].clicks,400);assert.equal(r.orders,7.6);
 assert.equal(r.income,9120);assert.equal(r.net,3120);assert.equal(r.required,3290);
 assert.equal(simulate({...base,ads:31.2},1).net,0);
});
test('Crescimento composto e despesa mensal',()=>{
 const r=simulate({...base,growth:10},3);
 assert.deepEqual(r.rows.map(x=>x.views),[5000,5500,6050]);
 assert.equal(r.net,r.income-18000);assert.equal(r.rows[2].cumulative,r.net);
});
test('Queda total do tráfego não apaga despesas',()=>{
 assert.equal(simulate({...base,growth:-100},12).net,9120-72000);
});
test('Sem comissão ou com todos os pedidos cancelados',()=>{
 for(const key of ['ctr','fee','ticket','conversion','loss']){
 const r=simulate({...base,[key]:key==='loss'?100:0},1);
 assert.equal(r.net,-6000);assert.equal(r.required,null);
 }
 assert.equal(simulate({...base,fixed:0,fee:0},1).required,0);
});
test('Formato brasileiro, limites e validação',()=>{
 assert.equal(parseInput('1,25','ctr'),1.25);
 for(const value of ['','-1','1e3','1,200','101','NaN'])assert.ok(Number.isNaN(parseInput(value,'ctr')));
 assert.throws(()=>simulate({...base,views:0.5},1));
 assert.throws(()=>simulate(base,4));
});