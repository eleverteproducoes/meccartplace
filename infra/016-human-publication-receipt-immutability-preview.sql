-- Preview only, requires 006.
-- The C3 exact material receipt is historical and must not be replaced,
-- rewritten or deleted by later operations (no backfill).
CREATE TRIGGER IF NOT EXISTS human_publication_receipt_no_update_v1 BEFORE UPDATE ON human_publication_receipts
BEGIN SELECT RAISE(ABORT,'HUMAN_PUBLICATION_RECEIPT_IMMUTABLE'); END;
CREATE TRIGGER IF NOT EXISTS human_publication_receipt_no_delete_v1 BEFORE DELETE ON human_publication_receipts
BEGIN SELECT RAISE(ABORT,'HUMAN_PUBLICATION_RECEIPT_IMMUTABLE'); END;
CREATE TRIGGER IF NOT EXISTS human_publication_receipt_no_replace_v1 BEFORE INSERT ON human_publication_receipts
WHEN EXISTS(SELECT 1 FROM human_publication_receipts r WHERE r.kind=NEW.kind AND r.subject_id=NEW.subject_id AND r.fingerprint=NEW.fingerprint)
BEGIN SELECT RAISE(ABORT,'HUMAN_PUBLICATION_RECEIPT_IMMUTABLE'); END;
