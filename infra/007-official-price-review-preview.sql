-- Preview only. Keep monitor evidence separate from release; no backfill or history modifications.
CREATE TRIGGER IF NOT EXISTS official_price_observation_pending_v1 AFTER INSERT ON offer_price_sources
 WHEN NEW.note='official-monitor'
 BEGIN
   UPDATE offer_price_sources SET reference_url='' WHERE observation_id=NEW.observation_id AND reference_url<>'';
   INSERT OR IGNORE INTO decision_logs(id,agent_name,department,reference_id,input_summary,decision_json,confidence_score,outcome_status)
   SELECT h.observation_id,'priceintel','pricing',h.product_id,h.affiliate_link,
    json_object('amount',h.amount,'source',NEW.source,'observation',h.observation_id,'collector',NEW.note),0,'pending'
    FROM offer_price_history h WHERE h.observation_id=NEW.observation_id;
 END;

CREATE TRIGGER IF NOT EXISTS official_price_source_requires_receipt_v1 BEFORE UPDATE OF reference_url ON offer_price_sources
 WHEN NEW.note='official-monitor' AND NEW.reference_url<>'' AND
 NOT EXISTS(SELECT 1 FROM erp_price_review_audit a JOIN offer_price_history h ON h.observation_id=a.decision_id
  WHERE a.decision_id=NEW.observation_id AND a.decision='approved' AND a.affiliate_link=NEW.reference_url
  AND a.source='official' AND a.product_id=h.product_id AND a.amount=h.amount AND a.checked_at=h.checked_at)
 BEGIN SELECT RAISE(ABORT,'ERP_EXACT_OFFICIAL_OBSERVATION_REQUIRED'); END;
