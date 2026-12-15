import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {onRequestGet,onRequestPost} from '../functions/admin/maya-direction.js';
import {onRequestGet as studio} from '../functions/admin/criativos.js';
import {directionPilot} from '../lib/maya-direction.js';
import {releaseClaims} from '../lib/release-facts.js';

const preview='https://feature-control-theme.meccartplace.pages.dev';
const production='https://meccartplace.pages.dev';
const req=(origin=preview,body,caller=origin)=>new Request(origin+'/admin/maya-direction',body?{
 method:'POST',headers:{Origin:caller,'Content-Type':'application/json'},body:JSON.stringify(body),
}:{});
const makeDB=()=>{
 const db=new DatabaseSync(':memory:');
 const prepare=(sql,args=[])=>({
  run:()=>({meta:db.prepare(sql).run(...args)}),
  all:()=>({results:db.prepare(sql).all(...args)}),
  bind:(...params)=>prepare(sql,params)
 });
 return {TRAFFIC_DB:{prepare},db};
};
test('piloto editorial com dois cortes de 15 segundos, sem condições comerciais',async()=>{
 assert.deepEqual(directionPilot.directions.map(d=>d.scenes.reduce((n,s)=>n+s.seconds,0)),[15,15]);
 for(const d of directionPilot.directions)assert.deepEqual(releaseClaims(d.hook,d.caption,d.scenes.map(s=>s.text)),{unsupported:false,amounts:[],dates:[]});
 assert.match(await studio({request:new Request(preview)}).text(),/Direção de Reel/);
 assert.doesNotMatch(await studio({request:new Request(production)}).text(),/maya-direction/);
});
test('produção bloqueada, origem cruzada bloqueada, decisão revisável sem duplicar ou publicar',async()=>{
 const env=makeDB(),v={action:'choose',version:directionPilot.version,direction:'visual',reason:'clareza',revision:0};
 const post=(body=v,origin=preview,caller=origin)=>onRequestPost({env,request:req(origin,body,caller)});
 const get=()=>onRequestGet({env,request:req()});
 assert.equal((await onRequestGet({request:req(production)})).status,404);
 assert.equal((await post(v,production)).status,404);
 assert.equal((await post(v,preview,production)).status,403);
 assert.equal((await post({...v,reason:'toString'})).status,400);
 assert.deepEqual((await (await get()).json()).reviews,[]);
 assert.equal((await post()).status,200);
 assert.equal((await post()).status,409);
 assert.equal((await post({...v,revision:1})).status,409);
 assert.equal((await post({...v,revision:1,action:'revise',reason:'ritmo'})).status,200);
 assert.equal((await post({...v,revision:2,direction:'compra',reason:'gancho'})).status,200);
 const records=(await (await get()).json()).reviews;
 assert.deepEqual(records.map(r=>[r.revision,r.decision,r.direction]),[[3,'chosen','compra'],[2,'revision','visual'],[1,'chosen','visual']]);
 const tables=env.db.prepare('SELECT name FROM sqlite_master WHERE type=?').all('table').map(x=>x.name);
 assert.deepEqual(tables,['maya_direction_reviews']);
});
