import test from 'node:test';
import assert from 'node:assert/strict';
import {generateWithDiagnostics,diagnosticStage} from '../lib/gemini-reliability.js';
const ok=()=>Response.json({candidates:[{content:{parts:[{text:'{"title":"ok"}'}]}}]});
const timeout=()=>Object.assign(new Error('private token'),{name:'TimeoutError'});
const run=request=>generateWithDiagnostics({models:['a','b','c'],request,pause:async()=>{}});
test('timeout transitório é repetido uma vez',async()=>{
 let calls=0;const value=await run(async()=>{if(++calls===1)throw timeout();return ok();});
 assert.equal(calls,2);assert.equal(value.title,'ok');
});
test('timeout persistente tem diagnóstico sem dados privados',async()=>{
 let calls=0;await assert.rejects(run(async()=>{calls++;throw timeout();}),e=>/tempo limite/.test(e.message)&&!e.message.includes('private'));assert.equal(calls,2);
});
test('HTTP 403 e 429 não são repetidos',async()=>{
 for(const status of [403,429]){let calls=0;await assert.rejects(run(async()=>{calls++;return new Response('private',{status});}),new RegExp('HTTP '+status));assert.equal(calls,1);}
});
test('modelo indisponível permite fallback com limite',async()=>{
 const seen=[];const value=await run(async m=>{seen.push(m);return m==='a'?new Response('',{status:404}):ok();});
 assert.deepEqual(seen,['a','b']);assert.equal(value.title,'ok');
});
test('503 limita tentativas totais',async()=>{
 let calls=0;await assert.rejects(run(async()=>{calls++;return new Response('',{status:503});}),/HTTP 503/);assert.equal(calls,3);
});
test('JSON inválido não repete e estágio preserva diagnóstico seguro',async()=>{
 let calls=0;await assert.rejects(diagnosticStage(true,'Curadoria',()=>run(async()=>{calls++;return Response.json({candidates:[{content:{parts:[{text:'broken'}]}}]});})),/Curadoria.*JSON inválido/);assert.equal(calls,1);
 await assert.rejects(diagnosticStage(true,'Catálogo',async()=>{throw Error('secret');}),e=>/Catálogo.*falha interna/.test(e.message)&&!e.message.includes('secret'));
});

