import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import { oneClick,sameBio } from '../lib/instagram-one-click.js';
import { onRequestPost } from '../functions/admin/instagram-one-click.js';
import { LINK_GUARD_PREVIEW } from '../lib/affiliate-link-guard.js';
const id='og-test',version='a'.repeat(64);
const packet={id,version,campaign:'campaign-test',productId:'product',caption:'Publicidade · Caneca da marca.\n\nNo nosso perfil, toque no link da bio e procure por “Caneca”.',
 listing:'https://shopee.com.br/product/15/20',affiliate:'https://s.shopee.com.br/test1'};
function fixture(){
 const sql=new DatabaseSync(':memory:');
 sql.exec('CREATE TABLE publication_review_receipts (campaign_id TEXT NOT NULL)');
 const db={prepare(q){let p=[];const op={bind(...args){p=args;return op;},
  async first(){return sql.prepare(q).get(...p);},async run(){return {meta:sql.prepare(q).run(...p)};}};return op;}};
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
 const {env,calls,deps}=fixture();
 const first=await oneClick(env,{id,version},deps);
 assert.equal(first.status,'ready');assert.equal(calls.prepare,0);assert.equal(calls.send,0);
 assert.equal((await oneClick(env,{id,version,seen:'f'.repeat(64),send:true},deps)).status,'changed');
 const opts={id,version,seen:first.fingerprint,send:true};
 const attempts=await Promise.all([oneClick(env,opts,deps),oneClick(env,opts,deps)]);
 assert.ok(attempts.some(x=>x.status==='published'&&x.media==='67890'));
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
