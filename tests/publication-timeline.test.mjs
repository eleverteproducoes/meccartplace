import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { ensurePublicationTimeline, publicationTimelines } from '../lib/publication-timeline.js';
import { onRequestGet as sala } from '../functions/admin/publicacao.js';

function setup(){
 const sql=new DatabaseSync(':memory:');
 sql.exec(`CREATE TABLE ai_proposals(id TEXT PRIMARY KEY,kind TEXT,title TEXT,status TEXT,created_at INTEGER,payload_json TEXT);
  CREATE TABLE ai_creatives(id TEXT PRIMARY KEY,title TEXT,status TEXT,updated_at INTEGER,product_id TEXT,campaign_id TEXT,
   format TEXT,story_headline TEXT,story_cta TEXT,caption TEXT,image_url TEXT,price_label TEXT,reel_script_json TEXT);
  CREATE TABLE publication_review_receipts(proposal_id TEXT,fingerprint TEXT,campaign_id TEXT,recorded_at INTEGER,PRIMARY KEY(proposal_id,fingerprint));`);
 const db={prepare(q){let p=[];const part={bind(...values){p=values;return part;},
  async first(){return sql.prepare(q).get(...p);},async all(){return {results:sql.prepare(q).all(...p)};},
  async batchStep(){const s=sql.prepare(q);return /^\s*SELECT\b/i.test(q)?{results:s.all(...p)}:{meta:{changes:Number(s.run(...p).changes)}};}
 };return part;},async batch(parts){sql.exec('BEGIN');try{const r=[];for(const p of parts)r.push(await p.batchStep());sql.exec('COMMIT');return r;}catch(e){sql.exec('ROLLBACK');throw e;}}};
 return {db,sql};
}
const p={productId:'lattafa-asad',variant:'100 ml',caption:'Madeiras e café.',link:'https://meli.la/Example',amount:24990,
 sources:[{title:'Fabricante',url:'https://example.com/asad'}]};
const old='og-'+'a'.repeat(32),next='og-'+'b'.repeat(32);
test('uses real stored before/after values, and never invents prior decision dates',async()=>{
 const {db,sql}=setup();
 const insert=sql.prepare('INSERT INTO ai_proposals VALUES (?,?,?,?,?,?)');
 insert.run(old,'organic_editorial','Asad','applied',1000,JSON.stringify(p));
 insert.run('ig-reply-99','social_reply','Resposta particular','reviewed',1000,'{"comment":"não incluir"}');
 await ensurePublicationTimeline(db);await ensurePublicationTimeline(db);
 sql.prepare('INSERT INTO publication_review_receipts VALUES (?,?,?,?)').run(old,'historic','c-x',2000);
 insert.run(next,'organic_editorial','Asad','awaiting_review',3000,JSON.stringify({...p,caption:'Pimenta-preta e café.',amount:23990}));
 sql.prepare("UPDATE ai_proposals SET status='applied' WHERE id=?").run(next);
 const output=await publicationTimelines(db,next);
 assert.equal(output.items.length,1);
 assert.equal(output.events.filter(x=>x.event==='observed').length,1);
 assert.equal(output.events.find(x=>x.event==='observed').decisionTimeKnown,false);
 const release=output.events.find(x=>x.event==='sent');
 assert.equal(release.materialKnown,false);
 assert.equal(release.at,2000);
 const proposed=output.events.find(i=>i.event==='created');
 assert.deepEqual(proposed.changes.map(x=>x.label),['Legenda','Preço']);
 assert.equal(proposed.changes[0].before,'Madeiras e café.');
 assert.equal(proposed.changes[0].after,'Pimenta-preta e café.');
 const decided=output.events[0];assert.equal(decided.status,'applied');assert.equal(decided.changes.length,0);
 sql.prepare('DELETE FROM ai_proposals WHERE id=?').run(next);
 const afterDelete=await publicationTimelines(db,next);
 assert.equal(afterDelete.events[0].status,'deleted');
});
test('Studio uses exact scene changes and real manual receipts without confusing them with observed drafts',async()=>{
 const {db,sql}=setup();await ensurePublicationTimeline(db);
 sql.prepare('INSERT INTO ai_creatives VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)').run('cr-asad','Asad 9:16','pending_review',700,
  'lattafa-asad','c-demo','story','Gancho','Confira','Legenda','/media/foto.webp','',JSON.stringify({videoPlan:{scenes:[{time:'0 a 3 s',screenText:'Abre com baunilha'}]}}));
 sql.prepare("UPDATE ai_creatives SET reel_script_json=? WHERE id=?").run(JSON.stringify({videoPlan:{scenes:[{time:'0 a 3 s',screenText:'Abre com café'}]}}),'cr-asad');
 sql.prepare('INSERT INTO publication_timeline_sent VALUES (?,?,?,?,?,?)').run('cr-asad','700',Date.now()+10,'Texto enviado','https://meli.la/Example','instagram');
 const out=await publicationTimelines(db,'cr-asad');
 assert.equal(out.events.find(e=>e.event==='sent').materialKnown,true);
 assert.equal(out.events.find(e=>e.event==='sent').caption,'Texto enviado');
 const r=out.events.find(e=>e.event==='changed').changes[0];assert.equal(r.label,'Roteiro');assert.match(r.after,/café/);
});
test('publication timeline UI is only included in Preview',async()=>{
 const page=origin=>sala({request:new Request(origin+'/admin/publicacao')}).text();
 assert.match(await page('https://feature-control-theme.meccartplace.pages.dev'),/id="historico-publicacao"/);
 assert.doesNotMatch(await page('https://meccartplace.pages.dev'),/id="historico-publicacao"/);
});
