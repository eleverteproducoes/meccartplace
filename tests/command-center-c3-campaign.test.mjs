import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {campaignReviewPermits,campaignCreativeReviewPermits,reviewCampaignId} from '../lib/review-publication-choice.js';
import {appendHumanProposalReceipt} from '../lib/publication-human.js';
const actor='admin-session:'+'a'.repeat(64);
function fixture(){
 const sql=new DatabaseSync(':memory:');
 sql.exec('CREATE TABLE ai_proposals(id TEXT PRIMARY KEY,kind TEXT,created_at INTEGER,title TEXT,status TEXT,payload_json TEXT,votes_json TEXT,author_id TEXT)');
 class Stmt{constructor(q,a=[]){this.q=q;this.a=a}bind(...a){return new Stmt(this.q,a)}async first(){return sql.prepare(this.q).get(...this.a)??null}async all(){return {results:sql.prepare(this.q).all(...this.a)}}async run(){return {meta:{changes:Number(sql.prepare(this.q).run(...this.a).changes)}}}}
 const db={prepare:q=>new Stmt(q),async batch(items){sql.exec('BEGIN');try{const r=[];for(const i of items)r.push(await i.run());sql.exec('COMMIT');return r;}catch(e){sql.exec('ROLLBACK');throw e;}}};
 const add=row=>sql.prepare('INSERT INTO ai_proposals VALUES(?,?,?,?,?,?,?,?)').run(row.id,row.kind,row.created_at,row.title,row.status,row.payload_json,row.votes_json,row.author_id);
 async function approval(row){await db.batch(await appendHumanProposalReceipt(db,[db.prepare('UPDATE ai_proposals SET status=status WHERE id=?').bind(row.id)],row,actor,row.status));}
 return {db,sql,add,approval};
}
test('C3 agent-derived campaign and baseline creative require exact human receipts, not applied/reviewed flags',async()=>{
 const {db,sql,add,approval}=fixture();
 const caption='Conheça o produto. Publicidade de afiliado.';const productId='lattafa-asad';
 const editorial={id:'og-'+'a'.repeat(32),kind:'organic_editorial',created_at:1,title:'Editorial',status:'applied',payload_json:JSON.stringify({productId,caption}),votes_json:'{}',author_id:'publisher'};
 const id=await reviewCampaignId(editorial);add(editorial);
 const strict={requireHuman:true};
 assert.equal(await campaignReviewPermits(db,id,productId,caption,strict),false,'no migration');
 sql.exec(readFileSync('infra/006-publication-human-preview.sql','utf8'));
 assert.equal(await campaignReviewPermits(db,id,productId,caption,strict),false,'legacy applied');
 assert.equal(await campaignReviewPermits(db,id,productId,caption),true,'old production compatibility');
 for(const name of ['015-transaction-invariants-preview.sql','016-human-publication-receipt-immutability-preview.sql'])sql.exec(readFileSync('infra/'+name,'utf8'));
 await approval(editorial);
 assert.equal(await campaignReviewPermits(db,id,productId,caption,strict),true);
 assert.equal(await campaignReviewPermits(db,id,productId,'Outro texto',strict),false);
 sql.prepare('UPDATE ai_proposals SET votes_json=? WHERE id=?').run(JSON.stringify({new:true}),editorial.id);
 assert.equal(await campaignReviewPermits(db,id,productId,caption,strict),false,'even same caption cannot inherit changed material');
 const creative={id:'story-reel-'+id,kind:'social_creative',created_at:3,title:'Material',status:'reviewed',payload_json:JSON.stringify({productId,campaignId:id}),votes_json:'{}',author_id:'maya'};add(creative);
 assert.equal(await campaignCreativeReviewPermits(db,id,productId,strict),false,'legacy reviewed');
 await approval(creative);assert.equal(await campaignCreativeReviewPermits(db,id,productId,strict),true);
 sql.prepare("UPDATE ai_proposals SET title='Outra versão' WHERE id=?").run(creative.id);
 assert.equal(await campaignCreativeReviewPermits(db,id,productId,strict),false);
 assert.equal(await campaignReviewPermits(db,'c-'+'9'.repeat(24),productId,caption,strict),true,'manual campaign may receive independent admin action');
 sql.close();
});
