import test from 'node:test';
import assert from 'node:assert/strict';
import {catalogPrice,catalogState,paginate,replaceProduct,OFFICIAL_TTL,ALTERNATIVE_TTL} from '../assets/catalog-panel-model.js';
import {onRequestGet} from '../functions/admin/editor.js';
import {PANEL_PREVIEW} from '../assets/panel-navigation-model.js';
const now=1798370000000, p={id:'p-test',link:'https://meli.la/test',visible:true,name:'Teste'};
const record=(source,age)=>({link:p.link,health:{link:p.link,source,checkedAt:now-age,amount:12000}});
test('price expiration is 1h official and 24h other, including exact boundary',()=>{
 for(const [source,ttl] of [['official',OFFICIAL_TTL],['manual',ALTERNATIVE_TTL],['mercadolivre',ALTERNATIVE_TTL]]){
  assert.equal(catalogPrice(p,p,record(source,ttl-1),now).state,'confirmed');
  const expired=catalogPrice(p,p,record(source,ttl),now);assert.equal(expired.state,'stale');assert.equal(expired.amount,12000);assert.equal(expired.checkedAt,now-ttl);
 }
});
test('failure cannot refresh time, changed link invalidates, missing remains unknown',()=>{
 const prior=record('official',OFFICIAL_TTL).health;
 const q=catalogPrice(p,p,{link:p.link,health:null,prior},now);
 assert.equal(q.state,'stale');assert.equal(q.checkedAt,prior.checkedAt);
 assert.equal(catalogPrice({...p,link:'https://meli.la/other'},p,record('manual',5),now).state,'stale');
 assert.equal(catalogPrice({...p,link:'https://meli.la/other'},p,record('manual',5),now).amount,null);
 assert.equal(catalogPrice(p,p,{link:p.link,health:{...record('manual',5).health,referenceChecks:[{listing:true,result:'changed',checkedAt:now}]}},now).state,'stale');
 assert.equal(catalogPrice(p,p,{link:p.link},now).state,'missing');
 assert.equal(catalogPrice(p,p,{link:p.link,health:{...record('manual',5).health,checkedAt:now+1}},now).state,'missing');
});
test('replace one item only; preserve others, reject same item conflict, clamp page',()=>{
 const other={id:'p-2',name:'Outro'},before=[p,other],change={...p,name:'Alteração'};
 const out=replaceProduct(before,change,p);
 assert.deepEqual(out,[change,other]);assert.strictEqual(out[1],other);assert.equal(before[0].name,'Teste');
 assert.equal(replaceProduct([{...p,name:'Concorrente'},other],change,p),null);
 assert.equal(replaceProduct(before,change,null),null);
 assert.equal(catalogState(change,before),'draft');assert.equal(catalogState(p,before),'published');
 assert.equal(catalogState({...p,visible:false},[{...p,visible:false}]),'hidden');
 const items=Array.from({length:23},(_,i)=>i);assert.deepEqual(paginate(items,2).rows,items.slice(10,20));assert.equal(paginate(items,9).page,3);
});
test('new catalog is gated by Preview, preserving production IDs',async()=>{
 const html=await onRequestGet({request:new Request(PANEL_PREVIEW+'/admin/editor')}).text();
 const prod=await onRequestGet({request:new Request('https://meccartplace.pages.dev/admin/editor')}).text();
 assert.match(html,/catalog-v2/);assert.match(html,/id="catalog-next"/);assert.match(html,/value="stale"/);assert.match(html,/<dialog[^>]+id="product-detail"/);
 assert.doesNotMatch(prod,/catalog-v2|catalog-next/);assert.match(prod,/<div[^>]+id="product-detail"/);
});
