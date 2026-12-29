import test from 'node:test';
import assert from 'node:assert/strict';
import { timingSafeEqual } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { onRequest as auth } from '../functions/admin/_middleware.js';
import { onRequestPost as decide } from '../functions/admin/review-data.js';
import { onRequestPost as team } from '../functions/admin/team-data.js';
import { ensureTeam, generateSeoGuide, reviewAgentUpdate } from '../lib/ai-team.js';
import { reviewRepresentative } from '../lib/review-preview.js';
import { hasHumanProposalReceipt } from '../lib/publication-human.js';
import { REVIEW_PREVIEW as origin } from '../lib/review-dedupe.js';

function fixture(t){
 const sqlite=new DatabaseSync(':memory:');
 sqlite.exec(readFileSync('infra/001-foundation.sql','utf8'));
 class S{
  constructor(q,args=[]){this.q=q;this.args=args;}
  bind(...args){return new S(this.q,args);}
  async first(){return sqlite.prepare(this.q).get(...this.args)??null;}
  async all(){return {results:sqlite.prepare(this.q).all(...this.args)};}
  async run(){return {meta:{changes:Number(sqlite.prepare(this.q).run(...this.args).changes)}};}
 }
 const db={prepare:q=>new S(q),async batch(xs){sqlite.exec('BEGIN');try{const out=[];for(const x of xs)out.push(/^\s*SELECT\b/i.test(x.q)?await x.all():await x.run());sqlite.exec('COMMIT');return out}catch(e){sqlite.exec('ROLLBACK');throw e;}}};
 if(!crypto.subtle.timingSafeEqual){Object.defineProperty(crypto.subtle,'timingSafeEqual',{configurable:true,value:(a,b)=>timingSafeEqual(Buffer.from(a),Buffer.from(b))});t.after(()=>delete crypto.subtle.timingSafeEqual);}
 const outbound=t.mock.method(globalThis,'fetch',()=>{throw Error('unexpected network call')});
 t.after(()=>{assert.equal(outbound.mock.callCount(),0);sqlite.close()});
 const env={TRAFFIC_DB:db,ADMIN_PASSWORD:'fixture-password-c3-not-real-1234567890',MELI_OAUTH_ORIGIN:origin};
 const originRequest=(path,body,cookie)=>new Request(origin+path,{method:'POST',headers:{Origin:origin,'Content-Type':'application/json',...(cookie?{Cookie:cookie}:{})},body:JSON.stringify(body)});
 const login=async()=>{const res=await auth({env,data:{},request:new Request(origin+'/admin/login',{method:'POST',headers:{Origin:origin},body:new URLSearchParams({password:env.ADMIN_PASSWORD})}),next(){throw Error('login')}});assert.equal(res.status,303);return res.headers.get('Set-Cookie').split(';')[0]};
 const post=(path,handler,body,cookie)=>{const request=originRequest(path,body,cookie),data={};return auth({env,data,request,next:()=>handler({env,data,request})})};
 const migrate=()=>{for(const name of ['006-publication-human-preview.sql','015-transaction-invariants-preview.sql','016-human-publication-receipt-immutability-preview.sql'])sqlite.exec(readFileSync('infra/'+name,'utf8'));};
 const status=id=>sqlite.prepare('SELECT * FROM ai_proposals WHERE id=?').get(id);
 const reply=(id,state)=>sqlite.prepare("INSERT INTO ai_proposals(id,created_at,author_id,kind,title,payload_json,status) VALUES(?,1,'copywriter','social_reply',?,?,?)").run(id,id,JSON.stringify({reply:'Resposta '+id}),state);
 return {db,env,sqlite,post,login,migrate,status,reply};
}
test('C3 unknown/Preview guide generation (stage:false) and actual admin entry create draft, never publish',async t=>{
 const {db,env,sqlite,post,login}=fixture(t);await ensureTeam(db);
 const candidate=await generateSeoGuide(env,'lattafa-asad',{stage:false});
 assert.equal(candidate.pending,true);
 assert.equal(sqlite.prepare('SELECT COUNT(*) AS n FROM seo_guides').get().n,0);
 const unknown=await generateSeoGuide({TRAFFIC_DB:db},'lattafa-asad',{stage:false});
 assert.equal(unknown.pending,true);
 const response=await post('/admin/team-data?scope=summary',team,{action:'seo_guide_generate',productId:'lattafa-asad'},await login());
 assert.equal(response.status,200,await response.clone().text());
 assert.equal((await response.json()).guide.pending,true);
 assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM ai_proposals WHERE kind='seo_guide' AND status='awaiting_review'").get().n,3);
 assert.equal(sqlite.prepare('SELECT COUNT(*) AS n FROM seo_guides').get().n,0);
});
test('C3 approval and reapproval require actual request grant and receipt; legacy reply cannot mark sent',async t=>{
 const {db,env,sqlite,post,login,migrate,status,reply}=fixture(t);await ensureTeam(db);
 reply('ig-reply-90','awaiting_review');reply('ig-reply-91','reviewed');
 const pending=await reviewRepresentative(db,'ig-reply-90'),old=await reviewRepresentative(db,'ig-reply-91');
 const cookie=await login();
 const body={id:pending.id,approve:true,reviewFingerprint:pending.reviewFingerprint,reviewDecisionVersion:pending.reviewDecisionVersion};
 assert.equal(await reviewAgentUpdate(env,pending.id,true,{siteRelease:{actor:'admin-session:'+'a'.repeat(64)},expectedProposal:pending}),false);
 assert.equal(await reviewAgentUpdate({TRAFFIC_DB:db},pending.id,true),false);
 assert.equal((await post('/admin/review-data',decide,body,cookie)).status,503);
 assert.equal(status(pending.id).status,'awaiting_review');
 migrate();
 const approved=await post('/admin/review-data',decide,body,cookie);assert.equal(approved.status,200,await approved.clone().text());
 assert.equal(await hasHumanProposalReceipt(db,status(pending.id)),true);
 const exact={id:old.id,reviewFingerprint:old.reviewFingerprint,reviewDecisionVersion:old.reviewDecisionVersion};
 assert.equal((await post('/admin/review-data',decide,{...exact,action:'record_reply_sent'},cookie)).status,409);
 const reapprove={...exact,action:'reapprove_publication',confirmed:true};
 assert.equal((await post('/admin/review-data',decide,reapprove,cookie)).status,200);
 assert.equal(status(old.id).status,'reviewed');
 assert.equal(await hasHumanProposalReceipt(db,status(old.id)),true);
 assert.equal((await post('/admin/review-data',decide,reapprove,cookie)).status,409);
 assert.equal((await post('/admin/review-data',decide,{...exact,action:'record_reply_sent'},cookie)).status,200);
 assert.equal(status(old.id).status,'sent');
 assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM human_publication_receipts WHERE kind='proposal'").get().n,2);
});

test('C3 Studio real human reapproval records current creative version, not previous or tampered content',async t=>{
 const {db,sqlite,post,login,migrate}=fixture(t);await ensureTeam(db);migrate();
 const {updateCreativeStatus}=await import('../lib/ai-team.js');
 const {hasHumanCreativeReceipt}=await import('../lib/publication-human.js');
 const id='cr-c3-test',version=100;
 sqlite.prepare("INSERT INTO ai_creatives(id,created_at,updated_at,requester_id,product_id,format,title,status) VALUES(?,?,?,'owner','redmi-buds-6-play','story','Criativo de teste','approved')").run(id,1,version);
 sqlite.prepare("INSERT INTO ai_creative_approvals(creative_id,version,approved_at) VALUES(?,?,?)").run(id,version,1);
 const row=()=>sqlite.prepare('SELECT * FROM ai_creatives WHERE id=?').get(id);
 assert.equal(await hasHumanCreativeReceipt(db,row()),false);
 assert.equal(await updateCreativeStatus(db,id,'approved',version),false);
 const cookie=await login();
 const action={action:'creative_status',id,status:'approved',version,confirmed:true};
 assert.equal((await post('/admin/team-data?scope=creatives',team,{...action,version:version-1},cookie)).status,409);
 const res=await post('/admin/team-data?scope=creatives',team,action,cookie);
 assert.equal(res.status,200,await res.clone().text());
 const state=await res.json();assert.equal(state.creatives.find(c=>c.id===id).humanReceipt,true);
 assert.equal(await hasHumanCreativeReceipt(db,row()),true);
 assert.equal((await post('/admin/team-data?scope=creatives',team,action,cookie)).status,409);
 sqlite.prepare("UPDATE ai_creatives SET caption='Alterado depois',updated_at=updated_at+1,status='pending_review' WHERE id=?").run(id);
 assert.equal(await hasHumanCreativeReceipt(db,row()),false);
 assert.equal((await post('/admin/team-data?scope=creatives',team,action,cookie)).status,409);
});

test('C4.1 ignored and aborted C3 receipt roll back proposal and Studio approvals; immutable history',async t=>{
 const {db,sqlite,post,login,migrate,status,reply}=fixture(t);await ensureTeam(db);migrate();
 reply('ig-reply-92','awaiting_review');
 const entry=await reviewRepresentative(db,'ig-reply-92'),cookie=await login();
 const body={id:entry.id,approve:true,reviewFingerprint:entry.reviewFingerprint,reviewDecisionVersion:entry.reviewDecisionVersion};
 const receiptCount=()=>sqlite.prepare("SELECT COUNT(*) n FROM human_publication_receipts").get().n;
 for(const mode of ['IGNORE',"ABORT,'fixture only'"]){
  sqlite.exec(`CREATE TRIGGER ignored_human_receipt BEFORE INSERT ON human_publication_receipts BEGIN SELECT RAISE(${mode}); END;`);
  assert.equal((await post('/admin/review-data',decide,body,cookie)).status,503);
  assert.equal(status(entry.id).status,'awaiting_review');assert.equal(receiptCount(),0);
  assert.equal(sqlite.prepare('SELECT COUNT(*) n FROM transaction_mutation_counts').get().n,0);
  sqlite.exec('DROP TRIGGER ignored_human_receipt');
 }
 assert.equal((await post('/admin/review-data',decide,body,cookie)).status,200);assert.equal(receiptCount(),1);
 assert.throws(()=>sqlite.exec('DELETE FROM human_publication_receipts'),/IMMUTABLE/);
 assert.throws(()=>sqlite.exec("UPDATE human_publication_receipts SET material='[]'"),/IMMUTABLE/);
 assert.throws(()=>sqlite.exec('INSERT OR REPLACE INTO human_publication_receipts SELECT * FROM human_publication_receipts'),/IMMUTABLE/);
 const id='cr-c41-fixture',version=100;
 sqlite.prepare("INSERT INTO ai_creatives(id,created_at,updated_at,requester_id,product_id,format,title,status) VALUES(?,?,?,'owner','redmi-buds-6-play','story','Teste','pending_review')").run(id,1,version);
 const action={action:'creative_status',id,status:'approved',version,confirmed:true};
 const creative=()=>sqlite.prepare('SELECT status FROM ai_creatives WHERE id=?').get(id).status;
 sqlite.exec("CREATE TRIGGER ignored_creative_receipt BEFORE INSERT ON human_publication_receipts BEGIN SELECT RAISE(IGNORE); END;");
 assert.equal((await post('/admin/team-data?scope=creatives',team,action,cookie)).status,503);
 assert.equal(creative(),'pending_review');assert.equal(receiptCount(),1);
 sqlite.exec('DROP TRIGGER ignored_creative_receipt; CREATE TRIGGER ignored_legacy_approval BEFORE INSERT ON ai_creative_approvals BEGIN SELECT RAISE(IGNORE); END;');
 assert.equal((await post('/admin/team-data?scope=creatives',team,action,cookie)).status,503);
 assert.equal(creative(),'pending_review');assert.equal(receiptCount(),1);
 sqlite.exec('DROP TRIGGER ignored_legacy_approval');
 assert.equal((await post('/admin/team-data?scope=creatives',team,action,cookie)).status,200);assert.equal(creative(),'approved');assert.equal(receiptCount(),2);
 assert.equal(sqlite.prepare('SELECT COUNT(*) n FROM transaction_mutation_counts').get().n,0);
});
