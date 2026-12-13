import {DatabaseSync} from 'node:sqlite';
import test from 'node:test';
import assert from 'node:assert/strict';
import {schema,configure,inspect} from '../lib/operation-audit.js';
function fixture(){
 const d=new DatabaseSync(':memory:');
 d.exec(`CREATE TABLE job_heartbeat(id PRIMARY KEY,checked);INSERT INTO job_heartbeat VALUES(1,1);
 CREATE TABLE ai_logs(id PRIMARY KEY,agent_id,created_at,status,duration_ms);
 CREATE TABLE agent_samples(id PRIMARY KEY,agent_id,created_at,status,duration_ms,arm,rating);
 CREATE TABLE store_autopilot_settings(id PRIMARY KEY,emergency_stop);
 INSERT INTO store_autopilot_settings VALUES(1,0);
 INSERT INTO agent_samples VALUES(1,'a',1,'ok',4,1,1);`);
 for(let i=1;i<15;i++)d.prepare("INSERT INTO ai_logs VALUES(?,'a',?,'ok',4)").run(i,i);
 for(const sql of schema)d.exec(sql);
 const db={prepare(sql){let args=[];return {bind(...v){args=v;return this},first(){return d.prepare(sql).get(...args)},run(){const s=d.prepare(sql);return s.columns().length?{results:s.all(...args)}:{meta:s.run(...args)}}}},batch:items=>items.map(s=>s.run())};
 return {db,d,tick:n=>d.prepare('UPDATE job_heartbeat SET checked=? WHERE id=1').run(n),state:()=>inspect(db,1000000)};
}
test('Limite, intervalo e preservação de avaliações',async()=>{
 const {db,d,tick,state}=fixture();
 tick(100);assert.equal((await state()).results[1].count,13);
 assert.ok(await configure(db,'enable',1,200));tick(300000);
 assert.equal((await state()).events[0].total,10);
 tick(310000);assert.equal((await state()).results[1].count,3);
 tick(600000);assert.equal((await state()).results[1].count,0);
 tick(900000);assert.equal((await state()).events.length,3);
 assert.equal(d.prepare('SELECT rating FROM agent_samples WHERE id=1').get().rating,1);
});
test('Freio bloqueia recuperação manual e automática e permite desligar',async()=>{
 const {db,d,tick,state}=fixture();
 await configure(db,'enable',1,10);d.exec('UPDATE store_autopilot_settings SET emergency_stop=1');
 tick(300000);assert.equal((await state()).events.length,1);
 assert.equal(await configure(db,'repair',2,30),false);
 assert.ok(await configure(db,'disable',2,40));
 assert.equal(await configure(db,'enable',3,50),false);
});
test('Versão obsoleta, reparo manual e fontes ausentes',async()=>{
 const {db,state}=fixture();
 assert.equal(await configure(db,'repair',0,1),false);
 assert.ok(await configure(db,'repair',1,2));
 const r=await state();assert.equal(r.events[0].total,10);assert.equal(r.results.at(-1).count,null);
});