import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { ensureTeam } from '../lib/ai-team.js';
import { ensureMarketing } from '../lib/marketing.js';
import { ensureAffiliateReleaseLinks,saveReleaseLinkProof } from '../lib/affiliate-link-guard.js';
import { REVIEW_PREVIEW } from '../lib/review-dedupe.js';
import { PILOT_PRODUCT,PILOT_LISTING,PILOT_VARIANT,PILOT_TTL,manualPilotPrice,checkRedmiPilot,prepareRedmiPilot,redmiPilotStatus } from '../lib/redmi-manual-pilot.js';
import { onRequestGet,onRequestPost } from '../functions/admin/redmi-manual-pilot.js';
import { onRequestGet as page } from '../functions/admin/publicacao.js';
import { onRequest as auth } from '../functions/admin/_middleware.js';

function database(){
 const raw=new DatabaseSync(':memory:');
 raw.exec(readFileSync(new URL('../infra/001-foundation.sql',import.meta.url),'utf8'));
 class Statement{
  constructor(sql,args=[]){Object.assign(this,{sql,args});}
  bind(...args){return new Statement(this.sql,args);}
  async all(){return {results:raw.prepare(this.sql).all(...this.args)};}
  async first(){return raw.prepare(this.sql).get(...this.args)||null;}
  async run(){return {meta:{changes:Number(raw.prepare(this.sql).run(...this.args).changes)}};}
 }
 return {prepare:sql=>new Statement(sql),batch:items=>Promise.all(items.map(x=>/^\s*SELECT\b/i.test(x.sql)?x.all():x.run())),close:()=>raw.close()};
}
const prod='https://meccartplace.pages.dev';
const post=(body,origin=REVIEW_PREVIEW,target=REVIEW_PREVIEW)=>new Request(target+'/admin/redmi-manual-pilot',
 {method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify(body)});
test('Redmi: authenticated Preview UI only; cross-origin requests and false values are rejected',async()=>{
 const request=new Request(REVIEW_PREVIEW+'/admin/redmi-manual-pilot',{headers:{Accept:'application/json'}});
 const blocked=await auth({request,env:{ADMIN_PASSWORD:'test-only-strong-password-at-least-32'},next(){assert.fail('must authorize first');}});
 assert.equal(blocked.status,401);
 assert.equal((await onRequestGet({request:new Request(prod+'/admin/redmi-manual-pilot'),env:{}})).status,404);
 assert.equal((await onRequestPost({request:post({action:'prepare'},prod),env:{}})).status,403);
 assert.equal((await onRequestPost({request:post({action:'prepare'}),env:{}})).status,400);
 const previewPage=await (await page({request:new Request(REVIEW_PREVIEW+'/admin/publicacao?piloto=redmi')})).text();
 const prodPage=await (await page({request:new Request(prod+'/admin/publicacao?piloto=redmi')})).text();
 assert.match(previewPage,/redmi-manual-pilot/);
 assert.doesNotMatch(prodPage,/redmi-manual-pilot/);
 assert.equal(manualPilotPrice('129,90'),12990);
 for(const price of ['0,00','0,01','12.99','-12,00','R$ 12,00','12345,99','1,9'])assert.equal(manualPilotPrice(price),null);
});

test('Redmi: exact link, latest applied review and fresh manual observation gate a price-free copy only',async t=>{
 const d=database(),now=Date.now(),id='c-'+'d'.repeat(24),proposalId='og-'+'d'.repeat(32);
 const link='https://s.shopee.com.br/TestOnlyRedmi',caption='Redmi Buds 6 Play · editorial conferido';
 t.mock.method(globalThis,'fetch',()=>assert.fail('manual route must never call an external service'));
 try{
  await ensureMarketing(d);await ensureTeam(d);await ensureAffiliateReleaseLinks(d);
  await d.prepare(`INSERT INTO marketing_campaigns(id,name,channel,medium,status,date,caption,target,created,updated)
   VALUES (?,'Editorial Redmi','instagram','social','planned','2026-12-15',?,?,?,?)`).bind(id,caption,PILOT_PRODUCT,now,now).run();
  const add=d.prepare("INSERT INTO ai_proposals(id,created_at,kind,title,payload_json,author_id,status) VALUES (?,?,'organic_editorial','Editorial Redmi',?,'copywriter',?)");
  await add.bind(proposalId,now,JSON.stringify({productId:PILOT_PRODUCT,caption}),'applied').run();
  await d.prepare("INSERT INTO shopee_link_jobs VALUES (?,?,?,?,?,'manual',?,?)")
    .bind(id,PILOT_PRODUCT,PILOT_LISTING,'redmiPilotTest',link,now,now).run();
  assert.equal((await redmiPilotStatus(d,now)).state,'blocked');
  assert.equal(await saveReleaseLinkProof(d,{scope:'shopee',campaignId:id,productId:PILOT_PRODUCT,link,listing:PILOT_LISTING,confirmed:true},{now}),'saved');
  const {pilot}=await redmiPilotStatus(d,now);
  assert.equal(pilot.variant,'Redmi Buds 6 Play · Branco');
  const input={token:pilot.token,variant:PILOT_VARIANT,price:'129,90',confirmed:true};
  assert.equal((await checkRedmiPilot(d,{...input,variant:'Redmi Buds 6 Play · Preto'},now)).status,400);
  assert.equal((await checkRedmiPilot(d,{...input,confirmed:false},now)).status,400);
  const {data}=await checkRedmiPilot(d,input,now);
  assert.equal(data.state,'checked');assert.equal(data.receipt.price,12990);
  const prepare={token:pilot.token,receipt:data.receipt.id,approved:true,priceFreeMedia:true};
  assert.equal((await prepareRedmiPilot(d,{...prepare,approved:false},now)).status,400);
  assert.equal((await prepareRedmiPilot(d,{...prepare,receipt:'b'.repeat(64)},now)).status,409);
  const result=await prepareRedmiPilot(d,prepare,now+PILOT_TTL-1);
  assert.equal(result.status,200);
  assert.doesNotMatch(JSON.stringify(result.data),/129|R\$|preço|desconto|estoque/i);
  assert.match(result.data.instagram,/variante branca|versão branca/);
  assert.match(result.data.whatsapp,/selecione Branco/);
  assert.match(result.data.instagram,/afiliado/);
  assert.ok(result.data.whatsapp.endsWith('\n'+link));
  assert.equal(result.data.storyLink,link);
  assert.equal((await prepareRedmiPilot(d,prepare,now+PILOT_TTL)).status,409);
  assert.equal((await d.prepare('SELECT status FROM marketing_campaigns WHERE id=?').bind(id).first()).status,'planned');
  assert.equal(await d.prepare("SELECT 1 FROM sqlite_master WHERE name='review_live_checks'").first(),null);
  await d.prepare("UPDATE marketing_campaigns SET status='active' WHERE id=?").bind(id).run();
  assert.equal((await prepareRedmiPilot(d,prepare,now+1)).status,200);
  await d.prepare(`INSERT INTO marketing_campaigns(id,name,channel,medium,status,date,caption,target,created,updated)
   VALUES ('fixture-other','Outro','instagram','social','active','2026-12-15','','catalog',?,?)`).bind(now,now).run();
  assert.equal((await prepareRedmiPilot(d,prepare,now+1)).status,409);
  await d.prepare("UPDATE marketing_campaigns SET status='paused' WHERE id='fixture-other'").run();
  await d.prepare('UPDATE shopee_link_jobs SET short_url=? WHERE campaign_id=?').bind('https://s.shopee.com.br/Updated2',id).run();
  assert.equal((await prepareRedmiPilot(d,prepare,now+1)).status,409);
  await d.prepare('UPDATE shopee_link_jobs SET short_url=? WHERE campaign_id=?').bind(link,id).run();
  await add.bind('og-'+'e'.repeat(32),now+2,JSON.stringify({productId:PILOT_PRODUCT,caption:'Versão nova'}),'awaiting_review').run();
  assert.equal((await prepareRedmiPilot(d,prepare,now+2)).status,409);
 }finally{d.close();}
});
