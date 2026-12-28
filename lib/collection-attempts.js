import { listingIdentity } from './collector-evidence.js';
export const missingTable=(error,name)=>new RegExp('no such table:\\s*(?:main\\.)?'+name+'\\b','i').test(String(error));
export async function collectorProducts(db,products,now=Date.now()){
 // A currently verified exact catalog listing, when present, is stronger than a title or short-link redirect.
 let proofs=[];
 try{proofs=(await db.prepare("SELECT product_id,snapshot,link,listing,verified_at FROM affiliate_release_links WHERE scope='catalog'").all()).results||[];}
 catch(e){if(!missingTable(e,'affiliate_release_links'))throw e;}
 const byId=new Map(proofs.map(p=>[p.product_id,p]));
 return products.map(p=>{
  const proof=byId.get(p.id);
  // Even an expired commercial approval is a useful identity constraint for the same
  // exact link; it does not renew the approval or price. Changes require fresh review.
  const expected=proof&&proof.link===p.link&&Number.isSafeInteger(proof.verified_at)&&proof.verified_at>0&&proof.verified_at<=now&&listingIdentity(proof.listing)?proof.listing:'';
  return {id:p.id,name:p.name,link:p.link,...(expected?{expectedListing:expected}:{})};
 });
}
export async function collectionSchemaReady(db){
 try{await db.prepare('SELECT executor,valid_at,observation_id,listing_id FROM price_collection_attempts LIMIT 1').all();return true;}
 catch(e){if(missingTable(e,'price_collection_attempts'))return false;throw e;}
}
export function attemptStatement(db,p,executor,now,{error='',observation=null,listingId=null}={}){
 return db.prepare(`INSERT INTO price_collection_attempts(product_id,affiliate_link,executor,attempted_at,result,error_code,valid_at,observation_id,listing_id)
 VALUES(?,?,?,?,?,?,?,?,?) ON CONFLICT(product_id,affiliate_link,executor) DO UPDATE SET
 attempted_at=excluded.attempted_at,result=excluded.result,error_code=excluded.error_code,
 valid_at=COALESCE(excluded.valid_at,price_collection_attempts.valid_at),
 observation_id=COALESCE(excluded.observation_id,price_collection_attempts.observation_id),
 listing_id=COALESCE(excluded.listing_id,price_collection_attempts.listing_id)
 WHERE excluded.attempted_at>=price_collection_attempts.attempted_at`)
 .bind(p.id,p.link,executor,now,error?'error':'ok',error,observation?now:null,observation,observation?listingId:null);
}
