-- Preview only. Requires 005; no existing approval or site version is changed.
-- The v0 visible IDs below are the frozen defaults of the C2 ledger era.
-- Legacy pending_c4 backfill is explicit in JS so SHA-256 is recomputed first.
CREATE TABLE IF NOT EXISTS site_release_outbox(
 id TEXT PRIMARY KEY,
 release_id TEXT NOT NULL,
 product_id TEXT NOT NULL,
 kind TEXT NOT NULL CHECK(kind IN ('creative','seo','gallery')),
 site_revision INTEGER NOT NULL CHECK(site_revision>0),
 release_fingerprint TEXT NOT NULL CHECK(length(release_fingerprint)=64),
 product_json TEXT NOT NULL CHECK(json_valid(product_json)),
 state TEXT NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','running','retry','done','skipped','failed')),
 attempts INTEGER NOT NULL DEFAULT 0 CHECK(attempts>=0),
 max_attempts INTEGER NOT NULL DEFAULT 4 CHECK(max_attempts>=4 AND attempts<=max_attempts),
 available_at INTEGER NOT NULL,
 lease_token TEXT,
 lease_expires_at INTEGER,
 reason TEXT NOT NULL DEFAULT '' CHECK(length(reason)<=300),
 created_at INTEGER NOT NULL,
 updated_at INTEGER NOT NULL,
 finished_at INTEGER,
 output_id TEXT,
 UNIQUE(release_id,product_id,kind),
 CHECK(id=release_id||':'||product_id||':'||kind),
 CHECK((state='running' AND lease_token IS NOT NULL AND lease_expires_at IS NOT NULL) OR
       (state<>'running' AND lease_token IS NULL AND lease_expires_at IS NULL)),
 CHECK(state<>'done' OR (output_id IS NOT NULL AND output_id<>''))
);
CREATE INDEX IF NOT EXISTS site_release_outbox_due ON site_release_outbox(state,available_at,lease_expires_at,created_at);
CREATE INDEX IF NOT EXISTS site_release_outbox_release ON site_release_outbox(release_id,state);
CREATE TABLE IF NOT EXISTS site_release_outbox_retry_events(
 id TEXT PRIMARY KEY, task_id TEXT NOT NULL, release_id TEXT NOT NULL,
 release_fingerprint TEXT NOT NULL, prior_state TEXT NOT NULL CHECK(prior_state IN ('retry','failed')),
 attempts INTEGER NOT NULL, prior_updated_at INTEGER NOT NULL,
 max_attempts_before INTEGER NOT NULL, max_attempts_after INTEGER NOT NULL,
 actor TEXT NOT NULL CHECK(length(actor)=78 AND substr(actor,1,14)='admin-session:' AND substr(actor,15) NOT GLOB '*[^a-f0-9]*'),
 retried_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS site_release_outbox_retry_task ON site_release_outbox_retry_events(task_id,retried_at);

-- Immutable association with the exact approved publication. Do not enqueue a
-- pre-existing visible product, including the frozen revision-0 default IDs.
CREATE TRIGGER IF NOT EXISTS site_release_outbox_exact_insert_v1 BEFORE INSERT ON site_release_outbox
WHEN NOT EXISTS(
 SELECT 1 FROM site_release_requests r JOIN site_versions v ON v.revision=r.published_revision
 JOIN json_each(r.content,'$.products') p
 WHERE r.id=NEW.release_id AND r.kind='site' AND r.status='published' AND r.post_publish_state='pending_c4'
 AND r.published_revision=r.base_revision+1 AND v.revision=NEW.site_revision AND v.content=r.content
 AND r.fingerprint=NEW.release_fingerprint
 AND length(r.approved_by)=78 AND substr(r.approved_by,1,14)='admin-session:'
 AND length(r.decided_by)=78 AND substr(r.decided_by,1,14)='admin-session:'
 AND substr(r.approved_by,15) NOT GLOB '*[^a-f0-9]*' AND substr(r.decided_by,15) NOT GLOB '*[^a-f0-9]*'
 AND length(r.created_by)=78 AND substr(r.created_by,1,14)='admin-session:' AND substr(r.created_by,15) NOT GLOB '*[^a-f0-9]*'
 AND r.created_at>=0 AND r.approved_at>=r.created_at AND r.decided_at>=r.approved_at
 AND json_extract(p.value,'$.id')=NEW.product_id AND json_extract(p.value,'$.visible')=1
 AND json(p.value)=json(NEW.product_json)
 AND (NEW.kind<>'gallery' OR COALESCE(json_array_length(p.value,'$.images'),0)<=1)
 AND ((r.base_revision=0 AND r.base_content IS NULL AND NEW.product_id NOT IN ('lattafa-yara','lattafa-asad','redmi-buds-6-play','apple-usb-c-20w'))
 OR (r.base_content IS NOT NULL AND EXISTS(SELECT 1 FROM site_versions b WHERE b.revision=r.base_revision AND b.content=r.base_content)
 AND ((json_type(r.base_content,'$.products') IS NULL AND NEW.product_id NOT IN ('lattafa-yara','lattafa-asad','redmi-buds-6-play','apple-usb-c-20w')) OR (json_type(r.base_content,'$.products')='array' AND NOT EXISTS(SELECT 1 FROM json_each(r.base_content,'$.products') b WHERE json_extract(b.value,'$.id')=NEW.product_id AND json_extract(b.value,'$.visible')=1)))))
) BEGIN SELECT RAISE(ABORT,'OUTBOX_EXACT_RELEASE_REQUIRED'); END;

CREATE TRIGGER IF NOT EXISTS site_release_outbox_immutable_v1 BEFORE UPDATE ON site_release_outbox
WHEN NEW.id IS NOT OLD.id OR NEW.release_id IS NOT OLD.release_id OR NEW.product_id IS NOT OLD.product_id
 OR NEW.kind IS NOT OLD.kind OR NEW.site_revision IS NOT OLD.site_revision OR NEW.release_fingerprint IS NOT OLD.release_fingerprint
 OR NEW.product_json IS NOT OLD.product_json OR NEW.created_at IS NOT OLD.created_at OR NEW.attempts<OLD.attempts
 OR NEW.max_attempts<OLD.max_attempts OR OLD.state IN ('done','skipped')
BEGIN SELECT RAISE(ABORT,'OUTBOX_IMMUTABLE'); END;

CREATE TRIGGER IF NOT EXISTS site_release_outbox_on_publish_v1 AFTER INSERT ON site_versions
WHEN EXISTS(SELECT 1 FROM site_release_requests r WHERE r.published_revision=NEW.revision AND r.content=NEW.content
 AND r.kind='site' AND r.status='published' AND r.post_publish_state='pending_c4')
BEGIN
 INSERT INTO site_release_outbox(id,release_id,product_id,kind,site_revision,release_fingerprint,product_json,available_at,created_at,updated_at)
 SELECT r.id||':'||json_extract(p.value,'$.id')||':'||k.value,r.id,json_extract(p.value,'$.id'),k.value,
 NEW.revision,r.fingerprint,p.value,r.decided_at,r.decided_at,r.decided_at
 FROM site_release_requests r JOIN json_each(r.content,'$.products') p CROSS JOIN json_each('["creative","seo","gallery"]') k
 WHERE r.published_revision=NEW.revision AND r.content=NEW.content AND r.kind='site' AND r.status='published' AND r.post_publish_state='pending_c4'
 AND json_extract(p.value,'$.visible')=1
 AND (k.value<>'gallery' OR COALESCE(json_array_length(p.value,'$.images'),0)<=1)
 AND ((r.base_revision=0 AND r.base_content IS NULL AND json_extract(p.value,'$.id') NOT IN ('lattafa-yara','lattafa-asad','redmi-buds-6-play','apple-usb-c-20w'))
 OR (r.base_content IS NOT NULL AND ((json_type(r.base_content,'$.products') IS NULL AND json_extract(p.value,'$.id') NOT IN ('lattafa-yara','lattafa-asad','redmi-buds-6-play','apple-usb-c-20w')) OR (json_type(r.base_content,'$.products')='array' AND NOT EXISTS(SELECT 1 FROM json_each(r.base_content,'$.products') b
 WHERE json_extract(b.value,'$.id')=json_extract(p.value,'$.id') AND json_extract(b.value,'$.visible')=1)))));
END;

CREATE TRIGGER IF NOT EXISTS site_release_outbox_no_delete_v1 BEFORE DELETE ON site_release_outbox
BEGIN SELECT RAISE(ABORT,'OUTBOX_HISTORY_REQUIRED'); END;
CREATE TRIGGER IF NOT EXISTS site_release_outbox_retry_no_update_v1 BEFORE UPDATE ON site_release_outbox_retry_events
BEGIN SELECT RAISE(ABORT,'OUTBOX_RETRY_HISTORY_REQUIRED'); END;
CREATE TRIGGER IF NOT EXISTS site_release_outbox_retry_no_delete_v1 BEFORE DELETE ON site_release_outbox_retry_events
BEGIN SELECT RAISE(ABORT,'OUTBOX_RETRY_HISTORY_REQUIRED'); END;

-- Backfill scan checkpoint only: a damaged legacy receipt must not prevent
-- later legitimate receipts being examined. No approval/task is inferred.
CREATE TABLE IF NOT EXISTS site_release_outbox_backfill_checks(
 release_id TEXT PRIMARY KEY,release_fingerprint TEXT NOT NULL,
 checked_at INTEGER NOT NULL,recheck_at INTEGER NOT NULL,
 reason TEXT NOT NULL CHECK(length(reason)<=300)
);
-- SQLite REPLACE may delete without firing delete triggers when recursive
-- triggers are off. A duplicate task is always idempotent, never replacement.
CREATE TRIGGER IF NOT EXISTS site_release_outbox_no_replace_v1 BEFORE INSERT ON site_release_outbox
WHEN EXISTS(SELECT 1 FROM site_release_outbox o WHERE o.id=NEW.id OR (o.release_id=NEW.release_id AND o.product_id=NEW.product_id AND o.kind=NEW.kind))
BEGIN SELECT RAISE(IGNORE); END;
CREATE TRIGGER IF NOT EXISTS site_release_outbox_retry_no_replace_v1 BEFORE INSERT ON site_release_outbox_retry_events
WHEN EXISTS(SELECT 1 FROM site_release_outbox_retry_events e WHERE e.id=NEW.id)
BEGIN SELECT RAISE(ABORT,'OUTBOX_RETRY_HISTORY_REQUIRED'); END;
