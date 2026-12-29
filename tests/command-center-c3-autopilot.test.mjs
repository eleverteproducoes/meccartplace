import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { timingSafeEqual } from 'node:crypto';
import { onRequest as middleware } from '../functions/admin/_middleware.js';
import { onRequestPost as configPost } from '../functions/admin/autopilot-data.js';
import { onRequestGet as operatorGet } from '../functions/admin/operator-data.js';
import { ensureStoreAutopilot, updateStoreAutopilot } from '../lib/store-autopilot.js';
import { ensureTeam, generateSeoGuide, runAgent, runTeamRound } from '../lib/ai-team.js';
import { ensureMarketing, saveCampaign } from '../lib/marketing.js';
import { ensureMedia } from '../lib/media.js';
import { ensureJobs } from '../lib/jobs.js';
import { readSite } from '../lib/site.js';
import { recordPrice } from '../lib/offer-history.js';
import { today } from '../assets/finance-model.js';
import worker from '../automation-worker/index.js';
const preview='https://feature-control-theme.meccartplace.pages.dev';
const production='https://meccartplace.pages.dev';
function fixture(t){
 if(!crypto.subtle.timingSafeEqual){
  Object.defineProperty(crypto.subtle,'timingSafeEqual',{configurable:true,value:(a,b)=>timingSafeEqual(Buffer.from(a),Buffer.from(b))});
  t.after(()=>delete crypto.subtle.timingSafeEqual);
 }
 const sql=new DatabaseSync(':memory:');t.after(()=>sql.close());
 sql.exec(readFileSync('infra/001-foundation.sql','utf8'));
 class Statement{
  constructor(q,args=[]){this.q=q;this.args=args}
  bind(...args){return new Statement(this.q,args)}
  async first(){return sql.prepare(this.q).get(...this.args)??null}
  async all(){return {results:sql.prepare(this.q).all(...this.args)}}
  async run(){return {meta:{changes:Number(sql.prepare(this.q).run(...this.args).changes)}}}
 }
 const db={prepare:q=>new Statement(q),async batch(stmts){
  sql.exec('BEGIN');try{const out=[];for(const s of stmts){const statement=sql.prepare(s.q);out.push(/^\s*SELECT\b/i.test(s.q)?{results:statement.all(...s.args)}:{meta:{changes:Number(statement.run(...s.args).changes)}});}sql.exec('COMMIT');return out}catch(e){sql.exec('ROLLBACK');throw e}
 }};
 const env={TRAFFIC_DB:db,ADMIN_PASSWORD:'c3-fixture-password-'.repeat(3),MELI_OAUTH_ORIGIN:preview,GEMINI_API_KEY:'fixture'};
 async function request(origin,path,handler,body,overrides={}){
  const localEnv={...env,...overrides};
  const login=await middleware({request:new Request(origin+'/admin/login',{method:'POST',headers:{Origin:origin},body:new URLSearchParams({password:localEnv.ADMIN_PASSWORD})}),env:localEnv,data:{},next(){throw Error('Unexpected')}});
  assert.equal(login.status,303);
  const rq=new Request(origin+path,{method:body===undefined?'GET':'POST',headers:{Origin:origin,Accept:'application/json','Content-Type':'application/json',Cookie:login.headers.get('set-cookie').split(';')[0]},...(body===undefined?{}:{body:JSON.stringify(body)})});
  const data={};return middleware({request:rq,env:localEnv,data,next:()=>handler({request:rq,env:localEnv,data})});
 }
 return {sql,db,env,request};
}
const save=(version,flag=true)=>({action:'save',version,auto_approve_low_risk:flag,auto_schedule_creatives:true,auto_pause_broken_offers:true,max_daily_posts:2,rules:{minTicketCents:null,preferredPlatform:'mercadolivre',voice:'Seguro'}});
test('C3 protected autopilot rejects enable, reports legacy stored flag as disabled, saves safe rules and keeps emergency controls',async t=>{
 const f=fixture(t);
 assert.equal(await updateStoreAutopilot(f.db,save(1)),'human_required');
 assert.equal(f.sql.prepare("SELECT count(*) n FROM sqlite_master WHERE name='store_autopilot_settings'").get().n,0);
 await ensureStoreAutopilot(f.db);
 f.sql.exec('UPDATE store_autopilot_settings SET auto_approve_low_risk=1,auto_schedule_creatives=1');
 const before=f.sql.prepare('SELECT * FROM store_autopilot_settings').get();
 const rejection=await f.request(preview,'/admin/autopilot-data',configPost,save(before.version));
 assert.equal(rejection.status,409);
 assert.deepEqual(f.sql.prepare('SELECT * FROM store_autopilot_settings').get(),before);
 const result=await f.request(preview,'/admin/operator-data',operatorGet);
 assert.equal(result.status,200);const {autopilot}=await result.json();
 assert.equal(autopilot.auto_approve_low_risk,0);assert.equal(autopilot.autoApprovalLocked,true);assert.equal(autopilot.storedAutoApproveLowRisk,1);
 assert.equal(f.sql.prepare('SELECT auto_approve_low_risk FROM store_autopilot_settings').get().auto_approve_low_risk,1,'GET is read only');
 // Contradictory production origin cannot escape Preview feature signals.
 const contradictory=await f.request(production,'/admin/autopilot-data',configPost,save(before.version),{MELI_OAUTH_ORIGIN:production,REVIEW_DEDUP_PREVIEW:'1'});
 assert.ok([404,409].includes(contradictory.status));
 const conflictRequest=new Request(production+'/admin/autopilot-data',{method:'POST',headers:{Origin:production,'Content-Type':'application/json'},body:JSON.stringify(save(before.version))});
 assert.equal((await configPost({request:conflictRequest,env:{...f.env,MELI_OAUTH_ORIGIN:production,REVIEW_DEDUP_PREVIEW:'1'}})).status,409);
 const stopped=await f.request(preview,'/admin/autopilot-data',configPost,{action:'stop'});
 assert.equal(stopped.status,200);
 const stoppedState=(await stopped.json()).autopilot;
 assert.equal(stoppedState.emergency_stop,1);assert.equal(stoppedState.storedAutoApproveLowRisk,0);
 const resumed=await f.request(preview,'/admin/autopilot-data',configPost,{action:'resume',version:stoppedState.version});
 assert.equal(resumed.status,200);const resumedState=(await resumed.json()).autopilot;
 assert.equal(resumedState.emergency_stop,0);assert.equal(resumedState.auto_approve_low_risk,0);
 const changed=await f.request(preview,'/admin/autopilot-data',configPost,save(resumedState.version,false));
 assert.equal(changed.status,200);const final=(await changed.json()).autopilot;
 assert.equal(final.auto_pause_broken_offers,1);assert.equal(final.rules.voice,'Seguro');assert.equal(final.auto_schedule_creatives,1);
 assert.equal((await f.request(preview,'/admin/autopilot-data',configPost,save(resumedState.version,false))).status,409);
 // Explicit production legacy flow remains unchanged.
 const legacy=await f.request(production,'/admin/autopilot-data',configPost,save(final.version),{MELI_OAUTH_ORIGIN:production});
 assert.equal(legacy.status,200);const old=(await legacy.json()).autopilot;
 assert.equal(old.auto_approve_low_risk,1);assert.equal(Object.hasOwn(old,'autoApprovalLocked'),false);
});
test('C3 actual CEO/manual and scheduled Worker never autoapprove an eligible guide or creative despite legacy flag; drafts and heartbeat remain',async t=>{
 const f=fixture(t);await ensureTeam(f.db);await ensureMarketing(f.db);await ensureMedia(f.db);await ensureJobs(f.db);await ensureStoreAutopilot(f.db);
 const external=t.mock.method(globalThis,'fetch',()=>{throw Error('Unexpected external network')});
 f.sql.exec('UPDATE store_autopilot_settings SET auto_approve_low_risk=1,auto_schedule_creatives=1,max_daily_posts=2; UPDATE ai_agents SET enabled=0 WHERE id!=\'ceo\'; UPDATE job_rules SET enabled=0');
 const site=await readSite(f.db), original=site.products.find(p=>p.id==='lattafa-asad'),asset='a'.repeat(64);
 const product={...original,image:'/media/'+asset+'.webp'},current={...site,products:[product]};
 await f.db.prepare('INSERT INTO media_library VALUES(?,?,?,?,?)').bind(asset,'fixture',20,1,new Uint8Array(20)).run();
 await f.db.prepare('INSERT INTO site_versions(revision,content) VALUES(1,?)').bind(JSON.stringify(current)).run();
 await recordPrice(f.db,product,{id:crypto.randomUUID(),amount:12500});
 const guide=await generateSeoGuide(f.env,product.id,{site:current,stage:true});assert.equal(guide.pending,true);
 const campaign={id:'c-'+'4'.repeat(24),name:'Maya',channel:'instagram',medium:'social',status:'planned',date:today(),caption:'',target:product.id};
 assert.ok(await saveCampaign(f.db,campaign,0));
 const creative={campaignId:campaign.id,productId:product.id,name:product.name,link:product.link,imagePath:product.image};
 await f.db.prepare("INSERT INTO ai_proposals(id,created_at,author_id,kind,title,payload_json,status,detail) VALUES('maya',?,'copywriter','social_creative','Maya',?,'awaiting_review','')").bind(f.sql.prepare("SELECT created_at FROM ai_proposals WHERE id=?").get(guide.id).created_at+1,JSON.stringify(creative)).run();
 const check=()=>{
  assert.equal(f.sql.prepare('SELECT count(*) n FROM seo_guides').get().n,0);
  assert.equal(f.sql.prepare('SELECT count(*) n FROM store_autopilot_actions').get().n,0);
  assert.equal(f.sql.prepare('SELECT count(*) n FROM ai_publish_queue').get().n,0);
  assert.deepEqual(f.sql.prepare("SELECT status FROM ai_proposals WHERE kind IN ('seo_guide','social_creative') ORDER BY id").all().map(x=>x.status),['awaiting_review','awaiting_review']);
  assert.equal(f.sql.prepare('SELECT auto_approve_low_risk FROM store_autopilot_settings').get().auto_approve_low_risk,1);
 };
 await runAgent(f.env,'ceo','manual');check();
 await runTeamRound({...f.env,MELI_OAUTH_ORIGIN:undefined},'manual');check();
 const pending=[];
 await worker.scheduled({}, {...f.env,AI_TEAM_SCHEDULED:'1',REVIEW_DEDUP_PREVIEW:'1'}, {waitUntil(p){pending.push(p);}});
 await Promise.all(pending);check();
 assert.ok(f.sql.prepare('SELECT checked FROM job_heartbeat WHERE id=1').get().checked);
 assert.equal(external.mock.callCount(),0);
 // Positive control: identical fixture really is eligible in explicit legacy production.
 await runAgent({...f.env,MELI_OAUTH_ORIGIN:production},'ceo','scheduled');
 assert.equal(f.sql.prepare('SELECT slug FROM seo_guides').get().slug,guide.slug);
 await runAgent({...f.env,MELI_OAUTH_ORIGIN:production},'ceo','scheduled');
 assert.equal(f.sql.prepare("SELECT status FROM ai_proposals WHERE id='maya'").get().status,'reviewed');
 assert.equal(f.sql.prepare('SELECT status FROM ai_publish_queue').get().status,'held');
 assert.equal(f.sql.prepare('SELECT status FROM marketing_campaigns').get().status,'planned');
});

test('C3 Preview autopilot switch is visibly locked from initial HTML, while Production retains legacy switch',async()=>{
 const {onRequestGet}=await import('../functions/admin/index.js');
 const protectedHtml=await onRequestGet({request:new Request(preview+'/admin')}).text();
 const legacyHtml=await onRequestGet({request:new Request(production+'/admin')}).text();
 assert.match(protectedHtml,/Automação prepara, nunca publica/);
 assert.match(protectedHtml,/name="auto_approve_low_risk" disabled><span class="form-check-label">Aprovação automática — bloqueada/);
 assert.match(legacyHtml,/name="auto_approve_low_risk"><span class="form-check-label">Aprovar baixo risco/);
 assert.doesNotMatch(legacyHtml,/Aprovação automática — bloqueada/);
});
