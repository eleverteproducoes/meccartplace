import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { ensureMarketing } from '../lib/marketing.js';
import { SHOPEE_PREVIEW, shopeeProductUrl, generateShopeeLink, saveShopeeLinkJob, listShopeeLinks, tickShopeeLinks } from '../lib/shopee-links.js';
import { onRequestGet, onRequestPost } from '../functions/admin/shopee-links.js';
import { onRequestGet as marketing } from '../functions/admin/marketing.js';
const origin='https://shopee.com.br/product/381108935/22693489648';
const link='https://s.shopee.com.br/Abc12345'; // Fixture, never opened.
const id='c-8b7e73f832d7fee5099a3cc6', proposal='og-8b7e73f832d7fee5099a3cc697329c3f';
const env={SHOPEE_LINKS_PREVIEW:'1',MELI_OAUTH_ORIGIN:SHOPEE_PREVIEW,SHOPEE_AFFILIATE_APP_ID:'123456',SHOPEE_AFFILIATE_SECRET:'test-secret'};
const success=()=>Response.json({data:{generateShortLink:{shortLink:link}}});
async function fixture(){
 const sql=new DatabaseSync(':memory:');
 const db={
  prepare(query){
   const s=sql.prepare(query);let params=[];
   const o={bind(...p){params=p;return o;},async run(){return {meta:{changes:Number(s.run(...params).changes)}};},
   async all(){return {results:s.all(...params)};},async first(){return s.get(...params);}};
   return o;
  },
  async batch(stmts){return await Promise.all(stmts.map(x=>x.all()));},
 };
 await ensureMarketing(db);
 sql.exec('CREATE TABLE ai_proposals (id,kind,status,payload_json)');
 sql.prepare('INSERT INTO ai_proposals VALUES (?, ?, ?, ?)').run(proposal,'organic_editorial','applied','{"productId":"lattafa-asad"}');
 sql.prepare('INSERT INTO marketing_campaigns VALUES (?,?,?,?,?,?,?,?,?,?,?)').run(id,'Asad','instagram','social','planned','2026-12-14','texto','lattafa-asad',1,1,1);
 return {db,sql};
}
test('only direct product URLs are accepted and tracking from the input is stripped',()=>{
 assert.equal(shopeeProductUrl(origin+'?utm_source=old#fragment'),origin);
 assert.equal(shopeeProductUrl('https://www.shopee.com.br/Asad-i.381108935.22693489648'),origin);
 for(const url of ['https://s.shopee.com.br/abc','https://shopee.com.br/affiliate','https://shopee.com.br.evil.test/product/1/2','https://admin@shopee.com.br/product/1/2','https://shopee.com.br/product/1/2?q=hello world','http://shopee.com.br/product/1/2'])
  assert.equal(shopeeProductUrl(url),'');
});
test('signed body follows official scheme; never accepts redirect links or simulated errors',async()=>{
 const now=1577836800000;
 const opts={now,fetchImpl:async(url,request)=>{
  assert.equal(url,'https://open-api.affiliate.shopee.com.br/graphql');
  assert.equal(request.redirect,'error');
  assert.match(JSON.parse(request.body).query,/generateShortLink.*subIds:\["pilot01"\]/);
  const digest=createHash('sha256').update('1234561577836800'+request.body+'test-secret').digest('hex');
  assert.equal(request.headers.Authorization,'SHA256 Credential=123456, Timestamp=1577836800, Signature='+digest);
  return success();
 }};
 // Capture assertions separately so a failed fake assertion cannot be hidden by transport handling.
 let checked=false;
 const wrap=async(...args)=>{const response=await opts.fetchImpl(...args);checked=true;return response;};
 assert.equal(await generateShopeeLink(env,origin,'pilot01',{now,fetchImpl:wrap}),link);
 assert.equal(checked,true);
 for(const fake of [()=>Response.json({errors:[{message:'private'}]}),()=>Response.json({data:{generateShortLink:{shortLink:'https://shopee.invalid/Abc12345'}}}),()=>{throw Error('timeout');}])
  assert.equal(await generateShopeeLink(env,origin,'pilot01',{now,fetchImpl:fake}),'');
});
test('the cron sends only once, and only with credentials in Preview for an approved campaign',async()=>{
 const {db,sql}=await fixture();
 const cfg={...env,TRAFFIC_DB:db};
 let calls=0; const opts={now:1000000,fetchImpl:async()=>{calls++;return success();}};
 assert.equal(await saveShopeeLinkJob(db,{origin,campaignId:id}),true);
 assert.equal(await saveShopeeLinkJob(db,{origin,campaignId:id}),true);
 assert.equal(await saveShopeeLinkJob(db,{origin:origin+'9',campaignId:id}),false);
 assert.equal(await tickShopeeLinks({...cfg,MELI_OAUTH_ORIGIN:'https://meccartplace.pages.dev'},opts),'disabled');
 assert.equal(await tickShopeeLinks({...cfg,SHOPEE_AFFILIATE_SECRET:''},opts),'disabled');
 sql.exec("UPDATE marketing_campaigns SET status='finished'");
 assert.equal(await tickShopeeLinks(cfg,opts),'idle');
 sql.exec("UPDATE marketing_campaigns SET status='planned'");
 sql.exec("UPDATE ai_proposals SET status='awaiting_review'");
 assert.equal(await tickShopeeLinks(cfg,opts),'idle');
 sql.exec("UPDATE ai_proposals SET status='applied'");
 assert.deepEqual((await Promise.all([tickShopeeLinks(cfg,opts),tickShopeeLinks(cfg,opts)])).sort(),['generated','idle']);
 assert.equal(calls,1);
 const {jobs}=await listShopeeLinks(db);
 assert.equal(jobs.length,1); assert.equal(jobs[0].link,link);
 assert.equal(sql.prepare('SELECT status FROM marketing_campaigns').get().status,'planned');
});
test('uncertain remote response does not retry; manual fallback preserves campaign',async()=>{
 const {db}=await fixture();
 const cfg={...env,TRAFFIC_DB:db};
 let calls=0;const opts={now:2000,fetchImpl:async()=>{calls++;return new Response('',{status:503});}};
 await saveShopeeLinkJob(db,{origin,campaignId:id});
 assert.equal(await tickShopeeLinks(cfg,opts),'needs_review');
 assert.equal(await tickShopeeLinks(cfg,opts),'idle'); assert.equal(calls,1);
 assert.equal(await saveShopeeLinkJob(db,{origin,campaignId:id,manualLink:link,manualLabel:'manual01'}),true);
 assert.equal(await tickShopeeLinks(cfg,opts),'idle'); assert.equal(calls,1);
 const {jobs}=await listShopeeLinks(db); assert.equal(jobs[0].state,'manual'); assert.equal(jobs[0].label,'manual01');
});
test('marketing and API routes expose the tool only on canonical Preview',async()=>{
 const req=(host,path)=>new Request(host+path);
 const prod='https://meccartplace.pages.dev';
 assert.match(await marketing({request:req(SHOPEE_PREVIEW,'/admin/marketing')}).text(),/id="links-shopee"/);
 assert.doesNotMatch(await marketing({request:req(prod,'/admin/marketing')}).text(),/id="links-shopee"/);
 assert.equal((await onRequestGet({request:req(prod,'/admin/shopee-links')})).status,404);
 assert.equal((await onRequestPost({request:new Request(SHOPEE_PREVIEW+'/admin/shopee-links',{method:'POST',headers:{Origin:prod}})})).status,403);
 const unconfirmed=new Request(SHOPEE_PREVIEW+'/admin/shopee-links',{method:'POST',headers:{Origin:SHOPEE_PREVIEW,'Content-Type':'application/json'},body:JSON.stringify({origin,campaignId:id,action:'queue'})});
 assert.equal((await onRequestPost({request:unconfirmed})).status,400);
});
