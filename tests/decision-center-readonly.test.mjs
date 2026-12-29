import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {timingSafeEqual} from 'node:crypto';
import {onRequest as endpoint} from '../functions/admin/decision-center-data.js';
import {onRequest as auth} from '../functions/admin/_middleware.js';
import {ensureTeam} from '../lib/ai-team.js';
import {ensureReviewDedupe,REVIEW_PREVIEW} from '../lib/review-dedupe.js';
import {ensureErp} from '../lib/erp.js';
import {initialSite} from '../lib/defaults.js';
import {buildApprovalOverview} from '../assets/approval-overview-model.js';

const pw='fixture-password-not-a-secret-123';
function fixture(t){
 const sql=new DatabaseSync(':memory:');t.after(()=>sql.close());
 sql.exec(readFileSync('infra/001-foundation.sql','utf8'));
 let sealed=false,fail=null;
 const calls=[];
 class St{
  constructor(q,args=[]){this.q=q;this.args=args}
  bind(...args){return new St(this.q,args)}
  check(){calls.push(this.q);if(sealed&&(!/^\s*(SELECT|WITH)\b/i.test(this.q)||fail?.test(this.q)))throw Error('READ_FAILURE')}
  async first(){this.check();return sql.prepare(this.q).get(...this.args)??null}
  async all(){this.check();return {results:sql.prepare(this.q).all(...this.args)}}
  async run(){assert.equal(sealed,false,'write attempted');return {meta:{changes:Number(sql.prepare(this.q).run(...this.args).changes)}}}
 }
 const db={prepare:q=>new St(q),async batch(items){assert.equal(sealed,false,'batch attempted');return Promise.all(items.map(st=>/^\s*SELECT\b/i.test(st.q)?st.all():st.run()))}};
 if(!crypto.subtle.timingSafeEqual){Object.defineProperty(crypto.subtle,'timingSafeEqual',{configurable:true,value:(a,b)=>timingSafeEqual(Buffer.from(a),Buffer.from(b))});t.after(()=>delete crypto.subtle.timingSafeEqual)}
 const env={TRAFFIC_DB:db,ADMIN_PASSWORD:pw},request=(headers={},method='GET',base=REVIEW_PREVIEW)=>new Request(base+'/admin/decision-center-data',{method,headers:{Accept:'application/json',...headers}});
 const call=(req)=>auth({request:req,env,data:{},next:()=>endpoint({request:req,env})});
 const login=async()=>{const res=await auth({request:new Request(REVIEW_PREVIEW+'/admin/login',{method:'POST',body:new URLSearchParams({password:pw})}),env,data:{},next(){throw Error('login should redirect')}});assert.equal(res.status,303);return {Cookie:res.headers.get('Set-Cookie').split(';')[0]}};
 return {sql,db,calls,request,env,call,login,seal(){sealed=true;calls.length=0},fail(q){fail=q}};
}
test('authenticated Preview endpoint only: method, origin, missing schemas, no write attempts',async t=>{
 const f=fixture(t),cookie=await f.login();f.seal();
 assert.equal((await f.call(f.request())).status,401);
 assert.equal(f.calls.length,0);
 assert.equal((await f.call(f.request(cookie,'GET','https://meccartplace.pages.dev'))).status,404);
 assert.equal((await f.call(f.request({...cookie,Origin:'https://other.invalid'}))).status,403);
 assert.equal((await f.call(f.request({...cookie,'Sec-Fetch-Site':'cross-site'}))).status,403);
 const p=await f.call(f.request(cookie,'POST'));assert.equal(p.status,405);assert.equal(p.headers.get('Allow'),'GET');
 const got=await f.call(f.request(cookie));assert.equal(got.status,200);assert.match(got.headers.get('Cache-Control'),/no-store/);
 const result=await got.json();assert.equal(result.sourceMeta.erp.state,'unavailable');assert.equal(result.sourceMeta.reviews.state,'unavailable');assert.equal(result.sourceMeta.ceo.state,'unavailable');
 const model=buildApprovalOverview(result,result.now,{preview:true});assert.equal(model.sources.erp.count,null);assert.equal(model.partial,true);
});
test('dedupe exact fingerprints, separate versions and SEO; ERP stale quote and partial outage',async t=>{
 const f=fixture(t);await ensureTeam(f.db);await ensureReviewDedupe(f.db);await ensureErp(f.db);
 f.sql.exec(readFileSync('infra/production-erp-price-review.sql','utf8'));
 f.sql.exec(readFileSync('infra/003-price-collection-preview.sql','utf8'));
 f.sql.exec(readFileSync('infra/004-browser-manual-preview.sql','utf8'));
 f.sql.prepare('INSERT INTO site_versions VALUES(1,?)').run(JSON.stringify(initialSite));
 const p=initialSite.products.find(x=>x.visible);
 const proposal=(id,kind,payload,title='Same title',status='awaiting_review')=>f.sql.prepare('INSERT INTO ai_proposals(id,created_at,author_id,kind,title,payload_json,status) VALUES(?,?,?,?,?,?,?)')
  .run(id,Date.now(),'copywriter',kind,title,JSON.stringify(payload),status);
 for(const id of ['a','b'])proposal(id,'update_product',{productId:p.id,changes:{description:'New A'}});
 proposal('c','update_product',{productId:p.id,changes:{description:'New B'}});
 proposal('seo','update_seo',{fields:{seoTitle:'New SEO'}},'SEO');
 proposal('ceo','council_decision',{topic:'test'},'Council','executive_review');
 for(const id of ['a','b','c','seo'])f.sql.prepare("INSERT INTO ai_executive_decisions VALUES(?,'support','OK','OK','{}',1)").run(id);
 f.sql.prepare("INSERT INTO decision_logs(id,department,reference_id,input_summary,decision_json,outcome_status) VALUES('quote','pricing',?,?,?,'pending')").run(p.id,p.link,JSON.stringify({amount:10000,condition:'pix'}));
 const cookie=await f.login();f.seal();
 const got=await f.call(f.request(cookie));assert.equal(got.status,200);const snapshot=await got.json();
 assert.ok(f.calls.length<=20);assert.ok(f.calls.every(q=>/^\s*(SELECT|WITH)\b/i.test(q)));
 assert.equal(snapshot.sourceMeta.reviews.state,'loaded',JSON.stringify(snapshot.sourceMeta));
 assert.equal(snapshot.reviews.items.length,3);assert.equal(snapshot.reviews.items.some(x=>Object.hasOwn(x,'votes_json')),false);
 const model=buildApprovalOverview(snapshot,snapshot.now,{preview:true});
 const versions=model.rows.filter(x=>x.category==='product');assert.equal(versions.length,2);assert.equal(versions[0].group,versions[1].group);assert.notEqual(versions[0].identity.fingerprint,versions[1].identity.fingerprint);
 assert.match(versions[0].href,/&exata=1&versao=[a-f0-9]{64}#propostas$/);assert.equal(versions[0].facts.length,0);
 const seo=model.rows.find(x=>x.identity.id==='seo');assert.equal(seo.priority,'today');assert.equal(seo.evidence,null);
 const quote=model.rows.find(x=>x.identity.id==='quote');assert.equal(quote.priority,'blocked');assert.match(quote.href,/versao=[a-f0-9]{64}/);assert.ok(quote.facts.some(x=>x.value==='Pix condicional'));
 assert.match(model.rows.find(x=>x.identity.id==='ceo').href,/#deliberacoes$/);
 f.fail(/review_exact_index/);const failed=await (await f.call(f.request(cookie))).json();
 assert.equal(failed.sourceMeta.reviews.state,'partial');assert.equal(failed.reviews.items,null);assert.equal(failed.sourceMeta.erp.state,'loaded');
 assert.ok(f.calls.length<40);
});
test('Preview pure model has no invalid price inference or unsafe image loading',()=>{
 const fingerprint='a'.repeat(64),input={sourceMeta:{reviews:{state:'loaded'},erp:{state:'loaded'},ceo:{state:'loaded'}},
  reviews:{items:[{id:'image',status:'awaiting_review',kind:'update_image',title:'Photo',reviewFingerprint:fingerprint,actionable:true,ceoSupported:true,
   preview:{revision:1,alerts:[],changes:[{type:'images',label:'Photo',before:['https://outside.test/private.jpg','/media/'+'b'.repeat(64)+'.webp'],after:['//outside.test/fake.png','/assets/product-pages/redmi-buds-6-play.jpg']}]}}],alerts:[]},
  erp:{decisions:[{id:'unknown',department:'pricing',outcome_status:'pending',decision_json:'{"amount":123}'}],products:[]},ceo:{proposals:[]}};
 const model=buildApprovalOverview(input,Date.now(),{preview:true});
 assert.deepEqual(model.rows[0].category==='price'?model.rows[1].changes[0].beforeImages:model.rows[0].changes[0].beforeImages,['/media/'+'b'.repeat(64)+'.webp']);
 const quote=model.rows.find(r=>r.identity.id==='unknown');assert.equal(quote.priority,'blocked');assert.equal(quote.identity.fingerprint,null);assert.equal(model.sources.erp.state,'partial');
});

test('recorte excessivo indisponibiliza apenas a fonte afetada; resposta total limitada',async t=>{
 const f=fixture(t);await ensureTeam(f.db);await ensureReviewDedupe(f.db);
 f.sql.prepare('INSERT INTO site_versions VALUES(1,?)').run(JSON.stringify(initialSite));
 const insert=f.sql.prepare("INSERT INTO ai_proposals(id,created_at,author_id,kind,title,payload_json,status) VALUES(?,1,'siteeditor','update_seo',?,?,'awaiting_review')");
 for(let i=0;i<20;i++)insert.run('large-'+i,'SEO '+i,JSON.stringify({fields:{seoTitle:'x'.repeat(9000)+i}}));
 f.sql.prepare("INSERT INTO ai_proposals(id,created_at,author_id,kind,title,payload_json,status) VALUES('council',1,'ceo','council_decision','Read','{}','executive_review')").run();
 const cookie=await f.login();f.seal();
 const response=await f.call(f.request(cookie));const body=await response.text();assert.equal(response.status,200);
 assert.ok(Buffer.byteLength(body)<160000);
 const data=JSON.parse(body);assert.equal(data.reviews,null);assert.equal(data.sourceMeta.reviews.state,'unavailable');
 assert.equal(data.sourceMeta.ceo.state,'loaded');assert.equal(data.ceo.proposals.length,1);
 assert.ok(f.calls.length<=20);assert.ok(f.calls.every(q=>/^\s*(SELECT|WITH)\b/i.test(q)));
});

test('Central separates commercial outside before its cap: active, new product, text/SEO stay readable',async t=>{
 const f=fixture(t);await ensureTeam(f.db);await ensureReviewDedupe(f.db);await ensureErp(f.db);
 f.sql.exec(readFileSync('infra/production-erp-price-review.sql','utf8'));f.sql.exec(readFileSync('infra/003-price-collection-preview.sql','utf8'));f.sql.exec(readFileSync('infra/004-browser-manual-preview.sql','utf8'));
 const site=structuredClone(initialSite),p=site.products[0],h=site.products[1];p.visible=true;h.visible=false;
 f.sql.prepare('INSERT INTO site_versions VALUES(1,?)').run(JSON.stringify(site));
 const statement=f.sql.prepare("INSERT INTO ai_proposals(id,created_at,author_id,kind,title,payload_json,status) VALUES(?,?,'copywriter',?,?,?,'awaiting_review')");
 const add=(id,kind,payload,created=Date.now())=>statement.run(id,created,kind,id,JSON.stringify(payload));
 add('main-review','campaign_draft',{productId:p.id,link:p.link});
 add('seo-independent','update_seo',{fields:{seoTitle:'SEO'}});add('text-independent','update_product',{productId:h.id,changes:{description:'Texto'}});
 add('new-product','create_product',{product:{id:'new',name:'Candidato',visible:true}});f.sql.prepare("INSERT INTO ai_executive_decisions VALUES('new-product','support','OK','OK','{}',1)").run();
 for(let i=0;i<101;i++)add('hidden-'+i,'social_creative',{productId:h.id,story:'Unique '+i},Date.now()+i);
 const quote=f.sql.prepare("INSERT INTO decision_logs(id,department,reference_id,input_summary,decision_json,outcome_status,created_at) VALUES(?,'pricing',?,?,?,'pending',?)");
 quote.run('active-quote',p.id,p.link,'{}','2026-12-01 00:00:00');for(let i=0;i<35;i++)quote.run('hidden-quote-'+i,h.id,h.link,JSON.stringify({amount:i+1}), '2026-12-28 12:00:00');
 const cookie=await f.login();f.seal();
 const get=async v=>(await f.call(new Request(REVIEW_PREVIEW+'/admin/decision-center-data?vitrine='+v,{headers:{Accept:'application/json',...cookie}}))).json();
 const active=await get('active');assert.deepEqual(new Set(active.reviews.items.map(x=>x.id)),new Set(['main-review','seo-independent','text-independent','new-product']));
 assert.equal(active.erp.decisions.some(x=>x.id==='active-quote'),true);assert.ok(!active.erp.decisions.some(x=>x.id.startsWith('hidden-')));
 const other=await get('outside');assert.equal(other.reviews.items.length,40);assert.ok(other.reviews.items.every(x=>x.id.startsWith('hidden-')));assert.equal(other.erp.decisions.length,30);assert.ok(other.erp.decisions.every(x=>x.id.startsWith('hidden-quote-')));
 assert.ok(f.calls.every(q=>/^\s*(SELECT|WITH)\b/i.test(q)));
});

test('ERP canonical revision zero is not a fallback for unreadable or malformed catalogue',async t=>{
 const {readPublishedQueueSite}=await import('../lib/review-product-scope.js');
 const f=fixture(t);f.seal();
 await assert.rejects(readPublishedQueueSite(f.db));
 const baseline=await readPublishedQueueSite(f.db,{allowRevisionZero:true});
 assert.equal(baseline.revision,0);assert.deepEqual(baseline.products,initialSite.products);
 f.fail(/site_versions/);await assert.rejects(readPublishedQueueSite(f.db,{allowRevisionZero:true}));f.fail(null);
 f.sql.prepare('INSERT INTO site_versions VALUES(1,?)').run('{}');
 await assert.rejects(readPublishedQueueSite(f.db,{allowRevisionZero:true}));
 assert.ok(f.calls.every(q=>/^\s*SELECT\b/i.test(q)));
});
