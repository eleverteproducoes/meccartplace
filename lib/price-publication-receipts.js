import {validOfficialIdentity,identityKey,currentProofSql,productIdentitySnapshot,officialIdentityReady} from './official-price-identity.js';
// Commercial output is not a monitor/collector observation. In protected
// environments it requires the matching, durable ERP receipt and final state.
export const exactPriceReceiptSql=`EXISTS(SELECT 1 FROM erp_price_review_audit a JOIN decision_logs d ON d.id=a.decision_id
 WHERE a.decision_id=h.observation_id AND a.decision='approved'
 AND a.product_id=h.product_id AND a.affiliate_link=h.affiliate_link
 AND a.amount=h.amount AND a.checked_at=h.checked_at AND a.source=s.source
 AND a.reviewed_at>=h.checked_at AND a.reviewed_at<=unixepoch()*1000+999
 AND a.actor GLOB 'admin-session:*' AND length(a.actor)=78 AND substr(a.actor,15) NOT GLOB '*[^a-f0-9]*'
 AND length(a.fingerprint)=64 AND a.fingerprint NOT GLOB '*[^a-f0-9]*'
 AND d.department='pricing' AND d.outcome_status='approved' AND d.reference_id=h.product_id AND d.input_summary=h.affiliate_link
 AND s.reference_url=h.affiliate_link)`;

const rowIdentity=r=>({itemId:r.item_id,catalogId:r.catalog_id,sellerId:r.seller_id,listing:r.listing,productSnapshot:r.product_snapshot,siteRevision:r.site_revision,proofVerifiedAt:r.proof_verified_at,proofListing:r.proof_listing});
// Commercial consumers must see the same qualified durable observation as
// the monitor, not merely a matching short URL or equal amount.
export async function currentOfficialIdentityOffers(db,offers,products,now=Date.now()){
 if(!await officialIdentityReady(db))return {};
 const visible=new Map(products.filter(p=>p.visible).map(p=>[p.id,p]));
 const {results}=await db.prepare(`SELECT i.* FROM official_price_identities i WHERE i.qualified=1 AND i.checked_at>? AND i.checked_at<=? AND ${currentProofSql('i')}
 ORDER BY i.checked_at DESC,i.observation_id DESC`).bind(now-3600000,now).all();
 const admitted=[];
 for(const [id,o] of Object.entries(offers)){
  const p=visible.get(id),i=o.identity;
  if(!p||p.link!==o.link||!validOfficialIdentity(i)||i.ambiguousVariation===true||i.productSnapshot!==productIdentitySnapshot(p)||
   !Number.isSafeInteger(o.checkedAt)||o.checkedAt>now||o.checkedAt<=now-3600000)continue;
  const row=results.find(r=>r.product_id===id&&r.affiliate_link===o.link&&r.checked_at===o.checkedAt&&r.site_revision===i.siteRevision&&r.amount===Math.round(o.price*100)&&identityKey(rowIdentity(r))===identityKey(i));
  if(row)admitted.push([id,o]);
 }
 return Object.fromEntries(admitted);
}
export async function receiptBoundOfficialOffers(db,offers,products,now=Date.now()){
 const current=await currentOfficialIdentityOffers(db,offers,products,now);
 if(!Object.keys(current).length)return {};
 const rows=await db.prepare(`SELECT i.* FROM offer_price_history h JOIN offer_price_sources s USING(observation_id)
 JOIN official_price_identities i USING(observation_id)
 WHERE s.source='official' AND h.checked_at>? AND h.checked_at<=? AND ${exactPriceReceiptSql}
 AND i.qualified=1 AND i.product_id=h.product_id AND i.affiliate_link=h.affiliate_link AND i.amount=h.amount AND i.checked_at=h.checked_at AND ${currentProofSql('i')}
 AND NOT EXISTS(SELECT 1 FROM official_price_identities newer WHERE newer.product_id=i.product_id
  AND newer.checked_at>i.checked_at AND newer.checked_at<=? AND
  (newer.affiliate_link<>i.affiliate_link OR newer.amount<>i.amount OR newer.item_id<>i.item_id OR newer.catalog_id<>i.catalog_id OR newer.seller_id<>i.seller_id
  OR newer.listing<>i.listing OR newer.product_snapshot<>i.product_snapshot OR newer.proof_verified_at IS NOT i.proof_verified_at OR newer.proof_listing IS NOT i.proof_listing OR newer.qualified<>1))
 ORDER BY h.checked_at DESC,h.observation_id DESC`).bind(now-3600000,now,now).all();
 const admitted=[];
 for(const [id,o] of Object.entries(current)){
  const row=rows.results.find(r=>r.product_id===id&&r.affiliate_link===o.link&&r.checked_at<=o.checkedAt&&r.amount===Math.round(o.price*100)&&identityKey(rowIdentity(r))===identityKey(o.identity));
  // Expose no internal listing/seller/proof metadata through public response.
  if(row)admitted.push([id,{link:o.link,price:o.price,checkedAt:row.checked_at}]);
 }
 return Object.fromEntries(admitted);
}
