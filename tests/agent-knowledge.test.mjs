import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {AGENT_DEFS} from '../lib/ai-team.js';
import {knowledgeIds,MARKET_PREVIEW,ensureKnowledge,readKnowledge,refreshKnowledge,
 addKnowledgeNote,reviewKnowledgeNote,knowledgeContext,tickKnowledge} from '../lib/agent-knowledge.js';
import {publicProfile} from '../lib/agent-knowledge-sources.js';
import {onRequestGet as app} from '../functions/admin/bases-agentes.js';
import {onRequestGet,onRequestPost} from '../functions/admin/bases-agentes-data.js';
const now=Date.parse('2026-12-14T21:40:00Z'),day=86400000;
const prod='https://meccartplace.pages.dev';
function fixture(){
 const sqlite=new DatabaseSync(':memory:');
 function prepare(sql,args=[]){return {sql,bind:(...val)=>prepare(sql,val),run:()=>({meta:sqlite.prepare(sql).run(...args)}),
  first:()=>sqlite.prepare(sql).get(...args),all:()=>({results:sqlite.prepare(sql).all(...args)})};}
 return {sqlite,db:{prepare,batch:async ops=>{
  sqlite.exec('BEGIN');try{const result=ops.map(x=>/^\s*SELECT/i.test(x.sql)?x.all():x.run());sqlite.exec('COMMIT');return result;}catch(e){sqlite.exec('ROLLBACK');throw e;}
 }}};
}
const env=db=>({TRAFFIC_DB:db,MELI_OAUTH_ORIGIN:MARKET_PREVIEW,MARKET_RADAR_PREVIEW:'1'});
const draft={kind:'lesson',title:'Comparação visual passou na revisão',
 body:'A ilustração mostra os dois caminhos antes de nomear as funções.',
 url:'https://example.com/referencia?token=segredo-que-nao-pode-ser-armazenado', date:'2026-12-14',days:30};
function req(origin,path,body,caller=origin){return new Request(origin+path,body?{
 method:'POST',headers:{'Content-Type':'application/json',Origin:caller},body:JSON.stringify(body)}:undefined);}
test('nove bases, duas fontes operacionalmente distintas por agente e rota protegida',async()=>{
 assert.deepEqual(knowledgeIds.slice().sort(),AGENT_DEFS.map(x=>x.id).sort());
 for(const id of knowledgeIds){
  const p=publicProfile(id);
  assert.equal(p.sources.length,2);assert.ok(p.protocols.length>0);
  assert.ok(!JSON.stringify(p).includes('SELECT'));assert.ok(!p.sources[0].read);
 }
 assert.equal(app({request:req(prod,'/admin/bases-agentes')}).status,404);
 assert.match(await app({request:req(MARKET_PREVIEW,'/admin/bases-agentes')}).text(),/Bases dos Agentes/);
 assert.equal((await onRequestGet({request:req(prod,'/admin/bases-agentes-data')})).status,404);
 assert.equal((await onRequestPost({request:req(MARKET_PREVIEW,'/admin/bases-agentes-data',{action:'refresh'},prod)})).status,403);
 const {db}=fixture(),res=await onRequestGet({env:env(db),request:req(MARKET_PREVIEW,'/admin/bases-agentes-data?agente=analyst')});
 assert.equal(res.status,200);assert.equal((await res.json()).agent.id,'analyst');
});
test('fontes deduplicadas, estados indisponível/vencido e histórico preservado',async()=>{
 const {sqlite,db}=fixture();
 sqlite.exec('CREATE TABLE offer_price_history(product_id TEXT, amount INTEGER, checked_at INTEGER);');
 sqlite.prepare('INSERT INTO offer_price_history VALUES(?,?,?)').run('ref',22345,now-120);
 await refreshKnowledge(db,'priceintel',now);await refreshKnowledge(db,'priceintel',now+600000);
 let view=await readKnowledge(db,'priceintel',now+600000);
 assert.equal(view.versions.length,1);assert.equal(view.sources[0].facts[0].value,1);
 assert.equal(view.sources[1].state,'unavailable');
 assert.equal((await readKnowledge(db,'priceintel',now+day)).sources[0].state,'stale');
 sqlite.exec('DROP TABLE offer_price_history');
 await refreshKnowledge(db,'priceintel',now+2*day);
 view=await readKnowledge(db,'priceintel',now+2*day);
 assert.equal(view.versions.length,1);assert.equal(view.sources[0].state,'unavailable');
 assert.equal(view.sources[0].facts[0].value,1);
 assert.deepEqual((await knowledgeContext(env(db),'priceintel',now+2*day)).sources,[]);
 assert.deepEqual((await readKnowledge(db,'copywriter',now+2*day)).versions,[]);
});
test('aprovação explícita, revisão versionada, expiração e nenhuma promoção de hipótese como fato',async()=>{
 const {db}=fixture();await ensureKnowledge(db);
 assert.equal(await addKnowledgeNote(db,'copywriter',draft,now),true);
 assert.equal(await addKnowledgeNote(db,'copywriter',draft,now),false);
 assert.equal(await addKnowledgeNote(db,'copywriter',{...draft,body:'Anote a senha: valor-de-teste.'},now),false);
 assert.deepEqual((await knowledgeContext(env(db),'copywriter',now)).witnessed,[]);
 const old=(await readKnowledge(db,'copywriter',now)).notes[0];
 assert.equal(old.source_url,'https://example.com/referencia');
 assert.equal(await reviewKnowledgeNote(db,'priceintel',{id:old.id,confirmed:true,decision:'approve'},now),false);
 assert.equal(await reviewKnowledgeNote(db,'copywriter',{id:old.id,confirmed:false,decision:'approve'},now),false);
 assert.equal(await reviewKnowledgeNote(db,'copywriter',{id:old.id,confirmed:true,decision:'approve'},now),true);
 assert.equal((await knowledgeContext(env(db),'copywriter',now)).witnessed.length,1);
 assert.equal(await addKnowledgeNote(db,'copywriter',{...draft,body:'Uma animação conecta a pergunta da abertura ao fechamento.',previous:old.id},now+5),true);
 assert.equal(await addKnowledgeNote(db,'copywriter',{...draft,body:'Outra revisão deve disputar o lugar da ficha anterior.',previous:old.id},now+6),true);
 const pending=(await readKnowledge(db,'copywriter',now+6)).notes;
 const next=pending.find(n=>n.body.startsWith('Uma animação'));
 assert.equal(await reviewKnowledgeNote(db,'copywriter',{id:next.id,confirmed:true,decision:'approve'},now+7),true);
 const sibling=pending.find(n=>n.body.startsWith('Outra revisão'));
 assert.equal(await reviewKnowledgeNote(db,'copywriter',{id:sibling.id,confirmed:true,decision:'approve'},now+8),false);
 assert.equal((await readKnowledge(db,'copywriter',now+8)).notes.find(n=>n.id===old.id).state,'superseded');
 assert.equal((await knowledgeContext(env(db),'copywriter',now+9)).witnessed[0].body,next.body);
 assert.equal((await knowledgeContext(env(db),'copywriter',now+31*day)).witnessed.length,0);
 assert.equal(await addKnowledgeNote(db,'copywriter',{...draft,title:'Teste futuro',kind:'hypothesis'},now+10),true);
 const hypotheses=await readKnowledge(db,'copywriter',now+10,'teste');
 assert.equal(hypotheses.notes.length,1);
 assert.equal(await reviewKnowledgeNote(db,'copywriter',{id:hypotheses.notes[0].id,confirmed:true,decision:'approve'},now+10),false);
 assert.equal(await knowledgeContext({...env(db),MELI_OAUTH_ORIGIN:prod},'copywriter',now),undefined);
});
test('a atualização programada percorre as bases, sem criar ou alterar tabelas operacionais',async()=>{
 const {sqlite,db}=fixture();
 for(let i=0;i<9;i++)await tickKnowledge(env(db),now+i*60000);
 const rows=sqlite.prepare('SELECT agent_id,COUNT(*) AS n FROM agent_kb_heads GROUP BY agent_id').all();
 assert.equal(rows.length,9);assert.ok(rows.every(r=>r.n===2));
 assert.ok(sqlite.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().every(x=>x.name.startsWith('agent_kb_')||x.name==='sqlite_sequence'));
});
