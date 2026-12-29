// Canonical seller listing obtained from the official item response, never
// fabricated from the short affiliate URL. Product signature follows the
// existing human proof contract (name/category/description/link).
export const productIdentitySnapshot=p=>JSON.stringify([p.name,p.category,p.description,p.link]);
const itemId=id=>typeof id==='string'&&/^MLB\d{6,14}$/.test(id);
export const sellerListing=id=>itemId(id)?'https://produto.mercadolivre.com.br/MLB-'+id.slice(3):'';
export function validOfficialIdentity(i){
 return Boolean(i&&itemId(i.itemId)&&itemId(i.catalogId)&&Number.isSafeInteger(i.sellerId)&&i.sellerId>0&&
  i.listing===sellerListing(i.itemId)&&typeof i.productSnapshot==='string'&&Number.isSafeInteger(i.siteRevision)&&i.siteRevision>=0);
}
export function identityKey(i){
 return JSON.stringify([i.itemId,i.catalogId,i.sellerId,i.listing,i.productSnapshot,i.proofVerifiedAt??null,i.proofListing??null]);
}
export const unchangedProductSql=(alias='i')=>`NOT EXISTS(SELECT 1 FROM site_versions v WHERE v.revision>${alias}.site_revision
 AND NOT EXISTS(SELECT 1 FROM json_each(v.content,'$.products') p WHERE json_extract(p.value,'$.visible')=1
 AND json_extract(p.value,'$.id')=${alias}.product_id AND json_extract(p.value,'$.link')=${alias}.affiliate_link
 AND json_array(json_extract(p.value,'$.name'),json_extract(p.value,'$.category'),json_extract(p.value,'$.description'),json_extract(p.value,'$.link'))=${alias}.product_snapshot))`;
export const currentProofSql=(alias='i')=>`EXISTS(SELECT 1 FROM affiliate_release_links l WHERE l.scope='catalog' AND l.key=${alias}.product_id
 AND l.product_id=${alias}.product_id AND l.link=${alias}.affiliate_link AND l.snapshot=${alias}.product_snapshot
 AND l.listing=${alias}.listing AND l.listing=${alias}.proof_listing AND l.verified_at=${alias}.proof_verified_at
 AND l.verified_at<=${alias}.checked_at AND l.verified_at>${alias}.checked_at-2592000000
 AND l.verified_at>unixepoch()*1000-2592000000 AND l.verified_at<=unixepoch()*1000+999) AND ${unchangedProductSql(alias)}`;
export async function officialIdentityReady(db){
 const row=await db.prepare(`SELECT count(*) AS n FROM sqlite_master WHERE (type='table' AND name='official_price_identities')
 OR (type='trigger' AND name IN ('official_identity_immutable_update_v1','official_identity_immutable_delete_v1','official_identity_no_replace_v1',
 'official_identity_current_v1','official_identity_required_source_v1','official_identity_required_approval_v1'))`).first();
 return row?.n===7;
}
export async function readCatalogProof(db,product){
 try{return await db.prepare("SELECT product_id,snapshot,link,listing,verified_at FROM affiliate_release_links WHERE scope='catalog' AND key=?").bind(product.id).first();}
 catch(e){if(/no such table: (?:main\.)?affiliate_release_links/i.test(String(e)))return null;throw e;}
}
export function proofMatchesIdentity(p,link,i,proof,now){
 return Boolean(validOfficialIdentity(i)&&i.ambiguousVariation!==true&&p?.visible&&p.link===link&&i.productSnapshot===productIdentitySnapshot(p)&&
  proof?.product_id===p.id&&proof.link===link&&proof.snapshot===i.productSnapshot&&proof.listing===i.listing&&
  proof.listing===i.proofListing&&proof.verified_at===i.proofVerifiedAt&&Number.isSafeInteger(proof.verified_at)&&
  proof.verified_at>now-2592000000&&proof.verified_at<=now);
}
// Approval requires the exact current official monitor result. A newer raw
// result whose durable staging failed cannot authorize the earlier pending row.
export const currentMonitorApprovalSql=(alias='i')=>`EXISTS(SELECT 1 FROM automation_state m,json_each(CASE WHEN json_valid(m.offers) THEN m.offers ELSE '{}' END) o
 WHERE m.id=1 AND m.enabled=1 AND m.status IN ('ok','running') AND m.finished=${alias}.checked_at AND o.key=${alias}.product_id
 AND json_extract(o.value,'$.link')=${alias}.affiliate_link AND round(json_extract(o.value,'$.price')*100)=${alias}.amount
 AND coalesce(json_extract(o.value,'$.identity.ambiguousVariation'),0)=0 AND json_extract(o.value,'$.identity.itemId')=${alias}.item_id AND json_extract(o.value,'$.identity.catalogId')=${alias}.catalog_id
 AND json_extract(o.value,'$.identity.sellerId')=${alias}.seller_id AND json_extract(o.value,'$.identity.listing')=${alias}.listing
 AND json_extract(o.value,'$.identity.productSnapshot')=${alias}.product_snapshot AND json_extract(o.value,'$.identity.siteRevision')=${alias}.site_revision
 AND json_extract(o.value,'$.identity.proofVerifiedAt')=${alias}.proof_verified_at AND json_extract(o.value,'$.identity.proofListing')=${alias}.proof_listing)`;
