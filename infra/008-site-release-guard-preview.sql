-- Preview only, AFTER 005. Read-only legacy deployments may remain accessible;
-- old Workers and direct legacy editor writes cannot change published content.
-- Existing site versions/guides are neither rewritten nor deleted.
CREATE TABLE IF NOT EXISTS seo_guides (
 id TEXT PRIMARY KEY, slug TEXT UNIQUE NOT NULL, title TEXT NOT NULL, summary TEXT NOT NULL,
 body_html TEXT NOT NULL, product_ids_json TEXT NOT NULL DEFAULT '[]',
 faq_json TEXT NOT NULL DEFAULT '[]', updated_at INTEGER NOT NULL
);
CREATE TRIGGER IF NOT EXISTS site_release_guard_insert_v1 BEFORE INSERT ON site_versions
WHEN NOT EXISTS (
 SELECT 1 FROM site_release_requests r WHERE r.kind='site' AND r.status='published'
 AND r.published_revision=NEW.revision AND r.base_revision=NEW.revision-1
 AND r.base_revision=COALESCE((SELECT MAX(revision) FROM site_versions),0)
 AND r.base_content IS (SELECT content FROM site_versions ORDER BY revision DESC LIMIT 1)
 AND r.content=NEW.content AND r.approved_at>0 AND r.decided_at>=r.approved_at
 AND length(r.approved_by)=78 AND substr(r.approved_by,1,14)='admin-session:'
 AND length(r.decided_by)=78 AND substr(r.decided_by,1,14)='admin-session:'
) BEGIN SELECT RAISE(ABORT,'MC_EXACT_SITE_RELEASE_REQUIRED'); END;
CREATE TRIGGER IF NOT EXISTS site_release_guard_update_v1 BEFORE UPDATE ON site_versions
BEGIN SELECT RAISE(ABORT,'MC_SITE_HISTORY_IMMUTABLE'); END;
CREATE TRIGGER IF NOT EXISTS site_release_guard_delete_v1 BEFORE DELETE ON site_versions
BEGIN SELECT RAISE(ABORT,'MC_SITE_HISTORY_IMMUTABLE'); END;
CREATE TRIGGER IF NOT EXISTS guide_release_guard_insert_v1 BEFORE INSERT ON seo_guides
WHEN NOT EXISTS (
 SELECT 1 FROM site_release_requests r WHERE r.kind='guide' AND r.status='published'
 AND r.decided_at=NEW.updated_at AND r.approved_at>0 AND r.decided_at>=r.approved_at
 AND length(r.approved_by)=78 AND substr(r.approved_by,1,14)='admin-session:'
 AND length(r.decided_by)=78 AND substr(r.decided_by,1,14)='admin-session:'
 AND json_extract(r.proposal_json,'$.id')=NEW.id AND json_extract(r.content,'$.slug')=NEW.slug
 AND NOT EXISTS(SELECT 1 FROM seo_guides g WHERE g.id=NEW.id AND g.slug<>NEW.slug)
 AND ((r.guide_base_json IS NULL AND NOT EXISTS(SELECT 1 FROM seo_guides g WHERE g.slug=NEW.slug))
 OR EXISTS(SELECT 1 FROM seo_guides g WHERE g.slug=NEW.slug
  AND json_extract(r.guide_base_json,'$.id')=g.id
  AND json_extract(r.guide_base_json,'$.slug')=g.slug
  AND json_extract(r.guide_base_json,'$.title')=g.title
  AND json_extract(r.guide_base_json,'$.summary')=g.summary
  AND json_extract(r.guide_base_json,'$.body_html')=g.body_html
  AND json_extract(r.guide_base_json,'$.product_ids_json')=g.product_ids_json
  AND json_extract(r.guide_base_json,'$.faq_json')=g.faq_json
  AND json_extract(r.guide_base_json,'$.updated_at')=g.updated_at))
 AND json_extract(r.content,'$.title')=NEW.title AND json_extract(r.content,'$.summary')=NEW.summary
 AND json_extract(r.content,'$.bodyHtml')=NEW.body_html
 AND json_extract(r.content,'$.faq')=json(NEW.faq_json)
 AND (SELECT json_group_array(json_extract(p.value,'$.id')) FROM json_each(r.content,'$.products') p)=json(NEW.product_ids_json)
 AND r.base_revision=COALESCE((SELECT MAX(revision) FROM site_versions),0)
 AND r.base_content IS (SELECT content FROM site_versions ORDER BY revision DESC LIMIT 1)
) BEGIN SELECT RAISE(ABORT,'MC_EXACT_GUIDE_RELEASE_REQUIRED'); END;
CREATE TRIGGER IF NOT EXISTS guide_release_guard_update_v1 BEFORE UPDATE ON seo_guides
WHEN NEW.id<>OLD.id OR NEW.slug<>OLD.slug OR NOT EXISTS (
 SELECT 1 FROM site_release_requests r WHERE r.kind='guide' AND r.status='published'
 AND r.decided_at=NEW.updated_at AND r.approved_at>0 AND r.decided_at>=r.approved_at
 AND length(r.approved_by)=78 AND substr(r.approved_by,1,14)='admin-session:'
 AND length(r.decided_by)=78 AND substr(r.decided_by,1,14)='admin-session:'
 AND json_extract(r.content,'$.slug')=NEW.slug
 AND json_extract(r.content,'$.title')=NEW.title AND json_extract(r.content,'$.summary')=NEW.summary
 AND json_extract(r.content,'$.bodyHtml')=NEW.body_html
 AND json_extract(r.content,'$.faq')=json(NEW.faq_json)
 AND (SELECT json_group_array(json_extract(p.value,'$.id')) FROM json_each(r.content,'$.products') p)=json(NEW.product_ids_json)
 AND r.base_revision=COALESCE((SELECT MAX(revision) FROM site_versions),0)
 AND r.base_content IS (SELECT content FROM site_versions ORDER BY revision DESC LIMIT 1)
 AND json_extract(r.guide_base_json,'$.id')=OLD.id
 AND json_extract(r.guide_base_json,'$.slug')=OLD.slug
 AND json_extract(r.guide_base_json,'$.title')=OLD.title
 AND json_extract(r.guide_base_json,'$.summary')=OLD.summary
 AND json_extract(r.guide_base_json,'$.body_html')=OLD.body_html
 AND json_extract(r.guide_base_json,'$.product_ids_json')=OLD.product_ids_json
 AND json_extract(r.guide_base_json,'$.faq_json')=OLD.faq_json
 AND json_extract(r.guide_base_json,'$.updated_at')=OLD.updated_at
) BEGIN SELECT RAISE(ABORT,'MC_EXACT_GUIDE_RELEASE_REQUIRED'); END;
CREATE TRIGGER IF NOT EXISTS guide_release_guard_delete_v1 BEFORE DELETE ON seo_guides
BEGIN SELECT RAISE(ABORT,'MC_GUIDE_HISTORY_IMMUTABLE'); END;
