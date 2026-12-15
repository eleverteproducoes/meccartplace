import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {AGENT_DEFS} from '../lib/ai-team.js';
import {MARKET_PREVIEW,radarIds,publicRole,roleRadarData,ensureAgentRadars,openRoleForecast,settleRoleRadar,
 measureRoleForecast,noteRoleForecast,roleRadarContext} from '../lib/agent-radars.js';
import {onRequestGet,onRequestPost} from '../functions/admin/radares-agentes-data.js';
import {onRequestGet as page} from '../functions/admin/radares-agentes.js';
import {onRequestGet as team} from '../functions/admin/equipe.js';
const prod='https://meccartplace.pages.dev', now=Date.parse('2026-12-14T21:35:00Z'),week=7*86400000;
function fixture(){
 const db=new DatabaseSync(':memory:');
 function prepare(sql,args=[]){return {bind:(...values)=>prepare(sql,values),run:()=>({meta:db.prepare(sql).run(...args)}),first:()=>db.prepare(sql).get(...args),all:()=>({results:db.prepare(sql).all(...args)})};}
 return {db,d1:{prepare,batch:async items=>items.map(x=>x.all())}};
}
function request(host,path,body,origin=host){
 return new Request(host+path,body?{method:'POST',headers:{'Content-Type':'application/json',Origin:origin},body:JSON.stringify(body)}:undefined);
}
test('todos os papéis existentes têm métricas próprias e o radar não existe em produção',async()=>{
 assert.deepEqual(radarIds.slice().sort(),AGENT_DEFS.map(a=>a.id).sort());
 const unique=new Set();
 for(const id of radarIds){
  const role=publicRole(id);assert.ok(role.focus.length>30);assert.ok(role.metrics.some(x=>x.method==='auto'));assert.ok(role.metrics.some(x=>x.method==='manual'));
  for(const m of role.metrics){assert.equal(m.sql,undefined);assert.equal(unique.has(m.key),false);unique.add(m.key);}
 }
 assert.equal(publicRole('__proto__'),null);
 assert.equal(page({request:request(prod,'/admin/radares-agentes')}).status,404);
 assert.doesNotMatch(await team({request:request(prod,'/admin/equipe')}).text(),/radares-agentes/);
 assert.match(await team({request:request(MARKET_PREVIEW,'/admin/equipe')}).text(),/radares-agentes/);
 assert.equal((await onRequestGet({request:request(prod,'/admin/radares-agentes-data')})).status,404);
 assert.equal((await onRequestPost({request:request(MARKET_PREVIEW,'/admin/radares-agentes-data',{agent:'ceo'},prod)})).status,403);
});
test('hipóteses apuram apenas sua janela; fontes ausentes e papéis trocados não simulam resultado',async()=>{
 const {db,d1}=fixture();await ensureAgentRadars(d1);
 db.exec('CREATE TABLE offer_price_history(product_id TEXT,amount INTEGER,checked_at INTEGER);');
 const source=(p,at)=>db.prepare('INSERT INTO offer_price_history VALUES(?,500,?)').run(p,at);
 source('antes',now-1);
 const mobile={title:'Dois produtos com cotações confirmadas no período',metric:'priced_products',target:2,days:7,direction:'gte'};
 assert.equal(await openRoleForecast(d1,'priceintel',mobile,now),true);
 assert.equal(await openRoleForecast(d1,'priceintel',mobile,now),false);
 assert.equal(await openRoleForecast(d1,'copywriter',mobile,now),false);
 const studio={title:'A retenção do Reel chega a 35% aos três segundos?',metric:'retention',target:35,days:7,direction:'gte'};
 assert.equal(await openRoleForecast(d1,'copywriter',studio,now),true);
 const gab={title:'Chegaremos a dois links conferidos no período?',metric:'link_proofs',target:2,days:7,direction:'gte'};
 assert.equal(await openRoleForecast(d1,'partnerhunter',gab,now),true);
 const f=(await roleRadarData(d1,'priceintel',now)).predictions[0],c=(await roleRadarData(d1,'copywriter',now)).predictions[0];
 assert.equal(f.baseline,1);
 const against={id:f.id,kind:'against',note:'O anúncio de referência mudou de variante.',url:'/admin/ofertas'};
 assert.equal(await noteRoleForecast(d1,'copywriter',against,now),false);
 assert.equal(await noteRoleForecast(d1,'priceintel',against,now),true);
 assert.equal(await noteRoleForecast(d1,'priceintel',against,now),false);
 const evidence={id:c.id,value:34.53,attested:true,url:'/admin/criativos',note:'Amostra manual de uma única peça, medida aos três segundos.'};
 assert.equal(await measureRoleForecast(d1,'copywriter',evidence,now),false);
 source('novo-1',now+1);source('novo-1',now+2);source('novo-2',now+3);source('fora',now+week);
 await settleRoleRadar(d1,now+week+1);
 const outcome=(await roleRadarData(d1,'priceintel',now+week+1)).predictions[0];
 assert.equal(outcome.status,'met');assert.equal(outcome.observed,2);assert.equal(outcome.notes[0].kind,'against');
 const without=(await roleRadarData(d1,'partnerhunter',now+week+1)).predictions[0];
 assert.equal(without.status,'inconclusive');assert.equal(without.observed,null);
 assert.equal(await measureRoleForecast(d1,'copywriter',evidence,now+week+2),true);
 assert.equal((await roleRadarData(d1,'copywriter',now+week+2)).predictions[0].status,'not_met');
 assert.equal(await measureRoleForecast(d1,'copywriter',{...evidence,value:48},now+week+3),false);
 assert.deepEqual(db.prepare('SELECT name FROM sqlite_master WHERE type=\'table\' ORDER BY name').all().map(x=>x.name),
  ['offer_price_history','role_forecasts','role_radar_notes']);
});
test('contexto do agente sai apenas no Preview e nunca envia texto de nota ou título a modelos',async()=>{
 const {d1}=fixture(),env={TRAFFIC_DB:d1,MARKET_RADAR_PREVIEW:'1',MELI_OAUTH_ORIGIN:MARKET_PREVIEW};
 await ensureAgentRadars(d1);
 assert.ok(await openRoleForecast(d1,'researcher',{title:'Texto não vai ao contexto do modelo',metric:'demand_requests',target:5,days:7,direction:'gte'},now));
 assert.equal(await roleRadarContext({...env,MELI_OAUTH_ORIGIN:prod},'researcher',now),undefined);
 const r=await roleRadarContext(env,'researcher',now);
 assert.equal(r.open[0].target,5);assert.ok(!JSON.stringify(r).includes('Texto não vai'));
});
