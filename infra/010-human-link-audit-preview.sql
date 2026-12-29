-- Preview only; existing verified links remain intact and are not backfilled
-- as human evidence. New confirmations require an append-only exact receipt.
CREATE TABLE IF NOT EXISTS human_link_receipts(
 id TEXT PRIMARY KEY,scope TEXT NOT NULL CHECK(scope IN ('catalog','shopee')),key TEXT NOT NULL,
 product_id TEXT NOT NULL,site_revision INTEGER NOT NULL CHECK(site_revision>=0),snapshot TEXT NOT NULL,
 observation TEXT NOT NULL CHECK(length(observation)=64 AND observation NOT GLOB '*[^a-f0-9]*'),
 observed_json TEXT NOT NULL CHECK(json_valid(observed_json)),link TEXT NOT NULL,listing TEXT NOT NULL,
 actor TEXT NOT NULL CHECK(length(actor)=78 AND substr(actor,1,14)='admin-session:' AND substr(actor,15) NOT GLOB '*[^a-f0-9]*'),
 verified_at INTEGER NOT NULL CHECK(verified_at>0),method TEXT NOT NULL CHECK(method IN ('marketing','browser_manual')),
 UNIQUE(scope,key,observation),UNIQUE(scope,key,verified_at)
);
CREATE TRIGGER IF NOT EXISTS human_link_audit_no_replace_v1 BEFORE INSERT ON human_link_receipts
 WHEN EXISTS(SELECT 1 FROM human_link_receipts a WHERE a.id=NEW.id OR (a.scope=NEW.scope AND a.key=NEW.key
  AND (a.observation=NEW.observation OR a.verified_at=NEW.verified_at)))
 BEGIN SELECT RAISE(ABORT,'HUMAN_LINK_RECEIPT_IMMUTABLE'); END;
CREATE TRIGGER IF NOT EXISTS human_link_audit_no_update_v1 BEFORE UPDATE ON human_link_receipts
 BEGIN SELECT RAISE(ABORT,'HUMAN_LINK_RECEIPT_IMMUTABLE'); END;
CREATE TRIGGER IF NOT EXISTS human_link_audit_no_delete_v1 BEFORE DELETE ON human_link_receipts
 BEGIN SELECT RAISE(ABORT,'HUMAN_LINK_RECEIPT_IMMUTABLE'); END;
CREATE TRIGGER IF NOT EXISTS human_link_proof_insert_v1 BEFORE INSERT ON affiliate_release_links
 WHEN EXISTS(SELECT 1 FROM affiliate_release_links p WHERE p.scope=NEW.scope AND p.key=NEW.key AND p.verified_at>=NEW.verified_at)
 OR NOT EXISTS(SELECT 1 FROM human_link_receipts a WHERE a.scope=NEW.scope AND a.key=NEW.key
  AND a.product_id=NEW.product_id AND a.snapshot=NEW.snapshot AND a.link=NEW.link AND a.listing=NEW.listing AND a.verified_at=NEW.verified_at
  AND a.verified_at=(SELECT max(b.verified_at) FROM human_link_receipts b WHERE b.scope=a.scope AND b.key=a.key))
 BEGIN SELECT RAISE(ABORT,'HUMAN_LINK_RECEIPT_REQUIRED'); END;
CREATE TRIGGER IF NOT EXISTS human_link_proof_update_v1 BEFORE UPDATE ON affiliate_release_links
 WHEN NEW.scope<>OLD.scope OR NEW.key<>OLD.key OR NEW.verified_at<=OLD.verified_at
  OR NOT EXISTS(SELECT 1 FROM human_link_receipts a WHERE a.scope=NEW.scope AND a.key=NEW.key
  AND a.product_id=NEW.product_id AND a.snapshot=NEW.snapshot AND a.link=NEW.link AND a.listing=NEW.listing AND a.verified_at=NEW.verified_at
  AND a.verified_at=(SELECT max(b.verified_at) FROM human_link_receipts b WHERE b.scope=a.scope AND b.key=a.key))
 BEGIN SELECT RAISE(ABORT,'HUMAN_LINK_RECEIPT_REQUIRED'); END;
CREATE TRIGGER IF NOT EXISTS human_link_proof_delete_v1 BEFORE DELETE ON affiliate_release_links
 BEGIN SELECT RAISE(ABORT,'HUMAN_LINK_RECEIPT_REQUIRED'); END;
-- A single atomic statement: insert a guarded receipt and materialize the exact
-- proof; any failure in the proof or downstream browser-manual triggers rolls
-- back the receipt too. No independently writable success marker.
CREATE TRIGGER IF NOT EXISTS human_link_receipt_apply_v1 AFTER INSERT ON human_link_receipts
 BEGIN
  INSERT INTO affiliate_release_links(scope,key,product_id,snapshot,link,listing,verified_at)
  VALUES(NEW.scope,NEW.key,NEW.product_id,NEW.snapshot,NEW.link,NEW.listing,NEW.verified_at)
  ON CONFLICT(scope,key) DO UPDATE SET product_id=excluded.product_id,snapshot=excluded.snapshot,
   link=excluded.link,listing=excluded.listing,verified_at=excluded.verified_at;
 END;
