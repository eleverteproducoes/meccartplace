import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {timingSafeEqual} from 'node:crypto';
import {onRequest as auth} from '../functions/admin/_middleware.js';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import { oneClick as rawOneClick,sameBio } from '../lib/instagram-one-click.js';
import { onRequestPost } from '../functions/admin/instagram-one-click.js';
import { LINK_GUARD_PREVIEW } from '../lib/affiliate-link-guard.js';
if(!crypto.subtle.timingSafeEqual)Object.defineProperty(crypto.subtle,'timingSafeEqual',{configurable:true,value:(a,b)=>timingSafeEqual(Buffer.from(a),Buffer.from(b))});
async function oneClick(env,options,deps){
 if(!options.send)return rawOneClick(env,options,deps);
 const authEnv={...env,ADMIN_PASSWORD:'fixture-instagram-human-session-123'};
 const login=await auth({request:new Request(LINK_GUARD_PREVIEW+'/admin/login',{method:'POST',headers:{Origin:LINK_GUARD_PREVIEW},body:new URLSearchParams({password:authEnv.ADMIN_PASSWORD})}),env:authEnv,data:{},next(){throw Error('login')}});
 assert.equal(login.status,303);
 const request=new Request(LINK_GUARD_PREVIEW+'/admin/instagram-one-click',{method:'POST',headers:{Cookie:login.headers.get('Set-Cookie').split(';')[0],Origin:LINK_GUARD_PREVIEW,'Content-Type':'application/json'},body:'{}'});
 const data={};let result;
 await auth({request,env:authEnv,data,next:async()=>{result=await rawOneClick(authEnv,{...options,data,request},deps);return Response.json({});}});
 return result;
}
const id='og-test',version='a'.repeat(64);
const packet={id,version,campaign:'campaign-test',productId:'product',caption:'Publicidade · Caneca da marca.\n\nNo nosso perfil, toque no link da bio e procure por “Caneca”.',
 listing:'https://shopee.com.br/product/15/20',affiliate:'https://s.shopee.com.br/test1'};
function fixture({migration=true}={}){
 const sql=new DatabaseSync(':memory:');
 sql.exec('CREATE TABLE publication_review_receipts (campaign_id TEXT NOT NULL)');
 if(migration){sql.exec(readFileSync('infra/006-publication-human-preview.sql','utf8'));sql.exec(readFileSync('infra/012-publication-action-receipts-preview.sql','utf8'));sql.exec(readFileSync('infra/015-transaction-invariants-preview.sql','utf8'));sql.exec(readFileSync('infra/016-human-publication-receipt-immutability-preview.sql','utf8'));}
 const db={prepare(q){let p=[];const op={bind(...args){p=args;return op;},
  async first(){return sql.prepare(q).get(...p);},async all(){return {results:sql.prepare(q).all(...p)};},async run(){return {meta:sql.prepare(q).run(...p)};}};return op;},async batch(rows){sql.exec('BEGIN');try{const out=[];for(const r of rows)out.push(await r.run());sql.exec('COMMIT');return out;}catch(e){sql.exec('ROLLBACK');throw e;}}};
 const env={TRAFFIC_DB:db},calls={prepare:0,send:0,art:0,bio:0};
 const publisher={website:packet.affiliate,async prepare(image,caption){
  calls.prepare++;assert.match(image,/instagram-card-v1\.jpg\?v=[a-f0-9]{64}$/);assert.match(caption,/Confira o anúncio no link da bio\./);return '12345';},
  async send(c){calls.send++;assert.equal(c,'12345');return '67890';},
  async permalink(){return 'https://www.instagram.com/p/TEST/';}};
 const deps={now:1000000000000,read:async(id_,v)=>id_===id&&v===version?packet:null,
  connection:async()=>publisher,art:async()=>{calls.art++;return true;},bio:async()=>{calls.bio++;return 'direct';}};
 return {sql,env,calls,deps,publisher};
}
test('A confirmação genuína da Meta é separada da prévia e o mesmo clique não duplica',async()=>{
 const {env,calls,deps,sql}=fixture();
 const first=await oneClick(env,{id,version},deps);
 assert.equal(first.status,'ready');assert.equal(calls.prepare,0);assert.equal(calls.send,0);
 assert.equal((await oneClick(env,{id,version,seen:'f'.repeat(64),send:true},deps)).status,'changed');
 const opts={id,version,seen:first.fingerprint,send:true};
 assert.equal((await rawOneClick(env,{...opts,actor:'admin-session:'+'a'.repeat(64)},deps)).status,'blocked');
 assert.equal(calls.send,0);
 const attempts=await Promise.all([oneClick(env,opts,deps),oneClick(env,opts,deps)]);
 assert.ok(attempts.some(x=>x.status==='published'&&x.media==='67890'));
 assert.equal(calls.prepare,1);assert.equal(calls.send,1);
 const receipt=sql.prepare('SELECT * FROM publication_action_receipts').get();assert.match(receipt.actor,/^admin-session:[a-f0-9]{64}$/);assert.equal(receipt.version,version);assert.equal(receipt.affiliate_url,packet.affiliate);assert.equal(receipt.channel,'instagram');assert.equal(receipt.listing,packet.listing);assert.equal(receipt.recorded_at,sql.prepare('SELECT started_at FROM instagram_feed_attempts').get().started_at);
 assert.equal((await oneClick(env,{id,version,seen:'f'.repeat(64),send:true},deps)).status,'changed');
 assert.equal(calls.prepare,1);assert.equal(calls.send,1);
 assert.equal((await oneClick(env,{id,version},deps)).permalink,'https://www.instagram.com/p/TEST/');
});
test('Sem link público na bio ou com envio manual prévio não há pedido de publicação',async()=>{
 const {env,calls,deps,sql}=fixture();
 assert.equal((await oneClick(env,{id,version},{...deps,bio:async()=>''})).status,'bio');
 sql.prepare('INSERT INTO publication_review_receipts VALUES (?)').run(packet.campaign);
 assert.equal((await oneClick(env,{id,version},deps)).status,'manual');
 assert.equal(calls.prepare,0);assert.equal(calls.send,0);
 assert.equal(sameBio('https://feature-control-theme.meccartplace.pages.dev/links','https://meccartplace.pages.dev/links'),false);
});
test('Mudança da revisão depois de iniciar a imagem interrompe o envio',async()=>{
 const {env,calls,deps}=fixture();
 const first=await oneClick(env,{id,version},deps);
 const second=await oneClick(env,{id,version,seen:first.fingerprint,send:true},{...deps,
  read:async()=>calls.prepare===0?packet:{...packet,caption:'Mudou'}});
 assert.equal(second.status,'changed');assert.equal(calls.prepare,1);assert.equal(calls.send,0);
});
test('Resultado remoto incerto trava reenvios; outras origens não publicam',async()=>{
 const {env,calls,deps,publisher}=fixture();
 publisher.send=async()=>{calls.send++;throw Error('timeout');};
 const first=await oneClick(env,{id,version},deps);
 const opts={id,version,seen:first.fingerprint,send:true};
 assert.equal((await oneClick(env,opts,deps)).status,'uncertain');
 assert.equal((await oneClick(env,opts,deps)).status,'uncertain');
 assert.equal(calls.send,1);
 const wrong=await onRequestPost({request:new Request(LINK_GUARD_PREVIEW+'/admin/instagram-one-click',{method:'POST',headers:{Origin:'https://example.org','Content-Type':'application/json'}}),env});
 assert.equal(wrong.status,403);
 const prod=await onRequestPost({request:new Request('https://meccartplace.pages.dev/admin/instagram-one-click',{method:'POST'}),env});
 assert.equal(prod.status,404);
});

test('C4 attempt receipt or final persistence failure never causes duplicate external requests',async()=>{
 const {env,sql,calls,deps}=fixture();
 const first=await oneClick(env,{id,version},deps);
 const opts={id,version,seen:first.fingerprint,send:true};
 sql.exec("CREATE TRIGGER fail_attempt_audit BEFORE INSERT ON publication_action_receipts BEGIN SELECT RAISE(ABORT,'fixture'); END");
 await assert.rejects(()=>oneClick(env,opts,deps),/fixture/);
 assert.equal(calls.prepare,0);assert.equal(calls.send,0);
 assert.equal(sql.prepare('SELECT COUNT(*) n FROM instagram_feed_attempts').get().n,0);
 sql.exec('DROP TRIGGER fail_attempt_audit');
 sql.exec("CREATE TRIGGER ignore_attempt_audit BEFORE INSERT ON publication_action_receipts BEGIN SELECT RAISE(IGNORE); END");
 await assert.rejects(()=>oneClick(env,opts,deps),/CHECK constraint failed/);
 assert.equal(calls.prepare,0);assert.equal(calls.send,0);
 for(const table of ['instagram_feed_attempts','publication_action_receipts','transaction_mutation_counts'])assert.equal(sql.prepare('SELECT COUNT(*) n FROM '+table).get().n,0);
 sql.exec('DROP TRIGGER ignore_attempt_audit');
 sql.exec("CREATE TRIGGER ignore_attempt_claim BEFORE INSERT ON instagram_feed_attempts BEGIN SELECT RAISE(IGNORE); END");
 assert.equal((await oneClick(env,opts,deps)).status,'blocked');
 assert.equal(calls.prepare,0);assert.equal(calls.send,0);
 for(const table of ['instagram_feed_attempts','publication_action_receipts','transaction_mutation_counts'])assert.equal(sql.prepare('SELECT COUNT(*) n FROM '+table).get().n,0);
 sql.exec('DROP TRIGGER ignore_attempt_claim');
 sql.exec("CREATE TRIGGER fail_final BEFORE UPDATE ON instagram_feed_attempts WHEN NEW.state='published' BEGIN SELECT RAISE(ABORT,'fixture'); END");
 assert.equal((await oneClick(env,opts,deps)).status,'uncertain');
 assert.equal(calls.send,1);
 assert.equal((await oneClick(env,opts,deps)).status,'uncertain');
 assert.equal(calls.send,1);
 assert.equal(sql.prepare('SELECT state FROM instagram_feed_attempts').get().state,'sending');
 assert.equal(sql.prepare('SELECT COUNT(*) n FROM publication_action_receipts').get().n,1);
});
test('C4 missing migration refuses new send before preparing Meta',async()=>{
 const {env,calls,deps}=fixture({migration:false});
 const p=await oneClick(env,{id,version},deps);assert.equal(p.status,'ready');
 const result=await oneClick(env,{id,version,seen:p.fingerprint,send:true},deps);assert.equal(result.status,'blocked');
 assert.equal(calls.prepare,0);assert.equal(calls.send,0);
});

test('C4.1 absent assertion schema or compromised sentinel prevents new Instagram claim and provider preparation',async()=>{
 const {env,calls,deps,sql}=fixture();
 const p=await oneClick(env,{id,version},deps);assert.equal(p.status,'ready');
 const options={id,version,seen:p.fingerprint,send:true};
 sql.exec("CREATE TRIGGER suppress_assertion BEFORE INSERT ON transaction_invariants BEGIN SELECT RAISE(IGNORE); END");
 assert.equal((await oneClick(env,options,deps)).status,'blocked');
 assert.equal(calls.prepare,0);assert.equal(calls.send,0);
 assert.equal(sql.prepare("SELECT COUNT(*) n FROM publication_action_receipts").get().n,0);
 sql.exec('DROP TRIGGER suppress_assertion; DROP TABLE transaction_invariants;');
 assert.equal((await oneClick(env,options,deps)).status,'blocked');
 assert.equal(calls.prepare,0);assert.equal(calls.send,0);
 assert.equal(sql.prepare("SELECT COUNT(*) n FROM instagram_feed_attempts").get().n,0);
});
test('C4.1 missing transaction marker after preflight rolls back the claim without any provider call',async()=>{
 const {env,calls,deps,sql}=fixture();
 const first=await oneClick(env,{id,version},deps);
 const original=env.TRAFFIC_DB.batch.bind(env.TRAFFIC_DB);
 let injected=false;
 env.TRAFFIC_DB.batch=async rows=>{
  if(!injected){injected=true;sql.exec('CREATE TRIGGER fixture_marker_ignore BEFORE INSERT ON transaction_mutation_counts BEGIN SELECT RAISE(IGNORE); END');}
  return original(rows);
 };
 await assert.rejects(()=>oneClick(env,{id,version,seen:first.fingerprint,send:true},deps),/CHECK constraint failed/);
 assert.equal(injected,true);assert.equal(calls.prepare,0);assert.equal(calls.send,0);
 for(const table of ['instagram_feed_attempts','publication_action_receipts','transaction_mutation_counts'])assert.equal(sql.prepare('SELECT COUNT(*) n FROM '+table).get().n,0);
});
