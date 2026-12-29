import {requireTransactionInvariants,transactionInvariantStatement} from './transaction-invariants.js';
import {humanDecisionActorFor} from '../functions/admin/_middleware.js';
import {PREVIEW_ORIGIN} from './human-publication-policy.js';
const paths={manual_review:'/admin/review-publication',manual_studio:'/admin/publication-handoff',instagram_attempt:'/admin/instagram-one-click'};
export async function requirePublicationActionSchema(db){
 try{await db.prepare('SELECT action,subject_id,version,campaign_id,fingerprint,actor,recorded_at,channel,caption,affiliate_url,listing FROM publication_action_receipts LIMIT 0').all();
 const installed=await db.prepare("SELECT COUNT(*) n FROM sqlite_master WHERE type='trigger' AND name IN ('publication_action_receipts_no_update_v1','publication_action_receipts_no_delete_v1','publication_action_receipts_no_replace_v1')").first();if(installed?.n!==3)throw Error('Incomplete schema');}
 catch{throw Error('PUBLICATION_ACTION_SCHEMA_REQUIRED');}
}
export function publicationActionActor(db,action,data,request){
 if(!request||request.method!=='POST')return null;
 const url=new URL(request.url);
 if(url.origin!==PREVIEW_ORIGIN||url.pathname!==paths[action])return null;
 return humanDecisionActorFor(data,request,db);
}
export async function actionFingerprint(action,{id,version,campaign,channel,caption,url,listing='',providerFingerprint=''}){
 const bytes=new TextEncoder().encode(JSON.stringify([action,id,String(version),campaign,channel,caption,url,listing,providerFingerprint]));
 return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
}
export async function publicationActionStatement(db,action,packet,{data,request,now,when={sql:'changes()=1',args:[]}}){
 await requirePublicationActionSchema(db);
 await requireTransactionInvariants(db);
 const actor=publicationActionActor(db,action,data,request);
 if(!actor)throw Error('PUBLICATION_ACTION_ACTOR_REQUIRED');
 const {id,version,campaign,channel,caption,url,listing=''}=packet;
 const fingerprint=await actionFingerprint(action,packet);
 return db.prepare(`INSERT INTO publication_action_receipts(action,subject_id,version,campaign_id,fingerprint,actor,recorded_at,channel,caption,affiliate_url,listing)
 SELECT ?,?,?,?,?,?,?,?,?,?,? WHERE ${when.sql}`).bind(action,id,String(version),campaign,fingerprint,actor,now,channel,caption,url,listing,...when.args);
}
export async function exactPublicationAction(db,action,packet){
 await requirePublicationActionSchema(db);
 const fingerprint=await actionFingerprint(action,packet);
 return await db.prepare('SELECT actor,recorded_at FROM publication_action_receipts WHERE action=? AND subject_id=? AND version=? AND fingerprint=? AND campaign_id=? AND channel=? AND caption=? AND affiliate_url=? AND listing=?')
 .bind(action,packet.id,String(packet.version),fingerprint,packet.campaign,packet.channel,packet.caption,packet.url,packet.listing||'').first();
}

// Require the exact durable audit row, not merely a previous row with the
// same proposal ID. The actor is always the current opaque middleware grant.
export async function publicationActionReceiptGuard(db,action,packet,{data,request,now}){
 const actor=publicationActionActor(db,action,data,request);
 if(!actor)throw Error('PUBLICATION_ACTION_ACTOR_REQUIRED');
 const fingerprint=await actionFingerprint(action,packet);
 return {sql:"EXISTS(SELECT 1 FROM publication_action_receipts WHERE action=? AND subject_id=? AND version=? AND campaign_id=? AND fingerprint=? AND actor=? AND recorded_at=? AND channel=? AND caption=? AND affiliate_url=? AND listing=?)",args:[action,packet.id,String(packet.version),packet.campaign,fingerprint,actor,now,packet.channel,packet.caption,packet.url,packet.listing||'']};
}
// Fail the *same* D1 batch even when a downstream trigger silently ignores
// an audit/timeline write. Never turn a genuine no-op CAS or replay into a
// new action. 'materialized' is the exact state/claim created by this batch.
export async function publicationActionInvariant(db,action,packet,auth,operationId,materialized,associated={sql:'1=1',args:[]}){
 const receipt=await publicationActionReceiptGuard(db,action,packet,auth);
 return transactionInvariantStatement(db,{sql:`NOT EXISTS(SELECT 1 FROM transaction_mutation_counts WHERE operation_id=? AND affected IN (0,1)) OR ((${materialized.sql}) AND (NOT (${receipt.sql}) OR NOT (${associated.sql})))`,args:[operationId,...materialized.args,...receipt.args,...associated.args]});
}
