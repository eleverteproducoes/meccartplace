import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {cycle} from '../lib/editorial-cycle.js';
import {onRequest} from '../functions/admin/editorial-cycle.js';
import {PANEL_PREVIEW} from '../assets/panel-navigation-model.js';
test('Private daily drafts, backpressure, decisions and stop',async()=>{
 const sql=new DatabaseSync(':memory:');
 sql.exec('CREATE TABLE store_autopilot_settings(id INTEGER PRIMARY KEY,emergency_stop INTEGER);INSERT INTO store_autopilot_settings VALUES(1,1)');
 const db={batch:async q=>q.map(s=>s.run()),prepare(q){
  const s=sql.prepare(q);let p=[];
  return {bind(...a){p=a;return this},run:()=>({meta:s.run(...p)}),first:()=>s.get(...p),all:()=>({results:s.all(...p)})};
 }};
 const count=()=>sql.prepare('SELECT COUNT(*) n FROM editorial_drafts').get().n;
 const start=Date.UTC(2026,11,17,3),day=86400000;
 await cycle(db,start);assert.equal(count(),0);
 sql.exec('UPDATE store_autopilot_settings SET emergency_stop=0');
 await Promise.all([cycle(db,start),cycle(db,start)]);
 assert.equal(count(),1);
 for(let i=1;i<=3;i++)await cycle(db,start+i*day);
 assert.equal(count(),3);
 const call=(origin,body)=>onRequest({env:{TRAFFIC_DB:db},request:new Request(origin+'/admin/editorial-cycle',body?{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify(body)}:{})});
 assert.equal((await call('https://meccartplace.pages.dev')).status,404);
 const data=await (await call(PANEL_PREVIEW)).json();
 assert.equal(data.drafts.length,3);assert.equal(data.clock.state,'pending');
 for(const {slot} of data.drafts.slice(0,2)){
  const body={slot,decision:'action'};
  assert.equal((await call(PANEL_PREVIEW,body)).status,200);
  assert.equal((await call(PANEL_PREVIEW,body)).status,409);
 }
 await cycle(db,start+3*day);assert.equal(count(),4);
 assert.equal(JSON.parse(sql.prepare('SELECT body FROM editorial_drafts ORDER BY slot DESC LIMIT 1').get().body).lead,'action');
 for(let i=4;i<10;i++){
  sql.exec("UPDATE editorial_drafts SET decision='skip'");
  await cycle(db,start+i*day);
 }
 assert.equal(count(),7);
 assert.equal(sql.prepare('SELECT state FROM editorial_clock').get().state,'complete');
 sql.close();
});
