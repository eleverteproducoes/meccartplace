import {requireTransactionInvariants,transactionInvariantStatement,captureMutationCount,changedCountSQL,clearMutationCount} from './transaction-invariants.js';
// Exact human decisions. The actor is obtained by an authorized route from the
// request-bound opaque middleware grant; never copy a body.actor here.
const validActor=a=>typeof a==='string'&&/^admin-session:[a-f0-9]{64}$/.test(a);
const proposalFields=['id','kind','created_at','title','payload_json','votes_json','author_id'];
const creativeFields=['id','created_at','updated_at','requester_id','product_id','campaign_id','format','title','price_label','price_verified_at','story_headline','story_cta','reel_script_json','caption','image_url','hypothesis'];
const fieldsFor=kind=>kind==='proposal'?proposalFields:creativeFields;
const material=(kind,row)=>JSON.stringify(fieldsFor(kind).map(k=>row[k]??null));
export async function publicationHumanFingerprint(kind,row){return hash(material(kind,row));}
const hash=async text=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text))),b=>b.toString(16).padStart(2,'0')).join('');
export async function requireHumanPublicationSchema(db){
 if(!db)throw Error('HUMAN_PUBLICATION_SCHEMA_REQUIRED');
 try{const schema=await db.prepare("SELECT COUNT(*) n FROM sqlite_master WHERE type='trigger' AND tbl_name='human_publication_receipts' AND name IN ('human_publication_receipt_no_update_v1','human_publication_receipt_no_delete_v1','human_publication_receipt_no_replace_v1')").first();if(schema?.n!==3)throw Error('missing');await db.prepare('SELECT kind,subject_id,fingerprint,actor,approved_at,material FROM human_publication_receipts LIMIT 0').all();}
 catch{throw Error('HUMAN_PUBLICATION_SCHEMA_REQUIRED');}
}
async function append(db,statements,kind,row,actor,status,{after=[],requireAfterChanges=null,primaryMutationId=null,afterGuard=null}={}){
 await requireHumanPublicationSchema(db);
 await requireTransactionInvariants(db);
 if(!validActor(actor))throw Error('HUMAN_PUBLICATION_ACTOR_REQUIRED');
 const table=kind==='proposal'?'ai_proposals':'ai_creatives',fields=fieldsFor(kind),states=Array.isArray(status)?status:[status],snapshot=material(kind,row),fingerprint=await hash(snapshot);
 const mutationId=crypto.randomUUID(),changed=changedCountSQL(mutationId),approvedAt=Date.now();
 const values=[kind,row.id,fingerprint,actor,approvedAt,snapshot];
 const primary=primaryMutationId?changedCountSQL(primaryMutationId):null;
 return [...statements,captureMutationCount(db,mutationId),
   db.prepare(`INSERT INTO human_publication_receipts(kind,subject_id,fingerprint,actor,approved_at,material)
    SELECT ?,?,?,?,?,? WHERE ${changed.sql}=1 AND EXISTS (SELECT 1 FROM ${table} WHERE ${fields.map(k=>k+' IS ?').join(' AND ')} AND status IN (${states.map(()=>'?').join(',')}))`)
    .bind(...values,...changed.args,...fields.map(k=>row[k]??null),...states),
   ...after,
   transactionInvariantStatement(db,{
    sql:`NOT EXISTS(SELECT 1 FROM transaction_mutation_counts WHERE operation_id=?)
    ${primary?`OR NOT EXISTS(SELECT 1 FROM transaction_mutation_counts WHERE operation_id=?) OR ${primary.sql}<>1 AND ${primary.sql}<>0 OR ${primary.sql}<>${changed.sql}`:''}
    OR (${changed.sql}>0 AND (${changed.sql}<>1 OR NOT EXISTS(SELECT 1 FROM human_publication_receipts
      WHERE kind=? AND subject_id=? AND fingerprint=? AND actor=? AND approved_at=? AND material=?)
      ${requireAfterChanges===null?'':' OR changes()<>?'}${afterGuard?' OR NOT ('+afterGuard.sql+')':''}))`,
    args:[mutationId,...(primary?[primaryMutationId,...primary.args,...primary.args,...primary.args,...changed.args]:[]),
     ...changed.args,...changed.args,...values,...(requireAfterChanges===null?[]:[requireAfterChanges]),...(afterGuard?.args||[])]
   }),
   clearMutationCount(db,mutationId),...(primaryMutationId?[clearMutationCount(db,primaryMutationId)]:[])
 ];
}
export const appendHumanProposalReceipt=(db,statements,proposal,actor,approvedStatus,options)=>append(db,statements,'proposal',proposal,actor,approvedStatus,options);
export const appendHumanCreativeReceipt=(db,statements,row,actor,options)=>append(db,statements,'creative',row,actor,'approved',options);
async function has(db,kind,row){
 if(!row)return false;
 try{await requireHumanPublicationSchema(db);}catch{return false;}
 const snapshot=material(kind,row),fingerprint=await hash(snapshot);
 return Boolean(await db.prepare('SELECT 1 FROM human_publication_receipts WHERE kind=? AND subject_id=? AND fingerprint=? AND material=? AND length(actor)=78 AND substr(actor,1,14)=?').bind(kind,row.id,fingerprint,snapshot,'admin-session:').first());
}
export const hasHumanProposalReceipt=(db,row)=>has(db,'proposal',row);
export const hasHumanCreativeReceipt=(db,row)=>has(db,'creative',row);
export async function humanReceiptGuard(kind,row){
 const snapshot=material(kind,row),fingerprint=await hash(snapshot);
 const table=kind==='proposal'?'ai_proposals':'ai_creatives',fields=fieldsFor(kind);
 return {sql:' AND EXISTS(SELECT 1 FROM human_publication_receipts WHERE kind=? AND subject_id=? AND fingerprint=? AND material=?) AND EXISTS (SELECT 1 FROM '+table+' WHERE '+fields.map(k=>k+' IS ?').join(' AND ')+')',args:[kind,row.id,fingerprint,snapshot,...fields.map(k=>row[k]??null)]};
}
export async function vitrineReceiptStatement(db,row,packet,actor,now,{sql,args}){
 await requireHumanPublicationSchema(db);
 if(!validActor(actor))throw Error('HUMAN_PUBLICATION_ACTOR_REQUIRED');
 const snapshot=JSON.stringify([material('proposal',row),packet.campaignId,packet.version,packet.url,packet.listing,packet.campaignVersion,packet.caption]);
 return db.prepare('INSERT INTO human_publication_receipts(kind,subject_id,fingerprint,actor,approved_at,material) SELECT ?,?,?,?,?,? WHERE '+sql)
   .bind('vitrine',row.id,await hash(snapshot),actor,now,snapshot,...args);
}
