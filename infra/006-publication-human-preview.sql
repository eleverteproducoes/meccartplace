-- Preview only; additive, repeatable. No legacy rows are copied or approved.
CREATE TABLE IF NOT EXISTS human_publication_receipts (
 kind TEXT NOT NULL CHECK(kind IN ('proposal','creative','vitrine')),
 subject_id TEXT NOT NULL,
 fingerprint TEXT NOT NULL CHECK(length(fingerprint)=64),
 actor TEXT NOT NULL CHECK(length(actor)=78 AND substr(actor,1,14)='admin-session:'),
 approved_at INTEGER NOT NULL,
 material TEXT NOT NULL CHECK(json_valid(material)),
 PRIMARY KEY(kind,subject_id,fingerprint)
);
CREATE INDEX IF NOT EXISTS human_publication_receipts_subject ON human_publication_receipts(kind,subject_id,approved_at DESC);
-- Identical legacy schema; migration works even before the old feature ran.
CREATE TABLE IF NOT EXISTS automatic_vitrine_reviews (
 proposal_id TEXT NOT NULL,created_at INTEGER NOT NULL,payload TEXT NOT NULL,title TEXT NOT NULL,
 approved_at INTEGER NOT NULL,live_at INTEGER,approved_link TEXT NOT NULL DEFAULT '',listing TEXT NOT NULL DEFAULT '',
 reason TEXT NOT NULL DEFAULT '',PRIMARY KEY(proposal_id,created_at)
);
-- Old worker versions cannot make a queued row live, even after this migration
-- is applied before the new application. Already-live history is untouched.
CREATE TRIGGER IF NOT EXISTS vitrine_human_insert_v1 BEFORE INSERT ON automatic_vitrine_reviews
WHEN NEW.live_at IS NOT NULL AND NOT EXISTS(
 SELECT 1 FROM human_publication_receipts r WHERE r.kind='vitrine' AND r.subject_id=NEW.proposal_id
 AND r.approved_at=NEW.approved_at AND NEW.live_at=NEW.approved_at
 AND json_extract(json_extract(r.material,'$[0]'),'$[0]')=NEW.proposal_id
 AND json_extract(json_extract(r.material,'$[0]'),'$[2]')=NEW.created_at
 AND json_extract(json_extract(r.material,'$[0]'),'$[3]')=NEW.title
 AND json_extract(json_extract(r.material,'$[0]'),'$[4]')=NEW.payload
 AND json_extract(r.material,'$[3]')=NEW.approved_link AND json_extract(r.material,'$[4]')=NEW.listing
) BEGIN SELECT RAISE(ABORT,'VITRINE_HUMAN_RECEIPT_REQUIRED'); END;
CREATE TRIGGER IF NOT EXISTS vitrine_human_live_v1 BEFORE UPDATE OF live_at,approved_at,approved_link,listing,payload,title ON automatic_vitrine_reviews
WHEN NEW.live_at IS NOT NULL AND (OLD.live_at IS NULL OR OLD.live_at IS NOT NEW.live_at OR OLD.approved_at IS NOT NEW.approved_at OR OLD.approved_link IS NOT NEW.approved_link OR OLD.listing IS NOT NEW.listing OR OLD.payload IS NOT NEW.payload OR OLD.title IS NOT NEW.title)
AND NOT EXISTS(
 SELECT 1 FROM human_publication_receipts r WHERE r.kind='vitrine' AND r.subject_id=NEW.proposal_id
 AND r.approved_at=NEW.approved_at AND NEW.live_at=NEW.approved_at
 AND json_extract(json_extract(r.material,'$[0]'),'$[0]')=NEW.proposal_id
 AND json_extract(json_extract(r.material,'$[0]'),'$[2]')=NEW.created_at
 AND json_extract(json_extract(r.material,'$[0]'),'$[3]')=NEW.title
 AND json_extract(json_extract(r.material,'$[0]'),'$[4]')=NEW.payload
 AND json_extract(r.material,'$[3]')=NEW.approved_link AND json_extract(r.material,'$[4]')=NEW.listing
) BEGIN SELECT RAISE(ABORT,'VITRINE_HUMAN_RECEIPT_REQUIRED'); END;
