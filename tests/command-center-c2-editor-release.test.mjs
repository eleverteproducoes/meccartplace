import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {timingSafeEqual} from 'node:crypto';
import {initialSite} from '../lib/defaults.js';
import {cleanSite} from '../lib/security.js';
import {onRequest as middleware} from '../functions/admin/_middleware.js';
import {onRequestGet,onRequestPut,onRequestPatch} from '../functions/admin/site.js';

const origin='https://feature-control-theme.meccartplace.pages.dev';
const prod='https://meccartplace.pages.dev';
async function fixture(t,{migration=true,initial=true}={}){
 if(!crypto.subtle.timingSafeEqual){
  Object.defineProperty(crypto.subtle,'timingSafeEqual',{configurable:true,value:(a,b)=>timingSafeEqual(Buffer.from(a),Buffer.from(b))});
  t.after(()=>delete crypto.subtle.timingSafeEqual);
 }
 const sql=new DatabaseSync(':memory:');t.after(()=>sql.close());
 sql.exec(readFileSync('infra/001-foundation.sql','utf8'));
 if(migration)sql.exec(readFileSync('infra/005-site-release-preview.sql','utf8'));
 if(initial)sql.prepare('INSERT INTO site_versions(revision,content) VALUES(1,?)').run(JSON.stringify(initialSite));
 let beforeStage;
 class Statement{
  constructor(q,args=[]){this.q=q;this.args=args}
  bind(...args){return new Statement(this.q,args)}
  async first(){return sql.prepare(this.q).get(...this.args)??null}
  async all(){return {results:sql.prepare(this.q).all(...this.args)}}
  async run(){
   if(beforeStage&&this.q.includes('INSERT OR IGNORE INTO site_release_requests')){
    const race=beforeStage;beforeStage=null;race(sql);
   }
   return {meta:{changes:Number(sql.prepare(this.q).run(...this.args).changes)}};
  }
 }
 const db={prepare:q=>new Statement(q)};
 const env={TRAFFIC_DB:db,ADMIN_PASSWORD:'c2-editor-fixture-password-'.repeat(3)};
 const auth=async()=>{
  const login=await middleware({request:new Request(origin+'/admin/login',{method:'POST',headers:{Origin:origin},body:new URLSearchParams({password:env.ADMIN_PASSWORD})}),env,data:{},next(){throw Error('Unexpected')}});
  assert.equal(login.status,303);return {Cookie:login.headers.get('set-cookie').split(';')[0]};
 };
 const call=async(method,body,headers={},data={})=>{
  const request=new Request(origin+'/admin/site',{method,headers:{Origin:origin,Accept:'application/json','Content-Type':'application/json',...headers},...(body===undefined?{}:{body:JSON.stringify(body)})});
  return middleware({request,env,data,next:()=>({GET:onRequestGet,PUT:onRequestPut,PATCH:onRequestPatch})[method]({request,env,data})});
 };
 const current=async headers=>{const res=await call('GET',undefined,headers);assert.equal(res.status,200);return res.json();};
 return {sql,db,env,auth,call,current,stageRace(fn){beforeStage=fn},versions:()=>sql.prepare('SELECT revision,content FROM site_versions ORDER BY revision').all(),drafts:()=>sql.prepare('SELECT * FROM site_release_requests ORDER BY id').all()};
}
const contentOf=site=>{const {fields,products}=cleanSite(site);return {fields,products}};
const putBody=(base,changes={})=>({revision:base.revision,expectedRevision:base.revision,baseFingerprint:base.releaseFingerprint,fields:{...base.fields,...changes},products:base.products,confirmed:true});
const patchBody=(base,product)=>({expectedRevision:base.revision,baseFingerprint:base.releaseFingerprint,product,productFingerprint:base.productFingerprints[product.id]??null,confirmed:true});

test('C2 Preview editor PUT: legacy/direct/basic/forged actor blocked, exact clean draft saved once without public changes',async t=>{
 const f=await fixture(t),cookie=await f.auth(),base=await f.current(cookie),before=f.versions();
 const basic={Authorization:'Basic '+btoa('admin:'+f.env.ADMIN_PASSWORD)};
 assert.match(base.releaseFingerprint,/^[a-f0-9]{64}$/);assert.ok(Object.values(base.productFingerprints).every(x=>/^[a-f0-9]{64}$/.test(x)));
 const body=putBody(base,{headline:'Rascunho TESTE, não publicado'});
 assert.equal((await f.call('PUT',body)).status,401);
 assert.equal((await f.call('PUT',body,basic)).status,403);
 const request=new Request(origin+'/admin/site',{method:'PUT',headers:{Origin:origin,'Content-Type':'application/json',...cookie},body:JSON.stringify(body)});
 assert.equal((await onRequestPut({request,env:f.env,data:{humanDecisionActor:'admin-session:'+'a'.repeat(64),humanDecisionGrant:{}}})).status,403);
 assert.equal((await f.call('PUT',body,{...cookie,Origin:'https://wrong.example'})).status,403);
 assert.equal((await f.call('PUT',body,{...cookie,'Sec-Fetch-Site':'cross-site'})).status,403);
 assert.equal((await f.call('PUT',{...body,expectedRevision:undefined},cookie)).status,409);
 assert.equal((await f.call('PUT',{...body,baseFingerprint:'a'.repeat(64)},cookie)).status,409);
 assert.equal((await f.call('PUT',{...body,revision:0},cookie)).status,409);
 assert.equal((await f.call('PUT',{...body,confirmed:false},cookie)).status,400);
 assert.equal((await f.call('PUT',{...body,padding:''.padEnd(200001,'é')},cookie)).status,413,'limite em bytes, não apenas caracteres');
 const missingImage={...body,fields:{...body.fields,banner:'/media/'+'f'.repeat(64)+'.webp'}};
 assert.equal((await f.call('PUT',missingImage,cookie)).status,503,'falta da biblioteca não inicializa schema');
 assert.equal(f.sql.prepare("SELECT count(*) n FROM sqlite_master WHERE name='media_library'").get().n,0);
 f.sql.exec('CREATE TABLE media_library(id TEXT PRIMARY KEY,name TEXT,size INTEGER,created INTEGER,bytes BLOB)');
 assert.equal((await f.call('PUT',missingImage,cookie)).status,400);
 const dup=[...body.products,{...body.products[0],id:'p-'+'a'.repeat(20)}];
 assert.equal((await f.call('PUT',{...body,products:dup},cookie)).status,409);
 assert.equal(f.drafts().length,0);assert.deepEqual(f.versions(),before);
 const accepted=await f.call('PUT',body,cookie);assert.equal(accepted.status,200);
 const draft=await accepted.json();assert.equal(draft.status,'draft');assert.equal(draft.baseRevision,base.revision);assert.equal(Object.hasOwn(draft,'revision'),false);
 const [stored]=f.drafts();assert.equal(stored.id,draft.id);assert.equal(stored.fingerprint,draft.fingerprint);
 assert.match(stored.created_by,/^admin-session:[a-f0-9]{64}$/);assert.equal(stored.approved_by,null);
 assert.deepEqual(JSON.parse(stored.content),contentOf(body));assert.equal(stored.base_content,before[0].content);
 assert.deepEqual(await f.current(cookie),base,'GET ainda mostra a versão publicada, não o rascunho');
 assert.equal((await f.call('PUT',body,cookie)).status,409);
 assert.equal((await f.call('PUT',putBody(base),cookie)).status,409,'rascunho sem mudança não é criação de versão');
 assert.equal(f.drafts().length,1);assert.deepEqual(f.versions(),before);
 assert.equal(f.sql.prepare("SELECT count(*) n FROM sqlite_master WHERE name='publication_audit'").get().n,0);
 assert.equal(f.sql.prepare("SELECT count(*) n FROM sqlite_master WHERE name='agent_tasks'").get().n,0);
});

test('C2 Preview editor PATCH: verifies the exact item, preserves other records and only permits explicit absence for new ID',async t=>{
 const f=await fixture(t),cookie=await f.auth(),base=await f.current(cookie),before=f.versions();
 const [a,b]=base.products;
 const target={...a,description:'Descrição alterada TESTE, somente no rascunho'};
 const body=patchBody(base,target);
 assert.equal((await f.call('PATCH',{...body,productFingerprint:base.productFingerprints[b.id]},cookie)).status,409);
 assert.equal((await f.call('PATCH',{...body,productFingerprint:null},cookie)).status,409);
 assert.equal((await f.call('PATCH',{...body,productFingerprint:undefined},cookie)).status,409);
 assert.equal((await f.call('PATCH',{...body,expectedRevision:0},cookie)).status,409);
 assert.equal((await f.call('PATCH',{...body,confirmed:false},cookie)).status,400);
 assert.equal((await f.call('PATCH',{...body,padding:'x'.repeat(50000)},cookie)).status,413);
 assert.equal((await f.call('PATCH',patchBody(base,{...target,link:b.link}),cookie)).status,409);
 const good=await f.call('PATCH',body,cookie);assert.equal(good.status,200);assert.equal((await good.json()).status,'draft');
 const content=JSON.parse(f.drafts()[0].content),expected=contentOf({...base,products:base.products.map(p=>p.id===target.id?target:p)});
 assert.deepEqual(content,expected);assert.deepEqual(content.fields,cleanSite(base).fields);
 assert.deepEqual(content.products.filter(p=>p.id!==target.id),cleanSite(base).products.filter(p=>p.id!==target.id));
 const absent={...a,id:'p-'+'b'.repeat(20),link:'https://meli.la/FixtureNew',visible:false};
 const newBody=patchBody(base,absent);
 assert.equal((await f.call('PATCH',{...newBody,productFingerprint:undefined},cookie)).status,409);
 const inserted=await f.call('PATCH',newBody,cookie);assert.equal(inserted.status,200);
 const id=(await inserted.json()).id,newContent=JSON.parse(f.drafts().find(row=>row.id===id).content);
 assert.deepEqual(newContent,contentOf({...base,products:[absent,...base.products]}));
 assert.deepEqual(f.versions(),before);assert.equal(f.drafts().length,2);
});

test('C2 Preview CAS rejects changed raw content at the same revision, changed base during stage, and racing identical drafts',async t=>{
 const f=await fixture(t),cookie=await f.auth(),base=await f.current(cookie);
 const target={...base.products[0],description:'Rascunho TESTE durante concorrência'};
 const body=patchBody(base,target);
 f.sql.prepare("UPDATE site_versions SET content=json_set(content,'$.fields.headline','Mudança concorrente TESTE') WHERE revision=1").run();
 assert.equal((await f.call('PATCH',body,cookie)).status,409);
 const current=await f.current(cookie);assert.notEqual(current.releaseFingerprint,base.releaseFingerprint);
 const stale=putBody(current,{headline:'Não aplicar durante corrida'});
 f.stageRace(sql=>sql.prepare("UPDATE site_versions SET content=json_set(content,'$.fields.headline','Outra corrida TESTE') WHERE revision=1").run());
 assert.equal((await f.call('PUT',stale,cookie)).status,409);
 assert.equal(f.drafts().length,0);
 const latest=await f.current(cookie),same=putBody(latest,{headline:'Um único rascunho TESTE'});
 const before=f.versions();
 const race=await Promise.all([f.call('PUT',same,cookie),f.call('PUT',same,cookie)]);
 assert.deepEqual(race.map(x=>x.status).sort(),[200,409]);assert.equal(f.drafts().length,1);assert.deepEqual(f.versions(),before);
 f.sql.prepare('INSERT INTO site_versions(revision,content) VALUES(2,?)').run(before[0].content);
 assert.equal((await f.call('PUT',same,cookie)).status,409);
});

test('C2 Preview rejects partial/corrupt schema, keeps legacy fields safe on PATCH and supports explicit initial revision 0',async t=>{
 const noSchema=await fixture(t,{migration:false}),cookie=await noSchema.auth(),base=await noSchema.current(cookie),before=noSchema.versions();
 assert.equal((await noSchema.call('PUT',putBody(base,{headline:'Rascunho TESTE'}),cookie)).status,503);
 assert.equal((await noSchema.call('PATCH',patchBody(base,{...base.products[0],name:'Rascunho TESTE'}),cookie)).status,503);
 assert.deepEqual(noSchema.versions(),before);
 assert.equal(noSchema.sql.prepare("SELECT count(*) n FROM sqlite_master WHERE name='site_release_requests'").get().n,0);
 noSchema.sql.exec('CREATE TABLE site_release_requests(id TEXT PRIMARY KEY)');
 assert.equal((await noSchema.call('PUT',putBody(base,{headline:'Esquema parcial TESTE'}),cookie)).status,503);
 assert.deepEqual(noSchema.versions(),before);assert.equal(noSchema.drafts().length,0);
 const legacy=await fixture(t),legacyCookie=await legacy.auth();
 legacy.sql.prepare("UPDATE site_versions SET content=json_set(content,'$.products[1].legacy_field','valor preservado TESTE') WHERE revision=1").run();
 const legacyBase=await legacy.current(legacyCookie);
 assert.equal((await legacy.call('PATCH',patchBody(legacyBase,{...legacyBase.products[0],name:'Alteração TESTE'}),legacyCookie)).status,409);
 assert.equal(JSON.parse(legacy.versions()[0].content).products[1].legacy_field,'valor preservado TESTE');
 assert.equal(legacy.drafts().length,0);
 legacy.sql.prepare("UPDATE site_versions SET content='{}' WHERE revision=1").run();
 assert.equal((await legacy.call('GET',undefined,legacyCookie)).status,503,'base corrompida não assume catálogo padrão');
 const zero=await fixture(t,{initial:false}),zeroCookie=await zero.auth(),initialBase=await zero.current(zeroCookie);
 assert.equal(initialBase.revision,0);
 assert.equal((await zero.call('PUT',putBody(initialBase,{headline:'Primeiro rascunho TESTE'}),zeroCookie)).status,200);
 assert.equal(zero.drafts()[0].base_content,null);assert.equal(zero.versions().length,0);
});

test('C2 production legacy GET and PUT behavior preserved',async t=>{
 const f=await fixture(t),r=await onRequestGet({request:new Request(prod+'/admin/site'),env:f.env});
 assert.equal(r.status,200);const current=await r.json();
 assert.equal(Object.hasOwn(current,'releaseFingerprint'),false);assert.equal(Object.hasOwn(current,'productFingerprints'),false);
 const body=JSON.stringify({...current,fields:{...current.fields,headline:'Publicação legado TESTE'}});
 const req=new Request(prod+'/admin/site',{method:'PUT',headers:{Origin:prod,'Content-Type':'application/json','Content-Length':String(Buffer.byteLength(body))},body});
 const put=await onRequestPut({request:req,env:f.env});assert.equal(put.status,200);assert.deepEqual(await put.json(),{revision:2});
 assert.equal(f.versions().length,2);assert.equal(f.drafts().length,0);
});
