-- Preview only; additive and idempotent. Apply explicitly before C2 deployment.
CREATE TABLE IF NOT EXISTS site_release_requests (
 id TEXT PRIMARY KEY,
 kind TEXT NOT NULL CHECK(kind IN ('site','guide')),
 source TEXT NOT NULL CHECK(source IN ('editor','proposal')),
 status TEXT NOT NULL CHECK(status IN ('draft','approved','published','discarded')),
 base_revision INTEGER NOT NULL CHECK(base_revision>=0),
 base_content TEXT,
 content TEXT NOT NULL CHECK(json_valid(content)),
 proposal_json TEXT,
 guide_base_json TEXT,
 fingerprint TEXT NOT NULL CHECK(length(fingerprint)=64),
 created_by TEXT NOT NULL,
 created_at INTEGER NOT NULL,
 approved_by TEXT,
 approved_at INTEGER,
 decided_by TEXT,
 decided_at INTEGER,
 published_revision INTEGER,
 post_publish_state TEXT NOT NULL DEFAULT 'not_required' CHECK(post_publish_state IN ('not_required','pending_c4')),
 CHECK((source='editor' AND kind='site' AND proposal_json IS NULL) OR (source='proposal' AND proposal_json IS NOT NULL)),
 CHECK(status NOT IN ('approved','published') OR (approved_by IS NOT NULL AND approved_at IS NOT NULL))
);
CREATE UNIQUE INDEX IF NOT EXISTS site_release_open_fingerprint ON site_release_requests(fingerprint) WHERE status IN ('draft','approved');
CREATE INDEX IF NOT EXISTS site_release_status ON site_release_requests(status,created_at DESC);
