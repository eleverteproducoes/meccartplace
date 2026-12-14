import test from 'node:test';
import assert from 'node:assert/strict';
import {forecast} from '../assets/click-model.js';
const week=v=>Array(7).fill(v),series=(a,b,c)=>[...week(a),...week(b),...week(c)];
const views=series(50,50,50);
test('Histórico parcial, volume baixo e picos isolados',()=>{
 for(const [v,c] of [[series(0,50,50),views],[views,series(1,1,1)],[views,[100,...Array(20).fill(0)]]])assert.equal(forecast(v,c).state,'waiting');
});
test('Previsão respeita dias da semana e valida fora da amostra',()=>{
 const x=forecast(views,series(3,6,7));assert.equal(x.error,2);assert.equal(x.daily[0],20/3);
 const y=forecast(views,[1,2,3,4,5,6,7,1,2,3,4,5,6,7,1,2,3,4,5,6,7]);
 assert.equal(y.error,0);assert.equal(y.expected,28);
});
test('Alta exige melhora por visualização',()=>{
 assert.equal(forecast(views,series(8,8,10)).state,'rise');
 assert.equal(forecast(series(50,50,100),series(8,8,10)).state,'stable');
});
test('Queda e volatilidade não se confundem',()=>{
 assert.equal(forecast(views,series(8,8,6)).state,'fall');
 assert.equal(forecast(views,series(8,8,0)).state,'volatile');
 assert.throws(()=>forecast([],views));
});