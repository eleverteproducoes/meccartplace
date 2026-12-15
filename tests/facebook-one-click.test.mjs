import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {facebookMaterial,facebookOneClick} from '../lib/facebook-one-click.js';
import {facebookPublishingPage} from '../lib/instagram-inbox.js';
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
test('Página exige escopo, tarefa e um único perfil vinculado à marca',async()=>{
 const permissions=['pages_show_list','pages_read_engagement','pages_manage_posts'].map(permission=>({permission,status:'granted'}));
 const page={id:'1234',name:'Página da marca',access_token:'test',tasks:['CREATE_CONTENT'],instagram_business_account:{username:'meccartplace'}};
 const check=(data,grants=permissions)=>facebookPublishingPage('test',{read:async path=>({data:path==='me/permissions'?grants:data})});
 assert.equal((await check([page])).state,'approved');
 assert.equal((await check([page],permissions.slice(0,2))).state,'missing-scope');
 assert.equal((await check([{...page,tasks:['ANALYZE']}])).state,'no-task');
 assert.equal((await check([page,{...page,id:'2345'}])).state,'missing-profile');
 assert.equal((await check([{...page,instagram_business_account:{username:'another'}}])).state,'missing-profile');
});
test('OAuth Facebook solicita pages_manage_posts só no Preview, em estado distinto',async()=>{
 const env={TRAFFIC_DB:{},META_APP_ID:'test',META_APP_SECRET:'unused'};
 const path='/admin/social-data?action=start&publishing=facebook';
 const r=await social({env,request:new Request(LINK_GUARD_PREVIEW+path)});
 assert.equal(r.status,302);
 const url=new URL(r.headers.get('Location'));
 assert.equal(url.origin,'https://www.facebook.com');
 assert.ok(url.searchParams.get('scope').split(',').includes('pages_manage_posts'));
 assert.ok(!url.searchParams.get('scope').split(',').includes('instagram_content_publish'));
 assert.match(r.headers.get('Set-Cookie'),/fbpub-/);
 assert.equal((await social({env,request:new Request('https://meccartplace.pages.dev'+path)})).status,404);
});
