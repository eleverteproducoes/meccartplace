import test from 'node:test';
import assert from 'node:assert/strict';
import {makeOperatorReader,operatorSnapshot} from '../assets/operator-snapshot.js';
test('three legacy readers coalesce a single tab GET; short expiry and manual refresh',async()=>{
 let calls=0,t=1000,release;
 const load=makeOperatorReader(async(url,opts)=>{assert.equal(url,'/admin/operator-data');assert.equal(opts.cache,'no-store');assert.equal(opts.method,undefined);calls++;if(calls===1)await new Promise(r=>release=r);return Response.json({calls});},()=>t,2000);
 const a=load(),b=load(),c=load();await Promise.resolve();await Promise.resolve();release();
 assert.deepEqual(await Promise.all([a,b,c]),[{calls:1},{calls:1},{calls:1}]);assert.equal(calls,1);
 t+=1000;assert.deepEqual(await load(),{calls:1});
 assert.deepEqual(await load({force:true}),{calls:2});
 t+=2001;assert.deepEqual(await load(),{calls:3});
});
test('failed or invalid response never cached, production is not a caller',async()=>{
 let calls=0;const load=makeOperatorReader(async()=>{calls++;return calls===1?new Response('',{status:503}):Response.json({ok:true});});
 await assert.rejects(load());assert.deepEqual(await load(),{ok:true});assert.equal(calls,2);
 await assert.rejects(operatorSnapshot(),/somente Preview/);
});
