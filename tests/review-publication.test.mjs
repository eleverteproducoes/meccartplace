import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { ensureMarketing } from '../lib/marketing.js';
import { confirmReleaseLink, guardedCampaign, LINK_GUARD_PREVIEW } from '../lib/affiliate-link-guard.js';
import { choosePublicationRows, reviewCampaignId } from '../lib/review-publication-choice.js';
import { prepareReviewPublication, readReviewPublications } from '../lib/review-publication.js';
import { onRequestPost } from '../functions/admin/review-publication.js';
import { onRequestGet as sala } from '../functions/admin/publicacao.js';

const now=Date.now();
const product={id:'lattafa-asad',name:'Asad 100 ml',category:'Perfumes',description:'Lattafa Asad original EDP',visible:true,link:'https://meli.la/TestAsad123'};
const caption='Publicidade | Podemos receber comissão pelo link de afiliado.';
const name='Editorial Asad';
const make=(n,status='applied')=>({id:'og-'+n.repeat(32),kind:'organic_editorial',created_at:n==='a'?1:2,title:name,status,
 payload_json:JSON.stringify({productId:product.id,caption,source:n})});
const old=make('a'),fresh=make('b','awaiting_review');
async function fixture(){
 const sql=new DatabaseSync(':memory:');
 const db={prepare(q){let p=[];const o={bind(...params){p=params;return o;},
  async run(){return {meta:{changes:Number(sql.prepare(q).run(...p).changes)}};},async first(){return sql.prepare(q).get(...p);},
  async all(){return /^\s*(SELECT|WITH)\b/i.test(q)?{results:sql.prepare(q).all(...p)}:o.run();}};return o;},
  async batch(stmts){const result=[];for(const s of stmts)result.push(await s.all());return result;}};
 sql.exec(`CREATE TABLE site_versions (revision INTEGER PRIMARY KEY,content TEXT);
   CREATE TABLE ai_proposals(id TEXT PRIMARY KEY,kind,created_at,title,status,payload_json);
   CREATE TABLE ai_creatives(id TEXT PRIMARY KEY,title TEXT,status TEXT,updated_at INTEGER,product_id TEXT,campaign_id TEXT,
    format TEXT,story_headline TEXT,story_cta TEXT,caption TEXT,image_url TEXT,price_label TEXT,reel_script_json TEXT)`);
 sql.prepare('INSERT INTO site_versions VALUES (?,?)').run(1,JSON.stringify({fields:{},products:[product]}));
 await ensureMarketing(db);
 const add=async(r,create=false)=>{
  sql.prepare('INSERT INTO ai_proposals VALUES (?,?,?,?,?,?)').run(r.id,r.kind,r.created_at,r.title,r.status,r.payload_json);
  if(create){const id=await reviewCampaignId(r);
   sql.prepare('INSERT INTO marketing_campaigns VALUES (?,?,?,?,?,?,?,?,?,?,?)')
    .run(id,r.title,'instagram','social','planned','2026-12-14',caption,product.id,now,now,1);}
 };
 return {db,sql,add};
}
const confirm=(db,at=now)=>confirmReleaseLink(db,{scope:'catalog',productId:product.id,link:product.link,confirmed:true,
 listing:'https://produto.mercadolivre.com.br/MLB-123456789-asad'},{now:at});
test('Sala follows the current reviewed version, checks the link, and keeps earlier manual history',async()=>{
 const {db,sql,add}=await fixture();
 await add(old,true);
 let {items}=await readReviewPublications(db,now);
 assert.equal(items[0].state,'hold');
 assert.equal(await prepareReviewPublication(db,old.id,items[0].version,{now}),null);
 assert.equal(await confirm(db),true);
 ({items}=await readReviewPublications(db,now));
 assert.equal(items[0].state,'ready');
 const v1=items[0].version;
 assert.deepEqual(await prepareReviewPublication(db,old.id,v1,{now}),{caption,url:product.link,channel:'instagram'});
 assert.deepEqual(await prepareReviewPublication(db,old.id,v1,{now,record:true}),{ok:true});
 assert.deepEqual(await prepareReviewPublication(db,old.id,v1,{now,record:true}),{ok:true});
 assert.equal(sql.prepare('SELECT COUNT(*) AS n FROM publication_review_receipts').get().n,1);
 assert.equal(sql.prepare('SELECT status FROM marketing_campaigns').get().status,'planned');
 await add(fresh,true);
 assert.equal(await prepareReviewPublication(db,old.id,v1,{now}),null);
 assert.equal(await guardedCampaign(db,LINK_GUARD_PREVIEW,await reviewCampaignId(old)),null);
 ({items}=await readReviewPublications(db,now));
 assert.deepEqual(items.map(x=>x.state),['review','recorded']);
 sql.prepare("UPDATE ai_proposals SET status='rejected' WHERE id=?").run(fresh.id);
 ({items}=await readReviewPublications(db,now));
 assert.deepEqual(items.map(x=>x.state),['closed','recorded']);
 assert.equal(await prepareReviewPublication(db,old.id,v1,{now}),null);
});
test('a different caption or a fingerprint from before approval cannot be released',async()=>{
 const {db,sql,add}=await fixture();
 await add(fresh,true);
 await confirm(db);
 const v1=(await readReviewPublications(db,now)).items[0].version;
 sql.prepare("UPDATE ai_proposals SET status='applied' WHERE id=?").run(fresh.id);
 assert.equal(await prepareReviewPublication(db,fresh.id,v1,{now}),null);
 const v2=(await readReviewPublications(db,now)).items[0].version;
 assert.ok(await prepareReviewPublication(db,fresh.id,v2,{now}));
 sql.exec("UPDATE marketing_campaigns SET caption='Texto não aprovado'");
 assert.equal(await prepareReviewPublication(db,fresh.id,v2,{now}),null);
 assert.equal(await guardedCampaign(db,LINK_GUARD_PREVIEW,await reviewCampaignId(fresh)),null);
});
test('duplicate already decided is not surfaced as a new version; experiments keep their own review',()=>{
 const a={...old,exact_key:'X'},b={...fresh,exact_key:'X'};
 assert.deepEqual(choosePublicationRows([a,b]).map(r=>r.id),[a.id]);
 const id='c-'+'a'.repeat(24),base={kind:'social_creative',status:'reviewed',title:'Story',created_at:3,
  payload_json:JSON.stringify({productId:product.id,campaignId:id})};
 assert.equal(choosePublicationRows([{...base,id:'story-reel-'+id},{...base,id:'story-reel-'+id+'-'+'a'.repeat(36)}]).length,2);
});
test('new linked offer campaigns have deterministic IDs and Preview keeps origin protections',async()=>{
 const offer={id:'ig-draft-2026-12-14-lattafa-asad',kind:'campaign_draft',payload_json:JSON.stringify({productId:product.id,day:'2026-12-14'})};
 assert.match(await reviewCampaignId(offer),/^c-[a-f0-9]{24}$/);
 assert.equal(await reviewCampaignId(offer),await reviewCampaignId({...offer}));
 const prod='https://meccartplace.pages.dev';
 assert.doesNotMatch(await sala({request:new Request(prod+'/admin/publicacao')}).text(),/id="decisoes-publicacao"/);
 assert.match(await sala({request:new Request(LINK_GUARD_PREVIEW+'/admin/publicacao')}).text(),/id="decisoes-publicacao"/);
 const bad=new Request(LINK_GUARD_PREVIEW+'/admin/review-publication',{method:'POST',headers:{Origin:prod}});
 assert.equal((await onRequestPost({request:bad})).status,403);
});
