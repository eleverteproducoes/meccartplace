-- Preview only: durable human administrative decisions; additive, idempotent.
-- Do not infer or backfill an actor for legacy decisions.
CREATE TABLE IF NOT EXISTS administrative_receipts(
  id TEXT PRIMARY KEY,
  batch_id TEXT NOT NULL,
  kind TEXT NOT NULL CHECK(kind IN ('erp_sales','campaign','brand','product')),
  subject_id TEXT NOT NULL,
  base_version TEXT NOT NULL,
  action TEXT NOT NULL,
  fingerprint TEXT NOT NULL CHECK(length(fingerprint)=64 AND fingerprint NOT GLOB '*[^a-f0-9]*'),
  actor TEXT NOT NULL CHECK(length(actor)=78 AND substr(actor,1,14)='admin-session:' AND substr(actor,15) NOT GLOB '*[^a-f0-9]*'),
  decided_at INTEGER NOT NULL CHECK(decided_at>0),
  material TEXT NOT NULL CHECK(json_valid(material)),
  UNIQUE(kind,subject_id,base_version)
);
CREATE INDEX IF NOT EXISTS administrative_receipts_subject ON administrative_receipts(kind,subject_id,decided_at DESC);
CREATE TRIGGER IF NOT EXISTS administrative_receipt_no_update_v1 BEFORE UPDATE ON administrative_receipts
BEGIN SELECT RAISE(ABORT,'ADMINISTRATIVE_RECEIPT_IMMUTABLE'); END;
CREATE TRIGGER IF NOT EXISTS administrative_receipt_no_delete_v1 BEFORE DELETE ON administrative_receipts
BEGIN SELECT RAISE(ABORT,'ADMINISTRATIVE_RECEIPT_IMMUTABLE'); END;
CREATE TRIGGER IF NOT EXISTS administrative_receipt_no_replace_v1 BEFORE INSERT ON administrative_receipts
WHEN EXISTS(SELECT 1 FROM administrative_receipts a WHERE a.id=NEW.id OR (a.kind=NEW.kind AND a.subject_id=NEW.subject_id AND a.base_version=NEW.base_version))
BEGIN SELECT RAISE(ABORT,'ADMINISTRATIVE_RECEIPT_IMMUTABLE'); END;
