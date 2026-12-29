-- Preview only. All raw official seller-item observations stay append-only;
-- no legacy rows are backfilled or assumed to identify a listing.
CREATE TABLE IF NOT EXISTS official_price_identities(
 observation_id TEXT PRIMARY KEY,product_id TEXT NOT NULL,affiliate_link TEXT NOT NULL,amount INTEGER NOT NULL,
 checked_at INTEGER NOT NULL,item_id TEXT NOT NULL,catalog_id TEXT NOT NULL,seller_id INTEGER NOT NULL,
 listing TEXT NOT NULL,product_snapshot TEXT NOT NULL CHECK(json_valid(product_snapshot)),site_revision INTEGER NOT NULL CHECK(site_revision>=0),
 proof_verified_at INTEGER,proof_listing TEXT,qualified INTEGER NOT NULL CHECK(qualified IN(0,1)),
 UNIQUE(product_id,checked_at),
 CHECK(item_id LIKE 'MLB%' AND catalog_id LIKE 'MLB%' AND seller_id>0),
 CHECK(listing='https://produto.mercadolivre.com.br/MLB-'||substr(item_id,4)),
 CHECK(qualified=0 OR (proof_verified_at IS NOT NULL AND proof_listing=listing))
);
CREATE INDEX IF NOT EXISTS official_identity_by_product_v1 ON official_price_identities(product_id,checked_at DESC);
CREATE TRIGGER IF NOT EXISTS official_identity_immutable_update_v1 BEFORE UPDATE ON official_price_identities
 BEGIN SELECT RAISE(ABORT,'OFFICIAL_PRICE_IDENTITY_IMMUTABLE'); END;
CREATE TRIGGER IF NOT EXISTS official_identity_immutable_delete_v1 BEFORE DELETE ON official_price_identities
 BEGIN SELECT RAISE(ABORT,'OFFICIAL_PRICE_IDENTITY_IMMUTABLE'); END;
CREATE TRIGGER IF NOT EXISTS official_identity_no_replace_v1 BEFORE INSERT ON official_price_identities
 WHEN EXISTS(SELECT 1 FROM official_price_identities WHERE observation_id=NEW.observation_id OR (product_id=NEW.product_id AND checked_at=NEW.checked_at))
 BEGIN SELECT RAISE(ABORT,'OFFICIAL_PRICE_IDENTITY_IMMUTABLE'); END;
CREATE TRIGGER IF NOT EXISTS official_identity_current_v1 BEFORE INSERT ON official_price_identities
 WHEN NEW.qualified=1 AND (
 NOT EXISTS(SELECT 1 FROM affiliate_release_links l WHERE l.scope='catalog' AND l.key=NEW.product_id AND l.product_id=NEW.product_id
 AND l.link=NEW.affiliate_link AND l.listing=NEW.listing AND l.snapshot=NEW.product_snapshot AND l.verified_at=NEW.proof_verified_at
 AND l.verified_at<=NEW.checked_at AND l.verified_at>NEW.checked_at-2592000000)
 OR NEW.site_revision>COALESCE((SELECT max(revision) FROM site_versions),0)
 OR EXISTS(SELECT 1 FROM site_versions v WHERE v.revision>NEW.site_revision AND NOT EXISTS(SELECT 1 FROM json_each(v.content,'$.products') p
 WHERE json_extract(p.value,'$.visible')=1 AND json_extract(p.value,'$.id')=NEW.product_id AND json_extract(p.value,'$.link')=NEW.affiliate_link
 AND json_array(json_extract(p.value,'$.name'),json_extract(p.value,'$.category'),json_extract(p.value,'$.description'),json_extract(p.value,'$.link'))=NEW.product_snapshot))
 OR (EXISTS(SELECT 1 FROM site_versions) AND NOT EXISTS(SELECT 1 FROM json_each((SELECT content FROM site_versions ORDER BY revision DESC LIMIT 1),'$.products') p
 WHERE json_extract(p.value,'$.visible')=1 AND json_extract(p.value,'$.id')=NEW.product_id AND json_extract(p.value,'$.link')=NEW.affiliate_link
 AND json_array(json_extract(p.value,'$.name'),json_extract(p.value,'$.category'),json_extract(p.value,'$.description'),json_extract(p.value,'$.link'))=NEW.product_snapshot)))
 BEGIN SELECT RAISE(ABORT,'OFFICIAL_PRICE_IDENTITY_CHANGED'); END;
CREATE TRIGGER IF NOT EXISTS official_identity_required_source_v1 BEFORE INSERT ON offer_price_sources
 WHEN NEW.source='official' AND NEW.note='official-monitor' AND NOT EXISTS(
 SELECT 1 FROM official_price_identities i JOIN offer_price_history h USING(observation_id)
 WHERE i.observation_id=NEW.observation_id AND i.qualified=1 AND i.product_id=h.product_id AND i.affiliate_link=h.affiliate_link AND i.amount=h.amount AND i.checked_at=h.checked_at)
 BEGIN SELECT RAISE(ABORT,'OFFICIAL_PRICE_IDENTITY_REQUIRED'); END;
CREATE TRIGGER IF NOT EXISTS official_identity_required_approval_v1 BEFORE INSERT ON erp_price_review_audit
 WHEN NEW.decision='approved' AND NEW.source='official' AND NOT EXISTS(
 SELECT 1 FROM official_price_identities i JOIN affiliate_release_links l ON l.scope='catalog' AND l.key=i.product_id
 WHERE i.observation_id=NEW.decision_id AND i.qualified=1 AND i.product_id=NEW.product_id AND i.affiliate_link=NEW.affiliate_link
 AND i.amount=NEW.amount AND i.checked_at=NEW.checked_at AND i.checked_at<=NEW.reviewed_at AND i.checked_at>NEW.reviewed_at-3600000
 AND EXISTS(SELECT 1 FROM automation_state m,json_each(CASE WHEN json_valid(m.offers) THEN m.offers ELSE '{}' END) o
 WHERE m.id=1 AND m.enabled=1 AND m.status IN ('ok','running') AND m.finished=i.checked_at AND o.key=i.product_id
 AND json_extract(o.value,'$.link')=i.affiliate_link AND round(json_extract(o.value,'$.price')*100)=i.amount
 AND json_extract(o.value,'$.identity.itemId')=i.item_id AND json_extract(o.value,'$.identity.catalogId')=i.catalog_id
 AND json_extract(o.value,'$.identity.sellerId')=i.seller_id AND json_extract(o.value,'$.identity.listing')=i.listing
 AND json_extract(o.value,'$.identity.productSnapshot')=i.product_snapshot AND json_extract(o.value,'$.identity.siteRevision')=i.site_revision
 AND json_extract(o.value,'$.identity.proofVerifiedAt')=i.proof_verified_at AND json_extract(o.value,'$.identity.proofListing')=i.proof_listing)
 AND l.product_id=i.product_id AND l.link=i.affiliate_link AND l.listing=i.listing AND l.snapshot=i.product_snapshot
 AND l.verified_at=i.proof_verified_at AND l.verified_at>NEW.reviewed_at-2592000000 AND l.verified_at<=NEW.reviewed_at
 AND NOT EXISTS(SELECT 1 FROM site_versions v WHERE v.revision>i.site_revision AND NOT EXISTS(SELECT 1 FROM json_each(v.content,'$.products') q
 WHERE json_extract(q.value,'$.visible')=1 AND json_extract(q.value,'$.id')=i.product_id AND json_extract(q.value,'$.link')=i.affiliate_link
 AND json_array(json_extract(q.value,'$.name'),json_extract(q.value,'$.category'),json_extract(q.value,'$.description'),json_extract(q.value,'$.link'))=i.product_snapshot))
 AND (NOT EXISTS(SELECT 1 FROM site_versions) OR EXISTS(SELECT 1 FROM json_each((SELECT content FROM site_versions ORDER BY revision DESC LIMIT 1),'$.products') p
 WHERE json_extract(p.value,'$.visible')=1 AND json_extract(p.value,'$.id')=i.product_id AND json_extract(p.value,'$.link')=i.affiliate_link
 AND json_array(json_extract(p.value,'$.name'),json_extract(p.value,'$.category'),json_extract(p.value,'$.description'),json_extract(p.value,'$.link'))=i.product_snapshot)))
 BEGIN SELECT RAISE(ABORT,'OFFICIAL_PRICE_IDENTITY_REQUIRED'); END;
