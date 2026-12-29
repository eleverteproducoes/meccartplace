import test from 'node:test';
import assert from 'node:assert/strict';
import {timingSafeEqual} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {onRequest as auth} from '../functions/admin/_middleware.js';
import {onRequestGet as list,onRequestPost as decide} from '../functions/admin/site-release.js';
import {createSiteDraft,requireSiteReleaseSchema} from '../lib/site-release.js';
import {readSite} from '../lib/site.js';
import {backfillSiteReleaseOutbox,verifyOutboxItem} from '../lib/site-release-outbox.js';
const origin='https://feature-control-theme.meccartplace.pages.dev';
const actor='admin-session:'+'a'.repeat(64);
function fixture(t){
 const sql=new DatabaseSync(':memory:');sql.exec(readFileSync('infra/001-foundation.sql','utf8'));
 class Stmt{
 constructor(q,args=[]){this.q=q;this.args=args}
 bind(...a){return new Stmt(this.q,a)}
 async first(){return sql.prepare(this.q).get(...this.args)??null}
 async all(){return {results:sql.prepare(this.q).all(...this.args)}}
 async run(){return {meta:{changes:Number(sql.prepare(this.q).run(...this.args).changes)}}}
 }
 const db={prepare:q=>new Stmt(q),async batch(items){sql.exec('BEGIN');try{const r=[];for(const i of items)r.push(await i.run());sql.exec('COMMIT');return r;}catch(e){sql.exec('ROLLBACK');throw e;}}};
 if(!crypto.subtle.timingSafeEqual){Object.defineProperty(crypto.subtle,'timingSafeEqual',{configurable:true,value:(a,b)=>timingSafeEqual(Buffer.from(a),Buffer.from(b))});t.after(()=>delete crypto.subtle.timingSafeEqual);}
 const network=t.mock.method(globalThis,'fetch',()=>{throw Error('unexpected outbound')});
 t.after(()=>{assert.equal(network.mock.callCount(),0);sql.close();});
 const env={TRAFFIC_DB:db,ADMIN_PASSWORD:'fixture-password-for-release-C2-123456'};
 async function login(){const res=await auth({request:new Request(origin+'/admin/login',{method:'POST',headers:{Origin:origin},body:new URLSearchParams({password:env.ADMIN_PASSWORD})}),env,data:{},next(){throw Error('login')}});assert.equal(res.status,303);return {Cookie:res.headers.get('Set-Cookie').split(';')[0]};}
 const call=(body,headers={},query='')=>{const request=new Request(origin+'/admin/site-release'+query,{method:body?'POST':'GET',headers:{Accept:'application/json',Origin:origin,'Content-Type':'application/json',...headers},...(body?{body:JSON.stringify(body)}:{})}),data={};return auth({request,env,data,next:()=> (body?decide:list)({request,env,data})});};
 const migration=()=>{sql.exec(readFileSync('infra/005-site-release-preview.sql','utf8'));sql.exec(readFileSync('infra/015-transaction-invariants-preview.sql','utf8'));};
 const outboxMigration=()=>sql.exec(readFileSync('infra/009-site-release-outbox-preview.sql','utf8'));
 const count=()=>sql.prepare('SELECT COUNT(*) n FROM site_versions').get().n;
 const draft=async title=>{const site=structuredClone(await readSite(db));site.fields.seoTitle=title;return createSiteDraft(db,{site,baseRevision:site.revision,actor});};
 return {sql,db,call,login,draft,migration,outboxMigration,count,basic:{Authorization:'Basic '+btoa('admin:'+env.ADMIN_PASSWORD)}};
}
test('C2 release: missing migration closed, signed second decision, exact content and separate receipt',async t=>{
 const {sql,db,call,login,draft,migration,count,basic}=fixture(t);
 await assert.rejects(requireSiteReleaseSchema(db),/SITE_RELEASE_SCHEMA_REQUIRED/);
 await assert.rejects(draft('Teste'),/SITE_RELEASE_SCHEMA_REQUIRED/);assert.equal(count(),0);
 migration();migration();
 const release=await draft('Título C2 A');assert.ok(release);
 const b={id:release.id,fingerprint:release.fingerprint,confirmed:true};
 const session=await login();
 assert.equal((await call({...b,action:'approve'},basic)).status,403);
 assert.equal((await call({...b,action:'publish'},session)).status,409);
 assert.equal((await call({...b,action:'approve',confirmed:false},session)).status,400);
 assert.equal((await call({...b,action:'approve',fingerprint:'b'.repeat(64)},session)).status,409);
 assert.equal((await call({...b,action:'approve'},session)).status,200);assert.equal(count(),0);
 assert.equal((await call({...b,action:'approve'},session)).status,409);
 const summary=await (await call(null,basic)).json();assert.equal(summary.requests.length,1);assert.equal(summary.requests[0].content,undefined);
 const detail=await (await call(null,session,'?id='+release.id)).json();assert.equal(detail.request.content.fields.seoTitle,'Título C2 A');assert.equal(detail.request.comparisonBase.revision,0);
 assert.match(detail.request.createdBy,/^admin-session:[a-f0-9]{12}$/);
 const second=await draft('Título C2 B');assert.ok(second);assert.equal(count(),0);
 const published=await call({...b,action:'publish'},session);assert.equal(published.status,200,await published.clone().text());assert.equal(count(),1);
 assert.equal((await readSite(db)).fields.seoTitle,'Título C2 A');
 assert.equal((await call({...b,action:'publish'},session)).status,409);
 assert.equal((await call({...b,id:second.id,fingerprint:second.fingerprint,action:'approve'},session)).status,409);
 assert.equal((await call({...b,id:second.id,fingerprint:second.fingerprint,action:'discard'},session)).status,200);
 const row=sql.prepare('SELECT * FROM site_release_requests WHERE id=?').get(release.id);
 assert.match(row.approved_by,/^admin-session:[a-f0-9]{64}$/);assert.equal(row.approved_by,row.decided_by);assert.ok(row.decided_at>=row.approved_at);
 assert.equal(sql.prepare('SELECT COUNT(*) n FROM publication_audit').get().n,1);
});
test('C2 release: publish batch failure rolls back receipt, site and approval remain unchanged',async t=>{
 const {sql,call,login,draft,migration,count}=fixture(t);migration();const session=await login();
 const r=await draft('Título transacional');assert.ok(r);
 const b={id:r.id,fingerprint:r.fingerprint,confirmed:true};
 assert.equal((await call({...b,action:'approve'},session)).status,200);
 sql.exec('DROP TABLE transaction_invariants');
 assert.equal((await call({...b,action:'publish'},session)).status,503);assert.equal(count(),0);
 sql.exec(readFileSync('infra/015-transaction-invariants-preview.sql','utf8'));
 sql.exec("CREATE TRIGGER reject_revision BEFORE INSERT ON site_versions BEGIN SELECT RAISE(ABORT,'fixture failure'); END;");
 assert.equal((await call({...b,action:'publish'},session)).status,503);assert.equal(count(),0);
 const row=sql.prepare('SELECT status,decided_at FROM site_release_requests WHERE id=?').get(r.id);assert.equal(row.status,'approved');assert.equal(row.decided_at,null);
 sql.exec('DROP TRIGGER reject_revision');
 // Silent omission must not commit the publication ledger without its revision.
 sql.exec("CREATE TRIGGER silent_revision BEFORE INSERT ON site_versions BEGIN SELECT RAISE(IGNORE); END;");
 assert.equal((await call({...b,action:'publish'},session)).status,503);assert.equal(count(),0);
 assert.equal(sql.prepare('SELECT status FROM site_release_requests WHERE id=?').get(r.id).status,'approved');
 sql.exec('DROP TRIGGER silent_revision');
 assert.equal((await call({...b,action:'publish'},session)).status,200);assert.equal(count(),1);
});
test('C2 release: deleted referenced media and same-revision base mutation fail closed',async t=>{
 const {sql,db,call,login,migration,count}=fixture(t);migration();const session=await login();
 const site=structuredClone(await readSite(db));const media='c'.repeat(64);
 sql.exec('CREATE TABLE media_library (id TEXT PRIMARY KEY,name TEXT,size INTEGER,created INTEGER,bytes BLOB)');
 sql.prepare('INSERT INTO media_library VALUES(?,?,?,?,?)').run(media,'fixture',20,1,new Uint8Array(20));
 site.products[0].image='/media/'+media+'.webp';
 const release=await createSiteDraft(db,{site,baseRevision:0,actor});assert.ok(release);
 const b={id:release.id,fingerprint:release.fingerprint,confirmed:true};
 assert.equal((await call({...b,action:'approve'},session)).status,200);
 sql.prepare('DELETE FROM media_library WHERE id=?').run(media);
 assert.equal((await call({...b,action:'publish'},session)).status,409);assert.equal(count(),0);
 assert.equal((await call({...b,action:'publish',extra:'x'.repeat(1200)},session)).status,413);assert.equal(count(),0);
 const initial=structuredClone(await readSite(db));
 sql.prepare('INSERT INTO site_versions VALUES(1,?)').run(JSON.stringify({fields:initial.fields,products:initial.products}));
 initial.fields.seoTitle='Nova alteração C2';
 const second=await createSiteDraft(db,{site:initial,baseRevision:1,actor});assert.ok(second);
 const secondBody={id:second.id,fingerprint:second.fingerprint,confirmed:true};
 assert.equal((await call({...secondBody,action:'approve'},session)).status,200);
 initial.fields.seoTitle='Mudança concorrente na base anterior';
 sql.prepare('UPDATE site_versions SET content=? WHERE revision=1').run(JSON.stringify({fields:initial.fields,products:initial.products}));
 assert.equal((await call({...secondBody,action:'publish'},session)).status,409);assert.equal(count(),1);
});
test('C4 release: outbox unavailable fails closed; all newly-visible tasks are atomic and no external work runs',async t=>{
 const {sql,db,call,login,migration,outboxMigration,count}=fixture(t);migration();const session=await login();
 const site=structuredClone(await readSite(db));
 for(let i=0;i<7;i++)site.products.push({...site.products[0],id:'p-'+String(i).padStart(20,'a'),name:'Novo produto fictício '+i,link:'https://meli.la/FixtureC'+i,visible:true,...(i===6?{images:[site.products[0].image,site.products[1].image]}:{})});
 const release=await createSiteDraft(db,{site,baseRevision:0,actor});assert.ok(release);
 const b={id:release.id,fingerprint:release.fingerprint,confirmed:true};
 assert.equal((await call({...b,action:'approve'},session)).status,200);
 const noSchema=await call({...b,action:'publish'},session);assert.equal(noSchema.status,503);assert.equal(count(),0);
 outboxMigration();outboxMigration();
 sql.exec("CREATE TRIGGER fail_outbox BEFORE INSERT ON site_release_outbox BEGIN SELECT RAISE(ABORT,'fixture failure'); END;");
 assert.equal((await call({...b,action:'publish'},session)).status,503);assert.equal(count(),0);
 assert.equal(sql.prepare('SELECT status FROM site_release_requests WHERE id=?').get(release.id).status,'approved');
 assert.equal(sql.prepare('SELECT COUNT(*) n FROM site_release_outbox').get().n,0);
 sql.exec('DROP TRIGGER fail_outbox');
 // Partial outbox write suppressed by a trigger rolls back the whole site version.
 sql.exec("CREATE TRIGGER silent_outbox BEFORE INSERT ON site_release_outbox WHEN NEW.kind='seo' BEGIN SELECT RAISE(IGNORE); END;");
 assert.equal((await call({...b,action:'publish'},session)).status,503);assert.equal(count(),0);
 assert.equal(sql.prepare('SELECT COUNT(*) n FROM site_release_outbox').get().n,0);
 assert.equal(sql.prepare('SELECT status FROM site_release_requests WHERE id=?').get(release.id).status,'approved');
 sql.exec('DROP TRIGGER silent_outbox');
 const published=await call({...b,action:'publish'},session);assert.equal(published.status,200,await published.clone().text());
 const result=await published.json();assert.equal(result.postPublish,'pending_c4');assert.equal(result.outbox.counts.total,20);assert.equal(result.outbox.counts.pending,20);
 assert.equal((await call({...b,action:'publish'},session)).status,409);
 assert.equal(sql.prepare('SELECT post_publish_state FROM site_release_requests WHERE id=?').get(release.id).post_publish_state,'pending_c4');
 const detail=await (await call(null,session,'?id='+release.id)).json();assert.equal(detail.request.postPublish,'pending_c4');assert.equal(detail.request.outbox.items.length,20);
 assert.equal(sql.prepare('SELECT COUNT(*) n FROM site_release_outbox').get().n,20);
 assert.equal(sql.prepare('SELECT COUNT(DISTINCT product_id) n FROM site_release_outbox').get().n,7);
 assert.equal(sql.prepare("SELECT COUNT(*) n FROM sqlite_master WHERE type='table' AND name='ai_proposals'").get().n,0);
});

test('C4 legacy backfill uses only exact historical human receipt, never guesses old public data',async t=>{
 const {sql,db,call,login,migration,outboxMigration}=fixture(t);migration();const session=await login();
 const site=structuredClone(await readSite(db));
 site.products.push({...site.products[0],id:'p-'+'b'.repeat(20),name:'Legado fictício',link:'https://meli.la/TesteAntigo',visible:true});
 const release=await createSiteDraft(db,{site,baseRevision:0,actor});assert.ok(release);
 assert.equal((await call({id:release.id,fingerprint:release.fingerprint,confirmed:true,action:'approve'},session)).status,200);
 // Simulate the exact C2 receipt and version already committed before 009.
 const saved=sql.prepare('SELECT * FROM site_release_requests WHERE id=?').get(release.id);
 sql.prepare("UPDATE site_release_requests SET status='published',decided_by=?,decided_at=?,published_revision=1,post_publish_state='pending_c4' WHERE id=?").run(actor,saved.approved_at+1,release.id);
 sql.prepare('INSERT INTO site_versions VALUES(1,?)').run(saved.content);
 // Another public revision without any release receipt is not imported.
 sql.prepare('INSERT INTO site_versions VALUES(2,?)').run(saved.content);
 const invalidId='sr-00000000-0000-0000-0000-000000000000';
 sql.prepare(`INSERT INTO site_release_requests(id,kind,source,status,base_revision,base_content,content,proposal_json,guide_base_json,fingerprint,created_by,created_at,approved_by,approved_at,decided_by,decided_at,published_revision,post_publish_state)
  SELECT ?,kind,source,status,base_revision,base_content,content,proposal_json,guide_base_json,?,created_by,created_at,approved_by,approved_at,decided_by,approved_at,published_revision,post_publish_state FROM site_release_requests WHERE id=?`).run(invalidId,'0'.repeat(64),release.id);
 outboxMigration();outboxMigration();
 assert.equal(sql.prepare('SELECT COUNT(*) n FROM site_release_outbox').get().n,0);
 const before=(await call(null,session,'?id='+release.id));assert.equal((await before.json()).request.outbox.counts.total,0);
 assert.deepEqual(await backfillSiteReleaseOutbox(db,{limit:1}),{enqueued:0,skipped:1});
 assert.equal(sql.prepare('SELECT COUNT(*) n FROM site_release_outbox_backfill_checks WHERE release_id=?').get(invalidId).n,1);
 assert.deepEqual(await backfillSiteReleaseOutbox(db,{limit:1}),{enqueued:3,skipped:0});
 assert.deepEqual(await backfillSiteReleaseOutbox(db),{enqueued:0,skipped:0});
 const row=sql.prepare("SELECT * FROM site_release_outbox WHERE kind='creative'").get();
 assert.equal(row.site_revision,1);
 assert.ok(await verifyOutboxItem(db,row));
 // Current revision may differ, but content and visibility of exact product must still match.
 const changed=JSON.parse(saved.content);changed.products.at(-1).description='Mudança posterior';
 sql.prepare('INSERT INTO site_versions VALUES(3,?)').run(JSON.stringify(changed));
 assert.equal(await verifyOutboxItem(db,row),null);
 assert.throws(()=>sql.prepare('UPDATE site_release_outbox SET product_json=? WHERE id=?').run('{}',row.id),/OUTBOX_IMMUTABLE/);
 assert.throws(()=>sql.prepare('DELETE FROM site_release_outbox WHERE id=?').run(row.id),/OUTBOX_HISTORY_REQUIRED/);
});
test('C4 manual retry preserves attempts and append-only exact actor event; stale/replayed request rejected',async t=>{
 const {sql,db,call,login,migration,outboxMigration,basic}=fixture(t);migration();outboxMigration();const session=await login();
 const site=structuredClone(await readSite(db));site.products.push({...site.products[0],id:'p-'+'c'.repeat(20),name:'Tentativa fictícia',link:'https://meli.la/TesteRetry',visible:true});
 const release=await createSiteDraft(db,{site,baseRevision:0,actor});
 const b={id:release.id,fingerprint:release.fingerprint,confirmed:true};
 assert.equal((await call({...b,action:'approve'},session)).status,200);
 assert.equal((await call({...b,action:'publish'},session)).status,200);
 const row=sql.prepare("SELECT * FROM site_release_outbox WHERE kind='creative'").get();
 sql.prepare("UPDATE site_release_outbox SET state='failed',attempts=4,finished_at=? WHERE id=?").run(row.updated_at,row.id);
 const retry={...b,action:'retry_task',taskId:row.id,expectedUpdatedAt:row.updated_at,expectedAttempts:4};
 assert.equal((await call(retry,basic)).status,403);
 assert.equal((await call({...retry,expectedAttempts:3},session)).status,409);
 const failed=sql.prepare('SELECT * FROM site_release_outbox WHERE id=?').get(row.id);
 for(const failure of ["RAISE(IGNORE)","RAISE(ABORT,'fixture')"]){
  sql.exec("CREATE TRIGGER fail_retry_audit BEFORE INSERT ON site_release_outbox_retry_events BEGIN SELECT "+failure+"; END;");
  assert.equal((await call(retry,session)).status,503);
  assert.deepEqual(sql.prepare('SELECT * FROM site_release_outbox WHERE id=?').get(row.id),failed);
  assert.equal(sql.prepare('SELECT COUNT(*) n FROM site_release_outbox_retry_events').get().n,0);
  assert.equal(sql.prepare('SELECT COUNT(*) n FROM transaction_mutation_counts').get().n,0);
  sql.exec('DROP TRIGGER fail_retry_audit');
 }
 const response=await call(retry,session);assert.equal(response.status,200,await response.clone().text());
 const next=sql.prepare('SELECT * FROM site_release_outbox WHERE id=?').get(row.id);
 assert.equal(next.state,'pending');assert.equal(next.attempts,4);assert.equal(next.max_attempts,7);
 assert.equal((await call(retry,session)).status,409);
 const event=sql.prepare('SELECT * FROM site_release_outbox_retry_events WHERE task_id=?').get(row.id);
 assert.equal(event.attempts,4);assert.equal(event.max_attempts_before,4);assert.equal(event.max_attempts_after,7);
 assert.match(event.actor,/^admin-session:[a-f0-9]{64}$/);assert.notEqual(event.actor,actor);
 assert.throws(()=>sql.prepare('UPDATE site_release_outbox_retry_events SET actor=? WHERE id=?').run(actor,event.id),/OUTBOX_RETRY_HISTORY_REQUIRED/);
 assert.throws(()=>sql.prepare('DELETE FROM site_release_outbox_retry_events WHERE id=?').run(event.id),/OUTBOX_RETRY_HISTORY_REQUIRED/);
 const eventKeys=Object.keys(event);
 assert.throws(()=>sql.prepare('INSERT OR REPLACE INTO site_release_outbox_retry_events('+eventKeys.join(',')+') VALUES('+eventKeys.map(()=>'?').join(',')+')').run(...Object.values(event)),/OUTBOX_RETRY_HISTORY_REQUIRED/);
 const current=sql.prepare('SELECT * FROM site_release_outbox WHERE id=?').get(event.task_id);const keys=Object.keys(current);
 sql.prepare('INSERT OR REPLACE INTO site_release_outbox('+keys.join(',')+') VALUES('+keys.map(()=>'?').join(',')+')').run(...Object.values({...current,attempts:0}));
 assert.deepEqual(sql.prepare('SELECT * FROM site_release_outbox WHERE id=?').get(event.task_id),current,'REPLACE cannot reset attempts');

});
