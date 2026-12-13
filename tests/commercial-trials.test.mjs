import test from 'node:test';
import assert from 'node:assert/strict';
import {learn,baseline,assess,signal,fresh} from '../assets/trial-model.js';
const a={id:'a',channel:'email',views:100,clicks:20,received:900,paid:300,receipts:3,status:'finished'},b={...a,id:'b',received:1500};
const t={agent:'analyst',kind:'title',state:'accepted',base_a:baseline(a),base_b:baseline(b)};
t.current=signal(t,a,b);t.stamp=t.current.stamp;
test('Saldo por visita determina sinal',()=>{
 assert.equal(assess(t,a,b),'B');assert.equal(assess(t,a,{...b,paid:1300}),'A');
});
test('Bloqueios de comparabilidade',()=>{
 for(const patch of [{channel:'other'},{pending:1},{views:201},{clicks:19},{receipts:2},{status:'active'},{caption:'changed'},{received:901}])assert.ok(!['A','B'].includes(assess(t,a,{...b,...patch})));
 assert.equal(fresh({...a,status:'planned'}),false);
});
test('Recusa, alteração e outro agente não entram no ajuste',()=>{
 const m=learn([t,t,t,{...t,stamp:'old'},{...t,agent:'ceo'},{...t,state:'rejected'}],'analyst','title');
 assert.equal(m.n,3);assert.equal(m.score,.8);
});