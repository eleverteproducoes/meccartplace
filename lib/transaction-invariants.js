// Preview migration, deliberately no runtime DDL. An assertion has no effect
// when false; when true it violates the CHECK and aborts the enclosing D1 batch.
const normalized=sql=>String(sql||'').toLowerCase().replace(/\s+/g,'').replace('ifnotexists','').replace(/;$/,'');
const definitions={
 transaction_invariants:'createtabletransaction_invariants(okintegernotnullcheck(ok=1))',
 transaction_mutation_counts:'createtabletransaction_mutation_counts(operation_idtextprimarykey,affectedintegernotnullcheck(affected>=0))',
};
export async function requireTransactionInvariants(db){
 try{
  const {results}=await db.prepare("SELECT type,name,tbl_name,sql FROM sqlite_master WHERE name IN ('transaction_invariants','transaction_mutation_counts') OR (type='trigger' AND tbl_name IN ('transaction_invariants','transaction_mutation_counts'))").all();
  if(results.length!==2||results.some(r=>r.type!=='table'||normalized(r.sql)!==definitions[r.name]))throw Error('missing or altered assertion');
  // Both tables should be empty after every committed transaction.
  if(await db.prepare('SELECT ok FROM transaction_invariants LIMIT 1').first()||await db.prepare('SELECT operation_id FROM transaction_mutation_counts LIMIT 1').first())throw Error('unexpected committed marker');
 }catch{throw Error('TRANSACTION_INVARIANTS_SCHEMA_REQUIRED');}
}
export function transactionInvariantStatement(db,{sql,args=[]}){
 return db.prepare('INSERT INTO transaction_invariants(ok) SELECT 0 WHERE '+sql).bind(...args);
}
// Record changes() immediately following the intended mutation, before any
// receipt insert changes that connection-local SQLite counter. A zero-row CAS
// produces a count of zero and never causes a receipt/assertion to be required.
export function captureMutationCount(db,id){
 return db.prepare('INSERT INTO transaction_mutation_counts(operation_id,affected) VALUES(?,changes())').bind(id);
}
export function changedCountSQL(id){
 return {sql:'COALESCE((SELECT affected FROM transaction_mutation_counts WHERE operation_id=?),0)',args:[id]};
}
export function clearMutationCount(db,id){
 return db.prepare('DELETE FROM transaction_mutation_counts WHERE operation_id=?').bind(id);
}
