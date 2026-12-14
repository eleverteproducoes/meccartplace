import test from 'node:test';
import assert from 'node:assert/strict';
import {rankOffers} from '../assets/offer-ranking.js';
const now=Date.UTC(2026,11,13);
const a={cost:12500,total:80,delivery:3,destination:'sp',checked:now,fresh:true};
const b={...a,cost:13000,total:91};
const rank=(...rows)=>rankOffers(rows,'sp',now);
test('Prioriza custo total, depois Score, depois prazo',()=>{
  assert.equal(rank(b,a).winner,a);
  assert.equal(rank(b,a).savings,500);
  assert.equal(rank({...a,cost:b.cost},b).winner,b);
  assert.equal(rank({...b,delivery:4},b).winner,b);
  assert.equal(rank({...a},a).tied,true);
  assert.equal(rank({...a},a).winner,null);
});
test('Não recomenda com apenas uma alternativa elegível',()=>{
  for(const change of [{destination:'rj'},{destination:''},{total:74},{blocked:true},
    {total:null},{cost:null},{checked:now-86400001},{fresh:false},{delivery:null}]){
    assert.equal(rank(a,{...b,...change}).winner,null);
  }
});
