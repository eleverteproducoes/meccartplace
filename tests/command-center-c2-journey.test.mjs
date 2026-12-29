import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {timingSafeEqual} from 'node:crypto';
import {onRequest as middleware} from '../functions/admin/_middleware.js';
import * as editor from '../functions/admin/site.js';
import * as release from '../functions/admin/site-release.js';
import {readSite} from '../lib/site.js';
import {decideSiteRelease,approveProposalRelease} from '../lib/site-release.js';
import {initialSite} from '../lib/defaults.js';

const origin='https://feature-control-theme.meccartplace.pages.dev';
test('C2 real HTTP handlers: editor draft, separate approval, explicit apply, second draft stale',async t=>{
 if(!crypto.subtle.timingSafeEqual){Object.defineProperty(crypto.subtle,'timingSafeEqual',{configurable:true,value:(a,b)=>timingSafeEqual(Buffer.from(a),Buffer.from(b))});t.after(()=>delete crypto.subtle.timingSafeEqual)}
 const sql=new DatabaseSync(':memory:');t.after(()=>sql.close());
 for(const file of ['001-foundation.sql','005-site-release-preview.sql','015-transaction-invariants-preview.sql','008-site-release-guard-preview.sql'])sql.exec(readFileSync('infra/'+file,'utf8'));
 class Stmt{
  constructor(s,a=[]){this.s=s;this.a=a}
  bind(...a){return new Stmt(this.s,a)}
  async first(){return sql.prepare(this.s).get(...this.a)??null}
  async all(){return {results:sql.prepare(this.s).all(...this.a)}}
  async run(){return {meta:{changes:Number(sql.prepare(this.s).run(...this.a).changes)}}}
 }
 const db={prepare:s=>new Stmt(s),async batch(rows){sql.exec('BEGIN');try{const out=[];for(const row of rows)out.push(/^\s*SELECT\b/i.test(row.s)?await row.all():await row.run());sql.exec('COMMIT');return out}catch(e){sql.exec('ROLLBACK');throw e}}};
 const env={TRAFFIC_DB:db,ADMIN_PASSWORD:'c2-journey-test-password-not-real-12345'};
 const login=await middleware({data:{},env,request:new Request(origin+'/admin/login',{method:'POST',headers:{Origin:origin},body:new URLSearchParams({password:env.ADMIN_PASSWORD})}),next(){throw Error('unreachable')}});
 assert.equal(login.status,303);
 const cookie=login.headers.get('set-cookie').split(';')[0];
 const call=(path,method,body,handler)=>{
  const req=new Request(origin+path,{method,headers:{Cookie:cookie,Origin:origin,Accept:'application/json','Content-Type':'application/json'},...(body===undefined?{}:{body:JSON.stringify(body)})});
  const data={};return middleware({request:req,env,data,next:()=>handler({request:req,env,data})});
 };
 const original=await readSite(db);
 const base=await (await call('/admin/site','GET',undefined,editor.onRequestGet)).json();
 assert.equal(base.revision,0);assert.deepEqual(base.products,initialSite.products);
 const patch=(p,value)=>call('/admin/site','PATCH',{product:{...p,description:value},expectedRevision:base.revision,baseFingerprint:base.releaseFingerprint,productFingerprint:base.productFingerprints[p.id],confirmed:true},editor.onRequestPatch);
 const a=base.products[0],b=base.products[1];
 const one=await patch(a,'Descrição C2 A TESTE');assert.equal(one.status,200,await one.clone().text());const draftA=await one.json();
 const another=await patch(b,'Descrição C2 B TESTE');assert.equal(another.status,200,await another.clone().text());const draftB=await another.json();
 const decide=(draft,action)=>call('/admin/site-release','POST',{id:draft.id,fingerprint:draft.fingerprint,action,confirmed:true},release.onRequestPost);
 for(const draft of [draftA,draftB]){
  assert.equal(draft.status,'draft');
  assert.equal((await decide(draft,'publish')).status,409,'draft cannot skip approval');
  assert.equal((await decide(draft,'approve')).status,200);
  assert.deepEqual(await readSite(db),original,'approval never updates storefront');
  assert.equal(await decideSiteRelease(db,{id:draft.id,fingerprint:draft.fingerprint,action:'publish',actor:'admin-session:'+'a'.repeat(64)}),null,'forged internal actor cannot publish');
 }
 const first=await decide(draftA,'publish');assert.equal(first.status,200,await first.clone().text());
 assert.equal((await decide(draftB,'publish')).status,409,'another product draft cannot clobber newly applied revision');
 const live=await readSite(db);assert.equal(live.revision,1);
 assert.equal(live.products.find(p=>p.id===a.id).description,'Descrição C2 A TESTE');
 assert.equal(live.products.find(p=>p.id===b.id).description,b.description);
 assert.equal((await decide(draftA,'publish')).status,409,'replay blocked');
 const receipt=sql.prepare("SELECT status,approved_by,decided_by,approved_at,decided_at,published_revision FROM site_release_requests WHERE id=?").get(draftA.id);
 assert.equal(receipt.status,'published');assert.match(receipt.approved_by,/^admin-session:[a-f0-9]{64}$/);assert.equal(receipt.approved_by,receipt.decided_by);assert.ok(receipt.decided_at>=receipt.approved_at);assert.equal(receipt.published_revision,1);
 const pending=sql.prepare('SELECT status,published_revision FROM site_release_requests WHERE id=?').get(draftB.id);
 assert.equal(pending.status,'approved');assert.equal(pending.published_revision,null);
 assert.equal(sql.prepare('SELECT COUNT(*) n FROM site_versions').get().n,1);
});
