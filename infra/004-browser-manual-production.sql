-- TARGET EXCLUSIVELY meccartplace-traffic (production). DO NOT APPLY before separate explicit approval.
-- Prerequisites: production backup, verified ERP audit table + five receipt triggers, 002 and 003.
-- Additive/idempotent; no drops, data backfill, Preview data copy or credential changes.
-- This file does not activate the browser route or modify application code.
-- Match the deployment origin and binding in the approved release candidate.
-- Existing affiliate registry schema, kept compatible when absent.
CREATE TABLE IF NOT EXISTS affiliate_release_links (scope TEXT NOT NULL,key TEXT NOT NULL,product_id TEXT NOT NULL,snapshot TEXT NOT NULL,link TEXT NOT NULL,listing TEXT NOT NULL,verified_at INTEGER NOT NULL,PRIMARY KEY(scope,key));
CREATE TABLE IF NOT EXISTS browser_manual_checks (
 id TEXT PRIMARY KEY, request_id TEXT NOT NULL UNIQUE,
 product_id TEXT NOT NULL, affiliate_link TEXT NOT NULL, listing_id TEXT NOT NULL,
 listing_url TEXT NOT NULL, reference_listing TEXT NOT NULL, site_revision INTEGER NOT NULL,
 executor TEXT NOT NULL CHECK(executor='browser_manual'), actor TEXT NOT NULL,
 checked_at INTEGER NOT NULL, availability TEXT NOT NULL CHECK(availability IN ('available','unavailable','unconfirmed')),
 condition TEXT NOT NULL CHECK(condition IN ('regular','pix')),
 amount INTEGER, seller TEXT NOT NULL DEFAULT '', variant TEXT NOT NULL DEFAULT '', evidence TEXT NOT NULL DEFAULT '',
 CHECK((availability='available' AND amount IS NOT NULL AND amount BETWEEN 1 AND 100000000) OR (availability<>'available' AND amount IS NULL))
);
CREATE INDEX IF NOT EXISTS browser_manual_product_time ON browser_manual_checks(product_id,affiliate_link,checked_at DESC);
CREATE TRIGGER IF NOT EXISTS browser_manual_current_v1 BEFORE INSERT ON browser_manual_checks
WHEN NEW.site_revision<>COALESCE((SELECT MAX(revision) FROM site_versions),0)
OR NOT EXISTS(SELECT 1 FROM affiliate_release_links WHERE scope='catalog' AND key=NEW.product_id AND product_id=NEW.product_id AND link=NEW.affiliate_link AND listing=NEW.reference_listing AND verified_at>0 AND verified_at<=NEW.checked_at AND verified_at>NEW.checked_at-2592000000)
OR EXISTS(SELECT 1 FROM browser_manual_checks c JOIN decision_logs d ON d.id=c.id
 WHERE NEW.availability='available' AND c.product_id=NEW.product_id AND c.affiliate_link=NEW.affiliate_link
 AND c.listing_id=NEW.listing_id AND c.amount=NEW.amount AND c.condition=NEW.condition
 AND d.outcome_status='pending' AND c.checked_at>NEW.checked_at-86400000
 AND NOT EXISTS(SELECT 1 FROM browser_manual_checks newer WHERE newer.product_id=c.product_id AND newer.affiliate_link=c.affiliate_link AND newer.checked_at>c.checked_at AND newer.availability<>'available'))
BEGIN SELECT RAISE(ABORT,'BROWSER_MANUAL_STALE_OR_DUPLICATE'); END;
CREATE TRIGGER IF NOT EXISTS browser_manual_pending_source_v1 BEFORE INSERT ON offer_price_sources
WHEN NEW.note='browser-manual' AND (NEW.reference_url<>'' OR NOT EXISTS(
 SELECT 1 FROM browser_manual_checks c JOIN offer_price_history h ON h.observation_id=c.id
 WHERE c.id=NEW.observation_id AND c.availability='available' AND c.product_id=h.product_id
 AND c.affiliate_link=h.affiliate_link AND c.amount=h.amount AND c.checked_at=h.checked_at))
BEGIN SELECT RAISE(ABORT,'BROWSER_MANUAL_EVIDENCE_REQUIRED'); END;
CREATE TRIGGER IF NOT EXISTS browser_manual_receipt_v1 BEFORE UPDATE OF reference_url ON offer_price_sources
WHEN NEW.note='browser-manual' AND NEW.reference_url<>'' AND NOT EXISTS(
 SELECT 1 FROM erp_price_review_audit a WHERE a.decision_id=NEW.observation_id AND a.decision='approved' AND a.affiliate_link=NEW.reference_url)
BEGIN SELECT RAISE(ABORT,'ERP_EXACT_OBSERVATION_REQUIRED'); END;
CREATE TRIGGER IF NOT EXISTS browser_manual_stale_review_v1 BEFORE INSERT ON erp_price_review_audit
WHEN NEW.decision='approved' AND (EXISTS(
 SELECT 1 FROM browser_manual_checks c WHERE c.product_id=NEW.product_id AND c.affiliate_link=NEW.affiliate_link
 AND c.availability<>'available' AND c.checked_at>=NEW.checked_at) OR EXISTS(SELECT 1 FROM browser_manual_checks c WHERE c.id=NEW.decision_id AND (c.condition<>'regular' OR NOT EXISTS(SELECT 1 FROM affiliate_release_links l WHERE l.scope='catalog' AND l.key=c.product_id AND l.product_id=c.product_id AND l.link=c.affiliate_link AND l.listing=c.reference_listing AND l.verified_at>NEW.reviewed_at-2592000000 AND l.verified_at<=NEW.reviewed_at))))
BEGIN SELECT RAISE(ABORT,'BROWSER_MANUAL_UNAVAILABLE'); END;

-- A changed verified listing invalidates commercial use of the old manual quote, without deleting history.
CREATE TRIGGER IF NOT EXISTS browser_manual_link_update_v1 AFTER UPDATE OF listing,link ON affiliate_release_links
WHEN OLD.scope='catalog' AND (OLD.listing<>NEW.listing OR OLD.link<>NEW.link)
BEGIN UPDATE offer_price_sources SET reference_url='' WHERE note='browser-manual' AND observation_id IN
 (SELECT id FROM browser_manual_checks WHERE product_id=OLD.product_id AND affiliate_link=OLD.link AND reference_listing=OLD.listing); END;
CREATE TRIGGER IF NOT EXISTS browser_manual_link_delete_v1 AFTER DELETE ON affiliate_release_links
WHEN OLD.scope='catalog'
BEGIN UPDATE offer_price_sources SET reference_url='' WHERE note='browser-manual' AND observation_id IN
 (SELECT id FROM browser_manual_checks WHERE product_id=OLD.product_id AND affiliate_link=OLD.link AND reference_listing=OLD.listing); END;
CREATE TRIGGER IF NOT EXISTS browser_manual_link_insert_v1 AFTER INSERT ON affiliate_release_links
WHEN NEW.scope='catalog'
BEGIN UPDATE offer_price_sources SET reference_url='' WHERE note='browser-manual' AND observation_id IN
 (SELECT id FROM browser_manual_checks WHERE product_id=NEW.product_id AND affiliate_link=NEW.link AND reference_listing<>NEW.listing); END;

-- Independent v2 guard also hardens installations where the older v1 name already exists.
CREATE TRIGGER IF NOT EXISTS browser_manual_verified_link_v2 BEFORE INSERT ON browser_manual_checks
WHEN NOT EXISTS(SELECT 1 FROM affiliate_release_links WHERE scope='catalog' AND key=NEW.product_id AND product_id=NEW.product_id AND link=NEW.affiliate_link AND listing=NEW.reference_listing AND verified_at>0 AND verified_at<=NEW.checked_at AND verified_at>NEW.checked_at-2592000000)
BEGIN SELECT RAISE(ABORT,'BROWSER_MANUAL_STALE_OR_DUPLICATE'); END;
CREATE TRIGGER IF NOT EXISTS browser_manual_verified_review_v2 BEFORE INSERT ON erp_price_review_audit
WHEN NEW.decision='approved' AND EXISTS(SELECT 1 FROM browser_manual_checks c WHERE c.id=NEW.decision_id AND (c.condition<>'regular' OR NOT EXISTS(SELECT 1 FROM affiliate_release_links l WHERE l.scope='catalog' AND l.key=c.product_id AND l.product_id=c.product_id AND l.link=c.affiliate_link AND l.listing=c.reference_listing AND l.verified_at>NEW.reviewed_at-2592000000 AND l.verified_at<=NEW.reviewed_at)))
BEGIN SELECT RAISE(ABORT,'BROWSER_MANUAL_UNAVAILABLE'); END;
