import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { ensureMarketing, saveCampaign } from '../lib/marketing.js';
import { ensureAffiliateReconciliation } from '../functions/admin/affiliate-reconciliation.js';
import { onRequestGet, onRequestPost } from '../functions/admin/campaign-pace.js';
import { ensureCampaignPace, readCampaignPace, setCampaignPace, WEEK, PACE_PREVIEW } from '../lib/campaign-pace.js';
import { decisionArea } from '../assets/decision-model.js';

async function setup(){
 const sql=new DatabaseSync(':memory:');
 const db={prepare(q){
   let a=[];
   const o={bind(...args){a=args;return o;},first(){return sql.prepare(q).get(...a);},all(){return /^\s*(SELECT|WITH)\b/i.test(q)?{results:sql.prepare(q).all(...a)}:o.run();},
   run(){return {meta:{changes:Number(sql.prepare(q).run(...a).changes)}};}};return o;
  },batch(items){
   sql.exec('BEGIN');
   try{const out=items.map(i=>i.all());sql.exec('COMMIT');return out;}
   catch(e){sql.exec('ROLLBACK');throw e;}
  }};
 await ensureMarketing(db);await ensureAffiliateReconciliation(db);
 return {db,sql};
}
const id=n=>'c-'+String(n).padStart(24,'0');
const row=(n,status='planned',medium='social')=>({
 id:id(n),name:'Teste '+n,channel:'instagram',medium,status,date:'2026-12-14',caption:'Confira o catálogo',target:'catalog'
});
const put=(db,n,state,medium)=>saveCampaign(db,row(n,state,medium),0);
const end=(sql,n,status)=>sql.prepare('UPDATE marketing_campaigns SET status=? WHERE id=?').run(status,id(n));

test('limita rascunhos e ativações, preserva campanhas abertas e permite retomar a mesma campanha',async()=>{
 const {db,sql}=await setup();
 for(let n=1;n<=5;n++)await put(db,n,'planned');
 await ensureCampaignPace(db);await ensureCampaignPace(db);
 assert.equal((await readCampaignPace(db)).capacity.planned,5);
 await assert.rejects(put(db,6,'planned'),/MC_PACE_PLANNED/);
 end(sql,1,'active');
 assert.throws(()=>end(sql,2,'active'),/MC_PACE_ACTIVE/);
 sql.prepare('UPDATE marketing_campaigns SET status=\'active\', name=? WHERE id=?').run('Pode editar a atual',id(1));
 end(sql,1,'paused');
 assert.throws(()=>end(sql,2,'active'),/MC_PACE_WINDOW/);
 end(sql,1,'active');
 assert.equal(sql.prepare('SELECT COUNT(*) AS n FROM campaign_pace_launches').get().n,1);
 end(sql,1,'finished');
 sql.exec(`UPDATE campaign_pace_launches SET at_ms=at_ms-${WEEK+1000}`);
 end(sql,2,'active');
 end(sql,3,'finished');end(sql,4,'finished');
 assert.equal(await put(db,6,'planned'),true);
 assert.equal((await readCampaignPace(db)).capacity.planned,2);
});

test('bloqueia social pago, não promove com cliques sozinhos e registra mudanças somente após decisão versionada',async()=>{
 const {db,sql}=await setup();await ensureCampaignPace(db);
 await assert.rejects(put(db,10,'active','paid_social'),/MC_PACE_PAID/);
 assert.equal(await put(db,11,'active'),true);
 const now=Date.now(),date=new Date(now).toISOString().slice(0,10);
 sql.prepare("UPDATE marketing_campaigns SET target='lattafa-asad' WHERE id=?").run(id(11));
 sql.prepare('INSERT INTO marketing_metrics VALUES(?,?,?,?)').run(date,id(11),'lattafa-asad',27);
 const decide=(target,version)=>setCampaignPace(db,{target,version,reason:'Conferência manual de demanda.'},now);
 sql.prepare('UPDATE campaign_pace SET since_ms=?').run(now-WEEK-1000);
 assert.equal(await decide(1,1),false);
 sql.prepare('INSERT INTO affiliate_campaign_labels VALUES(?,?,?,?)').run('mercadolivre','pilot1',id(11),now);
 const earn=sql.prepare('INSERT INTO affiliate_commissions VALUES(?,?,?,?,?,?,?)');
 earn.run('mercadolivre','ref1','pilot1','pending',500,date,now);
 assert.equal(await decide(1,1),false);
 sql.prepare("UPDATE affiliate_commissions SET status='approved'").run();
 const pending=await readCampaignPace(db,now);
 assert.equal(pending.canAdvance,true);
 assert.equal(await decide(2,1),false);
 assert.equal(await decide(1,1),true);
 assert.equal(await decide(0,1),false);
 assert.equal((await readCampaignPace(db,now)).current.active,2);
 assert.equal(await put(db,12,'active'),true);
 assert.equal(await decide(0,2),true);
 assert.equal((await readCampaignPace(db,now)).capacity.active,2);
 assert.equal((await readCampaignPace(db,now)).history.length,2);
});

test('separa produtos, marketing, redes, preço, site e operação e limita endpoint ao Preview',async()=>{
 assert.equal(decisionArea({kind:'add_gallery_images'}),'product');
 assert.equal(decisionArea({kind:'organic_editorial'}),'marketing');
 assert.equal(decisionArea({kind:'social_reply'}),'social');
 assert.equal(decisionArea({kind:'update_product',payload:{changes:{price:1}}}),'price');
 assert.equal(decisionArea({kind:'update_seo'}),'site');
 assert.equal(decisionArea({kind:'council_decision',topic:'Campanhas'}),'operation');
 assert.equal((await onRequestGet({request:new Request('https://meccartplace.pages.dev/admin/campaign-pace')})).status,404);
 assert.equal((await onRequestPost({request:new Request(PACE_PREVIEW+'/admin/campaign-pace',{method:'POST',headers:{Origin:'https://outro.example'}})})).status,403);
});

test('tentativa de criar lote quando resta uma vaga não deixa rascunho parcial',async()=>{
 const {db,sql}=await setup();await ensureCampaignPace(db);
 await put(db,1,'planned');await put(db,2,'planned');
 const add=n=>db.prepare("INSERT INTO marketing_campaigns VALUES(?, 'Teste', 'instagram','social','planned','2026-12-14','Texto','catalog',1,1,1)").bind(id(n));
 assert.throws(()=>db.batch([add(3),add(4)]),/MC_PACE_PLANNED/);
 assert.equal(sql.prepare('SELECT COUNT(*) AS total FROM marketing_campaigns').get().total,2);
});
