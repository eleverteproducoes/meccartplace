import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {facebookMaterial,facebookOneClick} from '../lib/facebook-one-click.js';
import {facebookPermission,facebookFeedPublisher} from '../lib/instagram-inbox.js';
import {onRequestGet as publicationPermission} from '../functions/admin/facebook-publication-permission.js';
import {onRequestGet as directGet,onRequestPost as directPost} from '../functions/admin/instagram-one-click.js';
import {oneClick} from '../lib/instagram-one-click.js';
import {onRequestGet as social} from '../functions/admin/social-data.js';
import {LINK_GUARD_PREVIEW} from '../lib/affiliate-link-guard.js';
const id='og-test',version='a'.repeat(64);
const candidate={id,version,campaignId:'campaign-test',productId:'product',name:'Caneca',caption:'Use a Caneca da marca.',
 listing:'https://shopee.com.br/product/15/20',url:'https://s.shopee.com.br/test1'};
const options={id,version};
function fixture(){
 const sql=new DatabaseSync(':memory:');
 sql.exec('CREATE TABLE publication_review_receipts (campaign_id TEXT NOT NULL)');
 const db={prepare(q){let p=[];const op={bind(...args){p=args;return op;},
  async first(){return sql.prepare(q).get(...p);},async run(){return {meta:sql.prepare(q).run(...p)};}};return op;}};
 const env={TRAFFIC_DB:db},calls={sent:0};
 const fb={page:'1234',name:'Página da marca',async send(message,url){
  calls.sent++;assert.match(message,/Publicidade/);assert.equal(url,candidate.url);return '1234_9876';},
  async permalink(){return 'https://www.facebook.com/meccartplace/posts/9876';}};
 const deps={now:1000000000000,read:async()=>facebookMaterial(candidate),connection:async()=>fb};
 return {env,calls,deps,fb,sql};
}
test('Facebook: mesma peça conferida, novo canal e permissão separados',async()=>{
 const {env,calls,deps}=fixture();
 assert.equal(facebookMaterial({...candidate,caption:'Abra o link da bio'}),null);
 assert.equal(facebookMaterial({...candidate,url:'https://user@host.test/42'}),null);
 assert.equal((await facebookOneClick(env,options,{...deps,connection:async()=>null})).status,'connection');
 const first=await facebookOneClick(env,options,deps);
 assert.equal(first.status,'ready');assert.equal(calls.sent,0);
 assert.equal((await facebookOneClick(env,{...options,send:true,seen:'f'.repeat(64)},deps)).status,'changed');
 const request={...options,send:true,seen:first.fingerprint};
 const out=await Promise.all([facebookOneClick(env,request,deps),facebookOneClick(env,request,deps)]);
 assert.ok(out.some(x=>x.status==='published'&&x.media==='1234_9876'));
 assert.equal(calls.sent,1);
 assert.equal((await oneClick(env,options,{})).status,'blocked');
});
test('Uma confirmação incerta não reenvia e um registro manual anterior bloqueia',async()=>{
 const {env,calls,deps,fb,sql}=fixture();
 let ready=await facebookOneClick(env,options,deps);
 sql.prepare('INSERT INTO publication_review_receipts VALUES (?)').run(candidate.campaignId);
 const request={...options,send:true,seen:ready.fingerprint};
 assert.equal((await facebookOneClick(env,request,deps)).status,'manual');assert.equal(calls.sent,0);
 sql.exec('DELETE FROM publication_review_receipts');
 fb.send=async()=>{calls.sent++;throw Error('timeout');};
 assert.equal((await facebookOneClick(env,request,deps)).status,'uncertain');
 assert.equal((await facebookOneClick(env,request,deps)).status,'uncertain');assert.equal(calls.sent,1);
});
test('Mudança de Página logo antes do envio não publica',async()=>{
 const {env,calls,deps,fb}=fixture();
 const ready=await facebookOneClick(env,options,deps);
 let n=0;
 const result=await facebookOneClick(env,{...options,send:true,seen:ready.fingerprint},{
  ...deps,connection:async()=>++n===1?fb:{...fb,page:'3456'},
 });
 assert.equal(result.status,'changed');assert.equal(calls.sent,0);
});
test('Publicador e permissão Facebook desativados, sem usar credenciais existentes',async()=>{
 const forbidden=new Proxy({},{get(){throw Error('Não pode consultar tokens nem o D1');}});
 assert.deepEqual(await facebookPermission(forbidden),{state:'disabled',page:''});
 assert.equal(await facebookFeedPublisher(forbidden),null);
 const status=await publicationPermission({request:new Request(LINK_GUARD_PREVIEW+'/admin/facebook-publication-permission'),env:forbidden});
 assert.equal((await status.json()).state,'disabled');
 const get=await directGet({env:forbidden,request:new Request(LINK_GUARD_PREVIEW+'/admin/instagram-one-click?canal=facebook&id='+id+'&versao='+version)});
 assert.equal(get.status,409);
 const post=await directPost({env:forbidden,request:new Request(LINK_GUARD_PREVIEW+'/admin/instagram-one-click',{
  method:'POST',headers:{Origin:LINK_GUARD_PREVIEW,'Content-Type':'application/json'},body:JSON.stringify({action:'publish',channel:'facebook',id,version,seen:version})
 })});
 assert.equal(post.status,409);
});
test('OAuth Facebook bloqueia início e callback antigo sem solicitar escopo ou trocar token',async()=>{
 const env={TRAFFIC_DB:{},META_APP_ID:'test',META_APP_SECRET:'unused'};
 const path='/admin/social-data?action=start&publishing=facebook';
 const r=await social({env,request:new Request(LINK_GUARD_PREVIEW+path)});
 assert.equal(r.status,303);
 assert.equal(new URL(r.headers.get('Location')).origin,LINK_GUARD_PREVIEW);
 assert.match(r.headers.get('Location'),/facebook=disabled/);
 assert.equal(r.headers.get('Set-Cookie'),null);
 assert.equal((await social({env,request:new Request('https://meccartplace.pages.dev'+path)})).status,404);
 const orig=globalThis.fetch;
 try{
  globalThis.fetch=async()=>{throw Error('Não deve acessar Meta');};
  const state='fbpub-legacy';
  const callback=await social({env,request:new Request(LINK_GUARD_PREVIEW+'/admin/social-data?action=callback&state='+state+'&code=old',{headers:{Cookie:'mc_social_state='+state}})});
  assert.equal(callback.status,303);
  assert.match(callback.headers.get('Location'),/facebook=disabled/);
 }finally{globalThis.fetch=orig;}
});
test('OAuth Instagram preserva escopos de leitura e autorização separada de publicação',async()=>{
 const env={TRAFFIC_DB:{},META_APP_ID:'test',META_APP_SECRET:'unused'};
 for(const mode of ['', '&publishing=1']){
  const r=await social({env,request:new Request(LINK_GUARD_PREVIEW+'/admin/social-data?action=start'+mode)});
  assert.equal(r.status,302);
  const scope=new URL(r.headers.get('Location')).searchParams.get('scope').split(',');
  assert.deepEqual(scope,['pages_show_list','pages_read_engagement','instagram_basic','instagram_manage_comments',...(mode?['instagram_content_publish']:[])]);
 }
});

test('Produção deixa apenas a conexão/consulta Instagram e bloqueia o callback Facebook antigo',async()=>{
 const env={TRAFFIC_DB:{},META_APP_ID:'test',META_APP_SECRET:'unused'};
 const origin='https://meccartplace.pages.dev',state='fbpub-legacy';
 const original=globalThis.fetch;
 let fetched=0;
 try{
  globalThis.fetch=async()=>{fetched++;throw Error('Não pode acessar Meta durante bloqueio');};
  const callback=await social({env,request:new Request(origin+'/admin/social-data?action=callback&state='+state+'&code=old',{headers:{Cookie:'mc_social_state='+state}})});
  assert.equal(callback.status,404);
  const start=await social({env,request:new Request(origin+'/admin/social-data?action=start')});
  assert.equal(start.status,302);
  assert.deepEqual(new URL(start.headers.get('Location')).searchParams.get('scope').split(','),['pages_show_list','pages_read_engagement','instagram_basic','instagram_manage_comments']);
  assert.equal((await social({env,request:new Request(origin+'/admin/social-data?action=start&publishing=1')})).status,404);
  assert.equal(fetched,0);
 }finally{globalThis.fetch=original;}
});
