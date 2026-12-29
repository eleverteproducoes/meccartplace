import { initialSite } from './defaults.js';
// Preview commercial/approval policy for browser_manual observations.
// No backfill: old revision-zero observations lack a persisted identity and
// must be rechecked. A legacy nonzero revision can prove its identity using
// the actual recorded site version. Any intervening identity change/removal
// permanently prevents an old receipt resurfacing after a later revert.
function sameProduct(versionAlias,quoteAlias='mc',proofAlias='ml'){
 return `EXISTS(SELECT 1 FROM json_each(CASE WHEN json_valid(${versionAlias}.content) THEN ${versionAlias}.content ELSE '{}' END,'$.products') mp
  WHERE json_extract(mp.value,'$.visible')=1 AND json_extract(mp.value,'$.id')=${quoteAlias}.product_id
  AND json_array(json_extract(mp.value,'$.name'),json_extract(mp.value,'$.category'),json_extract(mp.value,'$.description'),json_extract(mp.value,'$.link'))=${proofAlias}.snapshot)`;
}
export function manualPriceIdentitySql({observation='h.observation_id',product='h.product_id',link='h.affiliate_link',amount='h.amount',checkedAt='h.checked_at'}={}){
 const material="CASE WHEN json_valid(md.decision_json) THEN md.decision_json ELSE '{}' END";
 // Revision zero has no D1 version. Bind only to the current built-in product
 // identity captured by the new operator decision, not reconstructed old data.
 const defaults=JSON.stringify(initialSite.products.filter(p=>p.visible).map(p=>({id:p.id,snapshot:JSON.stringify([p.name,p.category,p.description,p.link])}))).replaceAll("'","''");
 return `EXISTS(SELECT 1 FROM browser_manual_checks mc
 JOIN affiliate_release_links ml ON ml.scope='catalog' AND ml.key=mc.product_id AND ml.product_id=mc.product_id AND ml.link=mc.affiliate_link AND ml.listing=mc.reference_listing
 JOIN decision_logs md ON md.id=mc.id
 WHERE mc.id=${observation} AND mc.product_id=${product} AND mc.affiliate_link=${link} AND mc.amount=${amount} AND mc.checked_at=${checkedAt}
 AND mc.availability='available' AND mc.condition='regular'
 AND ml.verified_at>0 AND ml.verified_at<=mc.checked_at AND ml.verified_at>mc.checked_at-2592000000
 AND ml.verified_at>unixepoch()*1000-2592000000 AND ml.verified_at<=unixepoch()*1000+999
 AND (
  (json_type(${material},'$.productSnapshot')='text' AND json_extract(${material},'$.productSnapshot')=ml.snapshot
   AND json_extract(${material},'$.referenceListing')=mc.reference_listing
   AND json_extract(${material},'$.proofVerifiedAt')=ml.verified_at
   AND (mc.site_revision=0 OR EXISTS(SELECT 1 FROM site_versions mv WHERE mv.revision=mc.site_revision AND ${sameProduct('mv')})))
  OR (json_type(${material},'$.productSnapshot') IS NULL AND json_type(${material},'$.proofVerifiedAt') IS NULL
   AND mc.site_revision>0 AND EXISTS(SELECT 1 FROM site_versions mv WHERE mv.revision=mc.site_revision AND ${sameProduct('mv')}))
 )
 AND (EXISTS(SELECT 1 FROM site_versions) OR EXISTS(SELECT 1 FROM json_each('${defaults}') dp
  WHERE json_extract(dp.value,'$.id')=mc.product_id AND json_extract(dp.value,'$.snapshot')=ml.snapshot))
 AND NOT EXISTS(SELECT 1 FROM site_versions mv WHERE mv.revision>=mc.site_revision AND NOT ${sameProduct('mv')}))`;
}
export async function manualPriceIdentityAvailable(db){
 const r=await db.prepare("SELECT count(*) n FROM sqlite_master WHERE type='table' AND name IN ('browser_manual_checks','affiliate_release_links','decision_logs','site_versions')").first();
 return r?.n===4;
}
export async function manualCommercialGuard(db){
 return await manualPriceIdentityAvailable(db)?`(s.note<>'browser-manual' OR ${manualPriceIdentitySql()})`:"s.note<>'browser-manual'";
}
