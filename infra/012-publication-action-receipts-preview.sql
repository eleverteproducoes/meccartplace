-- Preview only. No historical action is retrospectively attributed to a person.
CREATE TABLE IF NOT EXISTS publication_action_receipts(
 action TEXT NOT NULL CHECK(action IN ('manual_review','manual_studio','instagram_attempt')),
 subject_id TEXT NOT NULL, version TEXT NOT NULL, campaign_id TEXT NOT NULL,
 fingerprint TEXT NOT NULL CHECK(length(fingerprint)=64),
 actor TEXT NOT NULL CHECK(length(actor)=78 AND substr(actor,1,14)='admin-session:' AND substr(actor,15) NOT GLOB '*[^a-f0-9]*'),
 recorded_at INTEGER NOT NULL, channel TEXT NOT NULL,
 caption TEXT NOT NULL, affiliate_url TEXT NOT NULL, listing TEXT NOT NULL DEFAULT '',
 PRIMARY KEY(action,subject_id,version)
);
CREATE INDEX IF NOT EXISTS publication_action_receipts_campaign ON publication_action_receipts(campaign_id,recorded_at DESC);
CREATE TRIGGER IF NOT EXISTS publication_action_receipts_no_update_v1 BEFORE UPDATE ON publication_action_receipts
BEGIN SELECT RAISE(ABORT,'MC_PUBLICATION_RECEIPT_IMMUTABLE'); END;
CREATE TRIGGER IF NOT EXISTS publication_action_receipts_no_delete_v1 BEFORE DELETE ON publication_action_receipts
BEGIN SELECT RAISE(ABORT,'MC_PUBLICATION_RECEIPT_IMMUTABLE'); END;
CREATE TRIGGER IF NOT EXISTS publication_action_receipts_no_replace_v1 BEFORE INSERT ON publication_action_receipts
WHEN EXISTS(SELECT 1 FROM publication_action_receipts WHERE action=NEW.action AND subject_id=NEW.subject_id AND version=NEW.version)
BEGIN SELECT RAISE(ABORT,'MC_PUBLICATION_RECEIPT_IMMUTABLE'); END;
