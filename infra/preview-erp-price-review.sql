-- ONLY meccartplace-preview. Schema only; no existing records are changed.
CREATE TABLE IF NOT EXISTS erp_price_review_audit(
 decision_id TEXT PRIMARY KEY,batch_id TEXT NOT NULL,decision TEXT NOT NULL CHECK(decision IN ('approved','rejected')),
 fingerprint TEXT NOT NULL,actor TEXT NOT NULL,reviewed_at INTEGER NOT NULL,site_revision INTEGER NOT NULL,
 product_id TEXT,affiliate_link TEXT,amount INTEGER,source TEXT,checked_at INTEGER);

CREATE TRIGGER IF NOT EXISTS erp_price_observation_pending_v1 AFTER INSERT ON offer_price_sources
 WHEN NEW.note IN ('win-collector','erp-orchestrator')
 BEGIN
   UPDATE offer_price_sources SET reference_url='' WHERE observation_id=NEW.observation_id AND reference_url<>'';
   INSERT OR IGNORE INTO decision_logs(id,agent_name,department,reference_id,input_summary,decision_json,confidence_score,outcome_status)
   SELECT h.observation_id,'priceintel','pricing',h.product_id,h.affiliate_link,
    json_object('amount',h.amount,'source',NEW.source,'observation',h.observation_id,'collector',NEW.note),0,'pending'
    FROM offer_price_history h WHERE h.observation_id=NEW.observation_id;
 END;

CREATE TRIGGER IF NOT EXISTS erp_price_requires_receipt_v1 BEFORE UPDATE OF outcome_status ON decision_logs
 WHEN OLD.department='pricing' AND OLD.outcome_status<>'approved' AND NEW.outcome_status='approved'
 AND NOT EXISTS(SELECT 1 FROM erp_price_review_audit a WHERE a.decision_id=OLD.id AND a.decision='approved'
   AND a.product_id=OLD.reference_id AND a.affiliate_link=OLD.input_summary
   AND json_valid(OLD.decision_json) AND a.amount=json_extract(OLD.decision_json,'$.amount')
   AND a.source=json_extract(OLD.decision_json,'$.source'))
 BEGIN SELECT RAISE(ABORT,'ERP_HUMAN_APPROVAL_REQUIRED'); END;

CREATE TRIGGER IF NOT EXISTS erp_price_no_agent_approved_insert_v1 BEFORE INSERT ON decision_logs
 WHEN NEW.department='pricing' AND NEW.outcome_status='approved' AND COALESCE(NEW.agent_name,'')<>'owner'
 BEGIN SELECT RAISE(ABORT,'ERP_HUMAN_APPROVAL_REQUIRED'); END;

CREATE TRIGGER IF NOT EXISTS erp_price_review_final_v1 BEFORE UPDATE OF outcome_status ON decision_logs
 WHEN OLD.department='pricing' AND OLD.outcome_status IN ('approved','rejected') AND NEW.outcome_status<>OLD.outcome_status
 AND EXISTS(SELECT 1 FROM erp_price_review_audit a WHERE a.decision_id=OLD.id)
 BEGIN SELECT RAISE(ABORT,'ERP_REVIEW_ALREADY_DECIDED'); END;

CREATE TRIGGER IF NOT EXISTS erp_price_source_requires_receipt_v1 BEFORE UPDATE OF reference_url ON offer_price_sources
 WHEN NEW.note IN ('win-collector','erp-orchestrator') AND NEW.reference_url<>'' AND
 NOT EXISTS(SELECT 1 FROM erp_price_review_audit a WHERE a.decision_id=NEW.observation_id AND a.decision='approved' AND a.affiliate_link=NEW.reference_url)
 BEGIN SELECT RAISE(ABORT,'ERP_EXACT_OBSERVATION_REQUIRED'); END;
