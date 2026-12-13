import test from 'node:test';
import assert from 'node:assert/strict';
import {train,choose} from '../assets/training.js';
const samples=Array.from({length:12},(_,i)=>({arm:i%2,rating:i%2,status:'ok',duration_ms:300}));
test('Amostras incompletas e sem variação não geram preferência',()=>{
 for(const rows of [[],samples.slice(0,9),samples.map(x=>({...x,rating:1})),samples.map(x=>({...x,arm:null}))])assert.equal(train(rows).preferred,null);
});
test('Modelo aprende e mantém exploração',()=>{
 const m=train(samples);
 assert.equal(m.preferred,1);assert.equal(choose(m,0.5),1);assert.equal(choose(m,0.05),0);
 assert.ok(m.priority(samples[0])>m.priority(samples[1]));
});
test('Correções invertem o aprendizado e remoções deixam de contar',()=>{
 assert.equal(train(samples.map(x=>({...x,rating:1-x.rating}))).preferred,0);
 assert.equal(train(samples.map(x=>({...x,rating:null}))).size,0);
});