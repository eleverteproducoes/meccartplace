-- Target exclusively meccartplace-preview. Reconcile the verified-link guards
-- added to the production-specific 004 after the Preview 004 was deployed.
-- Prerequisites: Preview 004 and existing ERP receipt schema. Additive/idempotent:
-- preserve legacy proofs, quotations, approvals and history; no backfill.
-- Independent v2 names also harden Preview installations already carrying the
-- permissive historical v1 triggers. Do not drop or replace those triggers.
CREATE TRIGGER IF NOT EXISTS browser_manual_verified_link_v2 BEFORE INSERT ON browser_manual_checks
WHEN NOT EXISTS(SELECT 1 FROM affiliate_release_links WHERE scope='catalog' AND key=NEW.product_id AND product_id=NEW.product_id AND link=NEW.affiliate_link AND listing=NEW.reference_listing AND verified_at>0 AND verified_at<=NEW.checked_at AND verified_at>NEW.checked_at-2592000000)
BEGIN SELECT RAISE(ABORT,'BROWSER_MANUAL_STALE_OR_DUPLICATE'); END;
CREATE TRIGGER IF NOT EXISTS browser_manual_verified_review_v2 BEFORE INSERT ON erp_price_review_audit
WHEN NEW.decision='approved' AND EXISTS(SELECT 1 FROM browser_manual_checks c WHERE c.id=NEW.decision_id AND (c.condition<>'regular' OR NOT EXISTS(SELECT 1 FROM affiliate_release_links l WHERE l.scope='catalog' AND l.key=c.product_id AND l.product_id=c.product_id AND l.link=c.affiliate_link AND l.listing=c.reference_listing AND l.verified_at>NEW.reviewed_at-2592000000 AND l.verified_at<=NEW.reviewed_at)))
BEGIN SELECT RAISE(ABORT,'BROWSER_MANUAL_UNAVAILABLE'); END;
