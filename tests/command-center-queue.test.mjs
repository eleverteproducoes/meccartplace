import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {COMMAND_CENTER_ORIGIN,COMMAND_CENTER_QUERY_LIMIT,readCommandCenterQueue} from '../lib/command-center-queue.js';
import {onRequest as route} from '../functions/admin/command-center-queue.js';
import {onRequest as adminAuth} from '../functions/admin/_middleware.js';

const now=Date.now(),hour=3600000;
const product=(id,name=id,visible=true)=>({id,name,visible,link:'https://meli.la/test'+id.replace(/[^a-z]/g,'')});
const req=(origin=COMMAND_CENTER_ORIGIN,method='GET',headers={})=>new Request(origin+'/admin/command-center-queue',{method,headers});
function fixture(t,products=[product('redmi-buds-6-play','Redmi')]){
 const sql=new DatabaseSync(':memory:');t.after(()=>sql.close());
 sql.exec(readFileSync('infra/001-foundation.sql','utf8'));
 sql.exec(readFileSync('infra/003-price-collection-preview.sql','utf8'));
 // Exact columns read by existing collection health and approval sources, no initializers
 // or network. Populate explicitly, then SQLite query_only and an even stricter D1 mock.
 sql.exec(`CREATE TABLE offer_price_history(product_id TEXT,affiliate_link TEXT,observation_id TEXT,amount INTEGER,checked_at INTEGER);
 CREATE TABLE offer_price_sources(observation_id TEXT,source TEXT,reference_url TEXT,note TEXT DEFAULT '');
 CREATE TABLE offer_monitor_daily(product_id TEXT,affiliate_link TEXT,reference_url TEXT,amount INTEGER,checked_at INTEGER);
 CREATE TABLE offer_reference_checks(product_id TEXT,reference_url TEXT,checked_at INTEGER,result TEXT,amount INTEGER);
 CREATE TABLE agent_tasks(id TEXT PRIMARY KEY,reference_id TEXT,payload_json TEXT,department TEXT,task_type TEXT,status TEXT,updated_at TEXT,last_error TEXT);
 CREATE TABLE decision_logs(id TEXT PRIMARY KEY,department TEXT,reference_id TEXT,outcome_status TEXT,created_at TEXT,decision_json TEXT DEFAULT '{}');
 CREATE TABLE browser_manual_checks(id TEXT,product_id TEXT,affiliate_link TEXT,checked_at INTEGER,availability TEXT,reference_listing TEXT,amount INTEGER,condition TEXT,site_revision INTEGER);
 CREATE TABLE affiliate_release_links(scope TEXT,key TEXT,product_id TEXT,link TEXT,listing TEXT,snapshot TEXT,verified_at INTEGER);
 CREATE TABLE company_policies(policy_key TEXT PRIMARY KEY,policy_value TEXT);
 CREATE TABLE ai_agents(id TEXT PRIMARY KEY,name TEXT,enabled INTEGER,status TEXT);
 CREATE TABLE ai_proposals(id TEXT PRIMARY KEY,title TEXT,kind TEXT,status TEXT,created_at INTEGER,payload_json TEXT NOT NULL DEFAULT '{}');
 CREATE TABLE review_exact_index(proposal_id TEXT PRIMARY KEY,exact_key TEXT NOT NULL,family_key TEXT NOT NULL);
 CREATE TABLE review_exact_decisions(exact_key TEXT PRIMARY KEY,proposal_id TEXT NOT NULL,state TEXT NOT NULL);
 CREATE TABLE ai_executive_decisions(proposal_id TEXT PRIMARY KEY,outcome TEXT NOT NULL);
 INSERT INTO company_policies VALUES('automatic_price_verification','0');`);
 sql.prepare('INSERT INTO site_versions VALUES(?,?)').run(1,JSON.stringify({fields:{},products}));
 const queries=[],attempts=[];
 class Statement{
  constructor(q,args=[]){this.q=q;this.args=args;}
  bind(...args){return new Statement(this.q,args);}
  async first(){queries.push(this.q);assert.match(this.q,/^\s*(SELECT|WITH active AS \(SELECT)\b/i);return sql.prepare(this.q).get(...this.args)||null;}
  async all(){queries.push(this.q);assert.match(this.q,/^\s*(SELECT|WITH active AS \(SELECT)\b/i);return {results:sql.prepare(this.q).all(...this.args)};}
  async run(){attempts.push(this.q);throw Error('Writes are not allowed');}
 }
 const db={prepare:q=>{attempts.push(q);if(!/^\s*(SELECT|WITH active AS \(SELECT)\b/i.test(q))throw Error('Non-select');return new Statement(q);},batch(){throw Error('No batch or writes');}};
 const lock=()=>sql.exec('PRAGMA query_only=ON');
 const history=(p,id,checked,valid=true)=>{
  sql.prepare('INSERT INTO offer_price_history VALUES(?,?,?,?,?)').run(p.id,p.link,id,10000,checked);
  if(valid)sql.prepare('INSERT INTO offer_price_sources(observation_id,source,reference_url) VALUES(?,?,?)').run(id,'manual','');
 };
 return {sql,db,queries,attempts,lock,history};
}
const assertReadOnly=({queries,attempts})=>{
 assert.ok(attempts.every(x=>/^\s*(SELECT|WITH active AS \(SELECT)\b/i.test(x)));assert.ok(queries.length<=COMMAND_CENTER_QUERY_LIMIT);
};
const assertPayload=data=>{
 assert.equal(data.version,1);assert.ok(Number.isSafeInteger(data.observedAt));assert.ok(data.tasks.length<=8&&data.alerts.length<=6);
 assert.ok(data.tasks.every((x,i)=>x.rank===i+1&&x.url.startsWith('/admin/')&&typeof x.title==='string'&&typeof x.meta==='string'));
 assert.ok(data.alerts.every(x=>x.url.startsWith('/admin/')&&typeof x.urgent==='boolean'));
 for(const c of Object.values(data.counts)){assert.ok(['available','unavailable'].includes(c.state));assert.equal(c.state==='unavailable',c.value===null);}
 assert.ok(JSON.stringify(data).length<12000);
};

test('complete price/review coverage can confirm zero; publication availability stays null, repeated reading is idempotent',async t=>{
 const p=product('redmi-buds-6-play','Redmi'),hidden=product('lattafa-asad','Oculto',false);
 const f=fixture(t,[p,hidden]);f.history(p,'obs',now-hour);f.lock();
 const data=await readCommandCenterQueue(f.db,now);assertPayload(data);assertReadOnly(f);
 assert.equal(data.counts.criticalPrices.state,'available');assert.equal(data.counts.criticalPrices.value,0);
 assert.equal(data.counts.reviewItems.state,'available');assert.equal(data.counts.reviewItems.value,0);
 assert.equal(data.counts.publications.state,'unavailable');assert.equal(data.counts.publications.value,null);assert.equal(data.partial,true);
 assert.deepEqual(data.tasks,[]);assert.ok(data.shortcuts.some(x=>x.url==='/admin/aprovacoes#approval-overview'));assert.ok(data.shortcuts.some(x=>x.url==='/admin/publicacao#decisoes-publicacao'));
 assert.ok(data.alerts.some(x=>x.url==='/admin/publicacao#decisoes-publicacao'&&!x.urgent));
 f.queries.length=0;f.attempts.length=0;assert.deepEqual(await readCommandCenterQueue(f.db,now),data);assertReadOnly(f);
 assert.equal(f.sql.prepare('SELECT count(*) n FROM site_versions').get().n,1);
});

test('critical collection and raw review occurrences use real SELECT evidence; dedupe and published states are not inferred',async t=>{
 const failed=product('redmi-buds-6-play','R'),never=product('apple-usb-c-20w','A'),stale=product('lattafa-asad','B'),invalid=product('lattafa-yara','C');
 const f=fixture(t,[failed,never,stale,invalid]);f.history(failed,'obs-a',now-2*hour);f.history(stale,'obs-b',now-25*hour);f.history(invalid,'obs-c',now-hour,false);
 f.sql.prepare('INSERT INTO price_collection_attempts(product_id,affiliate_link,executor,attempted_at,result,error_code) VALUES(?,?,?,?,?,?)').run(failed.id,failed.link,'windows',now-hour,'error','private-error');
 const proposal=f.sql.prepare('INSERT INTO ai_proposals(id,title,kind,status,created_at) VALUES(?,?,?,?,?)');
 proposal.run('id1','Mesma proposta','social_creative','awaiting_review',now);proposal.run('id2','Mesma proposta','social_creative','awaiting_review',now);
 proposal.run('id3','Já reviewed','social_creative','reviewed',now);proposal.run('id4','private reply content','social_reply','awaiting_review',now);
 const decision=f.sql.prepare('INSERT INTO decision_logs(id,department,reference_id,outcome_status,created_at) VALUES(?,?,?,?,?)');decision.run('decisao1','pricing','redmi-buds-6-play','pending','2026-12-28 08:00:00');decision.run('decisao2','pricing','apple-usb-c-20w','approved','2026-12-28 08:00:00');
 f.sql.exec("INSERT INTO ai_agents VALUES('ag1','Ana',1,'error'),('ag2','Desativado',0,'blocked')");f.lock();
 const data=await readCommandCenterQueue(f.db,now);assertPayload(data);assertReadOnly(f);
 assert.equal(data.counts.criticalPrices.value,4);assert.equal(data.counts.reviewItems.value,5);assert.match(data.counts.reviewItems.note,/não equivale à fila elegível/);
 assert.equal(data.counts.publications.value,null);assert.ok(data.alerts.some(x=>x.title==='R'&&x.urgent));assert.ok(data.alerts.some(x=>x.title==='Ana'&&x.urgent));
 assert.ok(!JSON.stringify(data).includes('private-error'));assert.ok(!JSON.stringify(data).includes('private reply content'));
 assert.ok(data.tasks.some(x=>x.url.includes('decisao=decisao1')));assert.ok(data.shortcuts.some(x=>x.url.endsWith('#links-afiliado')));
});

test('missing history source cannot silently convert to zero; missing ERP table cannot silently count partial approvals',async t=>{
 const f=fixture(t);f.sql.exec('DROP TABLE offer_price_sources; DROP TABLE decision_logs');f.lock();
 const data=await readCommandCenterQueue(f.db,now);assertPayload(data);assertReadOnly(f);
 assert.equal(data.counts.criticalPrices.value,null);assert.equal(data.counts.reviewItems.value,null);assert.match(data.counts.reviewItems.note,/ERP/);
 assert.ok(data.alerts.some(x=>x.title==='Preços indisponíveis'&&!x.urgent));
});

test('missing, empty or invalid catalogue does not initialize site_versions or infer default products',async t=>{
 for(const change of ['DROP TABLE site_versions','DELETE FROM site_versions',"UPDATE site_versions SET content='{}'"]){
  const f=fixture(t);f.sql.exec(change);f.lock();const data=await readCommandCenterQueue(f.db,now);assertPayload(data);assertReadOnly(f);assert.equal(data.counts.criticalPrices.value,null);
  if(change.startsWith('DROP'))assert.equal(f.sql.prepare("SELECT count(*) n FROM sqlite_master WHERE name='site_versions'").get().n,0);
 }
});

test('older schema missing price attempt evidence and oversized per-source query remain unavailable',async t=>{
 const f=fixture(t);f.sql.exec('DROP TABLE price_collection_attempts');f.lock();
 const old=await readCommandCenterQueue(f.db,now);assertReadOnly(f);assert.equal(old.counts.criticalPrices.value,null);
 const p=product('redmi-buds-6-play','Redmi'),other=fixture(t,[p]);
 const task=other.sql.prepare('INSERT INTO agent_tasks VALUES(?,?,?,?,?,?,?,?)');for(let i=0;i<501;i++)task.run('task'+i,p.id,JSON.stringify({link:p.link}),'pricing','confirm_offer_price','failed','2026-12-20T10:00:00Z','fixture-error');
 other.lock();const data=await readCommandCenterQueue(other.db,now);assertReadOnly(other);assert.equal(data.counts.criticalPrices.value,null);
 assert.ok(other.queries.some(x=>x.includes('FROM agent_tasks')&&x.endsWith('LIMIT 501')));
});

test('bounded review sample over 100 cannot masquerade as completed total, payload and query budget are bounded',async t=>{
 const f=fixture(t);const proposal=f.sql.prepare('INSERT INTO ai_proposals(id,title,kind,status,created_at) VALUES(?,?,?,?,?)');
 for(let i=0;i<101;i++)proposal.run('prop'+i,'Título '+('x'.repeat(1000)),'social_creative','awaiting_review',now+i);
 f.lock();const data=await readCommandCenterQueue(f.db,now);assertPayload(data);assertReadOnly(f);
 assert.equal(data.counts.reviewItems.state,'unavailable');assert.equal(data.counts.reviewItems.value,null);assert.ok(data.notes.some(x=>x.includes('100 registros')));
 assert.ok(data.tasks.some(x=>x.url.includes('/admin/revisoes?id=prop')));assert.ok(data.shortcuts.some(x=>x.url.includes('/admin/aprovacoes')));
});

test('endpoint rejects production, foreign Origin and mutation before touching D1; protected admin middleware still denies unauthenticated GET',async t=>{
 let calls=0;const env={TRAFFIC_DB:{prepare(){calls++;throw Error('unexpected');}}};
 for(const request of [req('https://meccartplace.pages.dev'),req('https://abc.meccartplace.pages.dev')])assert.equal((await route({request,env})).status,404);
 for(const request of [req(COMMAND_CENTER_ORIGIN,'GET',{Origin:'https://evil.example'}),req(COMMAND_CENTER_ORIGIN,'GET',{'Sec-Fetch-Site':'cross-site'})])assert.equal((await route({request,env})).status,403);
 for(const method of ['POST','PUT','PATCH','DELETE','OPTIONS','HEAD']){const r=await route({request:req(COMMAND_CENTER_ORIGIN,method),env});assert.equal(r.status,405);assert.equal(r.headers.get('Allow'),'GET');}
 assert.equal(calls,0);assert.equal((await route({env:{},request:req()})).status,503);
 const r=await adminAuth({env:{...env,ADMIN_PASSWORD:'fixture-password'.repeat(4)},request:req(COMMAND_CENTER_ORIGIN,'GET',{Accept:'application/json'}),data:{},next:()=>{throw Error('route must not execute');}});
 assert.equal(r.status,401);assert.equal(calls,0);
 const f=fixture(t);f.lock();const ok=await route({env:{TRAFFIC_DB:f.db},request:req()});assert.equal(ok.status,200);assert.equal(ok.headers.get('Cache-Control'),'no-store');assert.equal(ok.headers.get('X-Robots-Tag'),'noindex, nofollow');assertPayload(await ok.json());assertReadOnly(f);
});

test('executive-review Home shortcut preserves exact proposal identity and real council anchor',async t=>{
 const f=fixture(t);
 f.sql.prepare('INSERT INTO ai_proposals(id,title,kind,status,created_at) VALUES(?,?,?,?,?)').run('ceo-123','Pauta','council_decision','executive_review',now);
 f.lock();
 const data=await readCommandCenterQueue(f.db,now);
 assert.ok(data.tasks.some(x=>x.url==='/admin/sala?proposta=ceo-123#deliberacoes'));
 assertReadOnly(f);
});

test('Home ignores completed exact versions and approved generic council; separates 101 hidden records before limit',async t=>{
 const p=product('redmi-buds-6-play','Publicado'),h=product('lattafa-asad','Oculto',false);
 const f=fixture(t,[p,h]);f.history(p,'obs',now-hour);
 const insert=f.sql.prepare('INSERT INTO ai_proposals(id,title,kind,status,created_at,payload_json) VALUES(?,?,?,?,?,?)');
 const add=(id,kind,status,payload,time=now)=>insert.run(id,id,kind,status,time,JSON.stringify(payload));
 add('ghost','social_creative','awaiting_review',{productId:h.id});
 f.sql.prepare('INSERT INTO review_exact_index VALUES(?,?,?)').run('ghost','done-key','f');
 f.sql.prepare('INSERT INTO review_exact_decisions VALUES(?,?,?)').run('done-key','ghost','done');
 add('council-old','council_decision','approved',{topic:'generic'});
 add('council-new','council_decision','executive_review',{topic:'generic'});
 add('new-product','create_product','executive_review',{product:{id:'candidate',visible:true}});
 add('seo','update_seo','awaiting_review',{fields:{seoTitle:'SEO'}});
 add('text-independent','update_product','awaiting_review',{productId:h.id,changes:{description:'Texto'}});
 add('unknown','social_creative','awaiting_review',{caption:'No product id'});
 add('published','social_creative','awaiting_review',{productId:p.id});
 for(let i=0;i<101;i++)add('hidden-'+i,'social_creative','awaiting_review',{productId:h.id},now-i-1);
 const quote=f.sql.prepare("INSERT INTO decision_logs(id,department,reference_id,outcome_status,created_at) VALUES(?,'pricing',?,'pending',?)");
 quote.run('active-quote',p.id,'2026-12-29 12:00:00');for(let i=0;i<101;i++)quote.run('hidden-quote-'+i,h.id,'2026-12-01 12:00:00');
 f.lock();const result=await readCommandCenterQueue(f.db,now);assertReadOnly(f);
 assert.equal(result.counts.reviewItems.value,7);assert.equal(result.outsideReviews.state,'unavailable');assert.ok(result.tasks.some(x=>x.url.includes('active-quote')));assert.ok(!result.tasks.some(x=>x.url.includes('hidden-')||x.url.includes('ghost')||x.url.includes('council-old')));
 assert.equal(f.sql.prepare('SELECT count(*) n FROM ai_proposals').get().n,109);assert.equal(f.sql.prepare('SELECT count(*) n FROM decision_logs').get().n,102);
});
test('Home counts scoped records independently and keeps explicit removed product outside without deleting history',async t=>{
 const p=product('redmi-buds-6-play'),h=product('lattafa-asad','Oculto',false),f=fixture(t,[p,h]);f.history(p,'obs',now-hour);
 const insert=f.sql.prepare('INSERT INTO ai_proposals(id,title,kind,status,created_at,payload_json) VALUES(?,?,?,?,?,?)');
 insert.run('hidden','Old','campaign_draft','awaiting_review',now,JSON.stringify({productId:h.id}));
 insert.run('removed','Old removed','social_creative','awaiting_review',now,JSON.stringify({productId:'missing-explicit'}));
 insert.run('published','Published','campaign_draft','awaiting_review',now,JSON.stringify({productId:p.id}));
 f.lock();const result=await readCommandCenterQueue(f.db,now);assertReadOnly(f);
 assert.equal(result.counts.reviewItems.value,1);assert.equal(result.outsideReviews.value,2);assert.ok(result.shortcuts.some(x=>x.url.includes('vitrine=outside')));
});
