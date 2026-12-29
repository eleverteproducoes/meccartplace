import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { evidenceFixture, PREVIEW } from './c1-evidence-fixture.mjs';
import { onRequestPost as brand } from '../functions/admin/brand-selection.js';
import { onRequestPost as link } from '../functions/admin/affiliate-link-guard.js';
import { onRequestPost as marketing } from '../functions/admin/marketing-data.js';
import { onRequestPost as pace } from '../functions/admin/campaign-pace.js';
import { ensureBrandSelection } from '../lib/brand-selection.js';
import { ensureCampaignPace } from '../lib/campaign-pace.js';
import { ensureAffiliateReconciliation } from '../functions/admin/affiliate-reconciliation.js';
import { ensureMarketing } from '../lib/marketing.js';

const prod='https://meccartplace.pages.dev';
function request(path,payload,{origin=PREVIEW,headerOrigin=origin}={}){
 const body=JSON.stringify(payload);
 return new Request(origin+path,{method:'POST',headers:{Origin:headerOrigin,'Content-Type':'application/json','Content-Length':String(Buffer.byteLength(body)),Accept:'application/json'},body});
}
const brandBody={kind:'brand',id:'lattafa',decision:'approved',version:1,channel:'mercadolivre',sourceConfirmed:true,confirmed:true,rationale:'Conferi a marca e o canal.'};
const paceBody={target:0,version:2,reason:'Conferência manual; reduzir o ritmo de teste.'};
const linkBody={action:'verify',scope:'catalog',productId:'lattafa-asad',link:'https://meli.la/Test123',listing:'https://produto.mercadolivre.com.br/MLB-123456789',confirmed:true};
const ID='c-'+'a'.repeat(24);
const campaign={id:ID,name:'Campanha fixture',channel:'instagram',medium:'social',status:'active',date:'2026-12-14',caption:'Texto simples',target:'catalog'};
const routes=[
 [brand,'/admin/brand-selection',brandBody],
 [link,'/admin/affiliate-link-guard',linkBody],
 [marketing,'/admin/marketing-data',{campaign,version:1}],
 [marketing,'/admin/marketing-data',{action:'finish_drafts',rows:[{id:ID,version:1}]}],
 [pace,'/admin/campaign-pace',paceBody],
];
function sqlite(t){
 const sql=new DatabaseSync(':memory:');t.after(()=>sql.close());
 class Statement{
  constructor(q,args=[]){this.q=q;this.args=args}
  bind(...args){return new Statement(this.q,args)}
  async first(){return sql.prepare(this.q).get(...this.args)??null}
  async all(){return {results:sql.prepare(this.q).all(...this.args)}}
  async run(){return {meta:{changes:Number(sql.prepare(this.q).run(...this.args).changes)}}}
 }
 const db={prepare:q=>new Statement(q),async batch(stmts){sql.exec('BEGIN');try{const out=[];for(const q of stmts)out.push(/^\s*(SELECT|WITH)\b/i.test(q.q)?await q.all():await q.run());sql.exec('COMMIT');return out;}catch(e){sql.exec('ROLLBACK');throw e;}}};
 return {sql,db};
}

test('C1 rejects all four evidence decisions before touching DB with Basic, raw actor, absent/foreign session; public production behavior unchanged',async t=>{
 const forbiddenDb={prepare(){throw Error('decision must not touch database')},batch(){throw Error('decision must not touch database')}};
 const f=await evidenceFixture(t,forbiddenDb);
 for(const [route,path,body] of routes){
  const fakeActor={humanDecisionActor:'admin-session:'+'a'.repeat(64),humanDecisionGrant:{}};
  const raw=await route({env:f.env,request:request(path,body),data:fakeActor});assert.equal(raw.status,403,path);
  assert.equal((await f.call(request(path,body),route,{signed:false,basic:true,data:fakeActor})).status,403,path);
  assert.equal((await f.call(request(path,body),route,{signed:false})).status,401,path);
  assert.equal((await f.call(request(path,body,{headerOrigin:'https://evil.invalid'}),route)).status,403,path);
 }
 for(const [route,path,body] of routes.filter(x=>x[0]!==marketing))assert.equal((await route({env:f.env,request:request(path,body,{origin:prod})})).status,404,path);
});

test('C1 real signed session can decide exact brand and campaign pace, stale versions cannot overwrite state',async t=>{
 const {sql,db}=sqlite(t);
 // A catalog approval and pace change already have versioned conditional SQL.
 await ensureBrandSelection(db);await ensureMarketing(db);await ensureCampaignPace(db);await ensureAffiliateReconciliation(db);
 sql.exec(readFileSync('infra/011-administrative-receipts-preview.sql','utf8'));sql.exec(readFileSync('infra/015-transaction-invariants-preview.sql','utf8'));
 sql.exec("UPDATE campaign_pace SET level=1,version=2 WHERE id=1");
 const f=await evidenceFixture(t,db), decide=(route,path,body)=>f.call(request(path,body),route);
 assert.equal((await decide(brand,'/admin/brand-selection',brandBody)).status,200);
 assert.equal((await decide(brand,'/admin/brand-selection',brandBody)).status,409);
 assert.equal(sql.prepare("SELECT status FROM catalog_brand_selection WHERE id='lattafa'").get().status,'approved');
 assert.equal(sql.prepare('SELECT COUNT(*) AS n FROM catalog_selection_decisions').get().n,1);
 assert.equal((await decide(pace,'/admin/campaign-pace',paceBody)).status,200);
 assert.equal((await decide(pace,'/admin/campaign-pace',paceBody)).status,409);
 assert.equal(sql.prepare('SELECT level,version FROM campaign_pace').get().level,0);
 assert.equal(sql.prepare('SELECT level,version FROM campaign_pace').get().version,3);
 assert.equal(sql.prepare('SELECT COUNT(*) AS n FROM campaign_pace_history').get().n,1);
});
