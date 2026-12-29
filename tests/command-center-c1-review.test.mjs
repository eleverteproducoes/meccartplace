import test from 'node:test';
import assert from 'node:assert/strict';
import { timingSafeEqual } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { onRequest as auth } from '../functions/admin/_middleware.js';
import { onRequestPost as post,onRequestDelete as del } from '../functions/admin/review-data.js';
import { ensureTeam } from '../lib/ai-team.js';
import { reviewRepresentative,loadReviewQueue } from '../lib/review-preview.js';
import { REVIEW_PREVIEW as origin } from '../lib/review-dedupe.js';

function fixture(t){
 const sql=new DatabaseSync(':memory:');sql.exec(readFileSync('infra/001-foundation.sql','utf8'));sql.exec(readFileSync('infra/006-publication-human-preview.sql','utf8'));sql.exec(readFileSync('infra/015-transaction-invariants-preview.sql','utf8'));sql.exec(readFileSync('infra/016-human-publication-receipt-immutability-preview.sql','utf8'));
 class Statement{
  constructor(q,args=[]){this.q=q;this.args=args}
  bind(...args){return new Statement(this.q,args)}
  async first(){return sql.prepare(this.q).get(...this.args)??null}
  async all(){return {results:sql.prepare(this.q).all(...this.args)}}
  async run(){return {meta:{changes:Number(sql.prepare(this.q).run(...this.args).changes)}}}
 }
 const db={prepare:q=>new Statement(q),async batch(items){
  sql.exec('BEGIN');try{const out=[];for(const item of items)out.push(/^\s*SELECT\b/i.test(item.q)?await item.all():await item.run());sql.exec('COMMIT');return out}
  catch(error){sql.exec('ROLLBACK');throw error}
 }};
 if(!crypto.subtle.timingSafeEqual){
  Object.defineProperty(crypto.subtle,'timingSafeEqual',{configurable:true,value:(a,b)=>timingSafeEqual(Buffer.from(a),Buffer.from(b))});
  t.after(()=>delete crypto.subtle.timingSafeEqual);
 }
 const outbound=t.mock.method(globalThis,'fetch',()=>{throw Error('unexpected network request')});
 t.after(()=>{assert.equal(outbound.mock.callCount(),0);sql.close()});
 const env={TRAFFIC_DB:db,ADMIN_PASSWORD:'fixture-password-c1-not-real-1234567'};
 const request=(body,method='POST',headers={})=>new Request(origin+'/admin/review-data',{method,headers:{Origin:origin,'Content-Type':'application/json',...headers},body:JSON.stringify(body)});
 const call=(body,headers={},method='POST')=>{
  const req=request(body,method,headers),data={};
  return auth({request:req,env,data,next:()=> (method==='DELETE'?del:post)({request:req,env,data})});
 };
 const login=async()=>{const res=await auth({request:new Request(origin+'/admin/login',{method:'POST',headers:{Origin:origin},body:new URLSearchParams({password:env.ADMIN_PASSWORD})}),env,data:{},next(){throw Error('login should redirect')}});assert.equal(res.status,303);return {Cookie:res.headers.get('Set-Cookie').split(';')[0]};};
 const put=(id,payload,kind='social_reply',state='awaiting_review',created=1,title=id)=>db.prepare("INSERT INTO ai_proposals(id,created_at,author_id,kind,title,payload_json,status) VALUES(?,?,'copywriter',?,?,?,?)").bind(id,created,kind,title,JSON.stringify(payload),state).run();
 const status=id=>db.prepare('SELECT status FROM ai_proposals WHERE id=?').bind(id).first();
 const basic={Authorization:'Basic '+btoa('admin:'+env.ADMIN_PASSWORD)};
 return {db,sql,env,request,call,login,basic,put,status};
}

test('C1 real Preview session rejects forged authority, stale and unindexed versions, ID swaps and replay',async t=>{
 const {db,env,request,call,login,basic,put,status}=fixture(t);
 await ensureTeam(db);await put('ig-reply-1',{reply:'Teste um'});await put('ig-reply-2',{reply:'Teste dois'});
 await put('ig-reply-3',{reply:'X'.repeat(25000)});
 const a=await reviewRepresentative(db,'ig-reply-1'),b=await reviewRepresentative(db,'ig-reply-2'),large=await reviewRepresentative(db,'ig-reply-3');
 assert.notEqual(a.reviewFingerprint,b.reviewFingerprint);assert.equal(large.reviewFingerprint,null);
 const body={id:a.id,approve:true,reviewFingerprint:a.reviewFingerprint,reviewDecisionVersion:a.reviewDecisionVersion};
 assert.equal((await call(body)).status,401);
 assert.equal((await call({...body,actor:'admin-session:'+'a'.repeat(64),humanDecisionActor:'admin-session:'+'a'.repeat(64)},basic)).status,403);
 assert.equal((await post({request:request(body),env,data:{humanDecisionActor:'admin-session:'+'a'.repeat(64)}})).status,403);
 const session=await login();
 assert.equal((await call(body,{...session,Origin:'https://other.example'})).status,403);
 assert.equal((await call({...body,id:b.id},session)).status,409);
 assert.equal((await call({...body,reviewFingerprint:undefined},session)).status,409);
 assert.equal((await call({...body,reviewDecisionVersion:undefined},session)).status,409);
 assert.equal((await call({...body,id:large.id,reviewFingerprint:'a'.repeat(64)},session)).status,409);
 assert.equal((await status(large.id)).status,'awaiting_review');
 await db.prepare('UPDATE ai_proposals SET votes_json=? WHERE id=?').bind(JSON.stringify({copied:{approve:false}}),a.id).run();
 const votesChanged=await reviewRepresentative(db,a.id);
 assert.equal(votesChanged.reviewFingerprint,a.reviewFingerprint);
 assert.notEqual(votesChanged.reviewDecisionVersion,a.reviewDecisionVersion);
 assert.equal((await call(body,session)).status,409);
 await db.prepare('UPDATE ai_proposals SET payload_json=? WHERE id=?').bind(JSON.stringify({reply:'Outra versão'}),a.id).run();
 assert.equal((await call(body,session)).status,409);
 const fresh=await reviewRepresentative(db,a.id);
 const approved={...body,reviewFingerprint:fresh.reviewFingerprint,reviewDecisionVersion:fresh.reviewDecisionVersion};
 const success=await call(approved,session);assert.equal(success.status,200,await success.text());
 assert.equal((await status(a.id)).status,'reviewed');
 assert.equal((await call(approved,session)).status,409);
 assert.equal((await call({...approved,approve:false},session)).status,409);
 assert.equal((await status(b.id)).status,'awaiting_review');
 const reviewed=await reviewRepresentative(db,a.id);
 // Same content after approval, different row state. A pending token cannot
 // register an alleged manual delivery of a freshly approved reply.
 assert.equal(reviewed.reviewFingerprint,fresh.reviewFingerprint);
 assert.notEqual(reviewed.reviewDecisionVersion,fresh.reviewDecisionVersion);
 const record={id:a.id,action:'record_reply_sent',reviewFingerprint:reviewed.reviewFingerprint,reviewDecisionVersion:reviewed.reviewDecisionVersion};
 assert.equal((await call(record,basic)).status,403);
 assert.equal((await call({...record,reviewDecisionVersion:fresh.reviewDecisionVersion},session)).status,409);
 assert.equal((await call({...record,reviewFingerprint:b.reviewFingerprint},session)).status,409);
 const sent=await call(record,session);assert.equal(sent.status,200,await sent.text());
 assert.equal((await status(a.id)).status,'sent');
 assert.equal((await call(record,session)).status,409);
 assert.equal((await call(record,session,'DELETE')).status,409);
 assert.equal((await status(a.id)).status,'sent');
 const reject={...body,id:b.id,reviewFingerprint:b.reviewFingerprint,reviewDecisionVersion:b.reviewDecisionVersion,approve:false};
 const competing=await Promise.all([call(reject,session),call(reject,session)]);
 assert.deepEqual(competing.map(r=>r.status).sort(),[200,409]);
 assert.equal((await status(b.id)).status,'rejected');
});

test('C1 exact withdrawal and archive require valid session and both versions; preserve votes/history',async t=>{
 const {db,call,login,basic,put,status}=fixture(t);await ensureTeam(db);
 const initial={productId:'redmi-buds-6-play',caption:'Versão A'};
 await put('prev',initial,'campaign_draft','awaiting_review',1,'Material teste');
 await put('replacement',{...initial,caption:'Versão B'},'campaign_draft','awaiting_review',2,'Material teste');
 await put('withdraw',{...initial,caption:'Versão C'},'campaign_draft','awaiting_review',3,'Material teste');
 const entries=await loadReviewQueue(db,'',{dedupe:true,view:'pending'});
 const a=entries.find(x=>x.id==='prev'),b=entries.find(x=>x.id==='replacement'),c=entries.find(x=>x.id==='withdraw');
 const session=await login();
 const archive={action:'archive_version',id:a.id,replacementId:b.id,reason:'Atualização do texto',reviewFingerprint:a.reviewFingerprint,reviewDecisionVersion:a.reviewDecisionVersion,replacementFingerprint:b.reviewFingerprint,replacementDecisionVersion:b.reviewDecisionVersion};
 assert.equal((await call(archive,basic)).status,403);
 assert.equal((await call({...archive,replacementFingerprint:c.reviewFingerprint},session)).status,409);
 await db.prepare('UPDATE ai_proposals SET detail=? WHERE id=?').bind('Nova observação de revisão',b.id).run();
 assert.equal((await call(archive,session)).status,409);
 const nowB=await reviewRepresentative(db,b.id);
 const archived=await call({...archive,replacementDecisionVersion:nowB.reviewDecisionVersion},session);assert.equal(archived.status,200,await archived.text());
 assert.equal((await status(a.id)).status,'archived');
 assert.equal((await status(b.id)).status,'awaiting_review');
 assert.match((await db.prepare('SELECT archived_by FROM review_version_archive WHERE proposal_id=?').bind(a.id).first()).archived_by,/^admin-session:[a-f0-9]{64}$/);
 assert.equal((await call(archive,session)).status,409);
 const withdraw={action:'withdraw',id:c.id,expectedTitle:c.title,expectedStatus:c.status,createdAt:Number(c.created_at),reviewFingerprint:c.reviewFingerprint,reviewDecisionVersion:c.reviewDecisionVersion};
 assert.equal((await call(withdraw,basic)).status,403);
 assert.equal((await call({...withdraw,reviewFingerprint:undefined},session)).status,409);
 const withdrawn=await call(withdraw,session);assert.equal(withdrawn.status,200,await withdrawn.text());
 assert.equal((await status(c.id)).status,'archived');
 assert.equal((await call(withdraw,session)).status,409);
 assert.equal((await call({id:c.id,reviewFingerprint:c.reviewFingerprint},session,'DELETE')).status,409);
 assert.equal((await status(c.id)).status,'archived');
});
