import { administrativeReceipt, administrativeReceiptBatch, requireAdministrativeReceipts } from './administrative-receipts.js';
// Sales decisions travel independently of the site revision and price evidence.
// A fingerprint describes the exact DB row, not an authorization in itself.
const fields=Object.freeze(['id','agent_name','department','task_id','reference_id','input_summary','decision_json','confidence_score','outcome_status','feedback_notes','created_at','evaluated_at']);
export async function salesDecisionFingerprint(row){
 if(row?.department!=='sales_meta'||row.outcome_status!=='pending'||!fields.every(k=>Object.hasOwn(row,k)))return null;
 const bytes=new TextEncoder().encode(JSON.stringify(['erp-sales-meta-v1',...fields.map(k=>row[k]??null)]));
 return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
}

export async function decideSalesMeta(db,{id,fingerprint,decision,notes,actor}){
 if(!/^admin-session:[a-f0-9]{64}$/.test(actor||''))return 403;
 if(typeof id!=='string'||!id.length||id.length>128||!['approved','rejected'].includes(decision))return 400;
 if(typeof fingerprint!=='string'||!/^([a-f0-9]{64})$/.test(fingerprint))return 409;
 await requireAdministrativeReceipts(db);
 const row=await db.prepare('SELECT '+fields.join(',')+" FROM decision_logs WHERE id=? AND department='sales_meta' AND outcome_status='pending'").bind(id).first();
 if(!row||await salesDecisionFingerprint(row)!==fingerprint)return 409;
 // No independent revision counter exists. Compare every snapshot field again
 // atomically, including nullable fields (IS), in the actual guarded write.
 const now=Date.now(), evaluatedAt=new Date(now).toISOString().slice(0,19).replace('T',' '),feedback=String(notes||'').slice(0,400);
 const receipt=await administrativeReceipt({kind:'erp_sales',subjectId:id,baseVersion:fingerprint,action:decision,actor,now,before:row,after:{...row,outcome_status:decision,feedback_notes:feedback,evaluated_at:evaluatedAt}});
 const [result,,audit]=await db.batch([db.prepare("UPDATE decision_logs SET outcome_status=?,feedback_notes=?,evaluated_at=? WHERE department='sales_meta' AND outcome_status='pending' AND "+fields.map(k=>k+' IS ?').join(' AND '))
  .bind(decision,feedback,evaluatedAt,...fields.map(k=>row[k]??null)),...administrativeReceiptBatch(db,[receipt])]);
 return result.meta.changes===1&&audit.meta.changes===1?200:409;
}
