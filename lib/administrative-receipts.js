import {requireTransactionInvariants,transactionInvariantStatement,captureMutationCount,changedCountSQL,clearMutationCount} from './transaction-invariants.js';
const encoder=new TextEncoder();
export const validAdministrativeActor=actor=>typeof actor==='string'&&/^admin-session:[a-f0-9]{64}$/.test(actor);
export async function requireAdministrativeReceipts(db){
 await requireTransactionInvariants(db);
 const row=await db.prepare(`SELECT COUNT(*) AS n FROM sqlite_master WHERE
  (type='table' AND name='administrative_receipts') OR
  (type='trigger' AND name IN ('administrative_receipt_no_update_v1','administrative_receipt_no_delete_v1','administrative_receipt_no_replace_v1'))`).first();
 if(row?.n!==4)throw Error('ADMINISTRATIVE_RECEIPTS_SCHEMA_REQUIRED');
 try{await db.prepare('SELECT id,batch_id,kind,subject_id,base_version,action,fingerprint,actor,decided_at,material FROM administrative_receipts LIMIT 0').all();}
 catch{throw Error('ADMINISTRATIVE_RECEIPTS_SCHEMA_REQUIRED');}
}
export async function administrativeReceipt({kind,subjectId,baseVersion,action,actor,now=Date.now(),batchId=crypto.randomUUID(),before,after,evidence=null}){
 if(!validAdministrativeActor(actor))throw Error('ADMINISTRATIVE_ACTOR_REQUIRED');
 const material=JSON.stringify({schema:'administrative-receipt-v1',kind,subjectId,baseVersion:String(baseVersion),action,before,after,evidence});
 const fingerprint=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',encoder.encode(material))),b=>b.toString(16).padStart(2,'0')).join('');
 return {id:crypto.randomUUID(),batch_id:batchId,kind,subject_id:subjectId,base_version:String(baseVersion),action,fingerprint,actor,decided_at:now,material};
}
const cols=['id','batch_id','kind','subject_id','base_version','action','fingerprint','actor','decided_at','material'];
// Capture the mutation's exact row count before the receipt changes SQLite's
// connection-local changes(). A silent IGNORE is as fatal as an exception
// whenever the mutation affected rows. A zero-row CAS stays a clean no-op.
export function administrativeReceiptBatch(db,receipts,{after=[],requireAfterChanges=null}={}){
 const operationId=crypto.randomUUID(),expected=receipts.length,records=JSON.stringify(receipts);
 const modified=changedCountSQL(operationId);
 const receipt=db.prepare(`INSERT INTO administrative_receipts(${cols.join(',')})
  SELECT ${cols.map(k=>k==='kind'?`CASE WHEN ${modified.sql}=? THEN json_extract(value,'$.kind') ELSE NULL END`:"json_extract(value,'$."+k+"')").join(',')}
  FROM json_each(?) WHERE ${modified.sql}>0`).bind(...modified.args,expected,records,...modified.args);
 const exact=cols.map(k=>`a.${k} IS json_extract(j.value,'$.${k}')`).join(' AND ');
 const assertion=transactionInvariantStatement(db,{
  sql:`NOT EXISTS(SELECT 1 FROM transaction_mutation_counts WHERE operation_id=?)
      OR (${modified.sql}>0 AND (${modified.sql}<>? OR
        (SELECT COUNT(*) FROM json_each(?) j JOIN administrative_receipts a ON ${exact})<>?
        ${requireAfterChanges===null?'':' OR changes()<>?'}))`,
  args:[operationId,...modified.args,...modified.args,expected,records,expected,...(requireAfterChanges===null?[]:[requireAfterChanges])]
 });
 return [captureMutationCount(db,operationId),receipt,...after,assertion,clearMutationCount(db,operationId)];
}
