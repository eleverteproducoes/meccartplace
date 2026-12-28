import {readSite} from './site.js';
import {MAX_CENTS} from '../assets/finance-model.js';
import {partnerOf} from './erp.js';

export const ERP_REVIEW_PREVIEW='https://feature-control-theme.meccartplace.pages.dev';
const autoNotes=['win-collector','erp-orchestrator','browser-manual'];
const sources=new Set(['mercadolivre','magalu','facebook','official']);
const hour=3600000;
const reviewColumns='d.id,d.agent_name,d.department,d.reference_id,d.input_summary,d.decision_json,d.confidence_score,d.outcome_status,d.feedback_notes,d.created_at';
const recent="SELECT * FROM decision_logs ORDER BY created_at DESC,id DESC LIMIT 30";
const selectRows=(lim,manual=false)=>`SELECT ${reviewColumns},h.observation_id AS obs_id,h.amount AS obs_amount,h.checked_at AS obs_time,
 s.source AS obs_source,s.reference_url AS obs_url,s.note AS obs_note,s.updated_at AS obs_updated,
 a.actor AS audit_actor,a.reviewed_at AS audit_time,a.decision AS audit_decision,a.fingerprint AS audit_fingerprint,
 EXISTS(SELECT 1 FROM offer_price_history newer WHERE newer.product_id=d.reference_id AND newer.affiliate_link=d.input_summary
   AND (newer.checked_at>h.checked_at OR (newer.checked_at=h.checked_at AND newer.observation_id>h.observation_id))) ${manual?`OR EXISTS(SELECT 1 FROM browser_manual_checks c WHERE c.product_id=d.reference_id AND c.affiliate_link=d.input_summary AND c.availability<>'available' AND c.checked_at>=h.checked_at)`:''} AS newer,
 ${manual?`CASE WHEN s.note='browser-manual' THEN EXISTS(SELECT 1 FROM browser_manual_checks c WHERE c.id=h.observation_id AND c.availability='available' AND c.reference_listing=COALESCE((SELECT l.listing FROM affiliate_release_links l WHERE l.scope='catalog' AND l.key=c.product_id AND l.link=c.affiliate_link),c.affiliate_link)) ELSE 1 END`:`CASE WHEN s.note='browser-manual' THEN 0 ELSE 1 END`} AS manual_valid
 FROM (${lim}) d LEFT JOIN offer_price_history h ON h.observation_id=d.id AND h.product_id=d.reference_id AND h.affiliate_link=d.input_summary
 LEFT JOIN offer_price_sources s ON s.observation_id=h.observation_id
 LEFT JOIN erp_price_review_audit a ON a.decision_id=d.id`;

export const reviewSchema=[
 `CREATE TABLE IF NOT EXISTS erp_price_review_audit(
 decision_id TEXT PRIMARY KEY,batch_id TEXT NOT NULL,decision TEXT NOT NULL CHECK(decision IN ('approved','rejected')),
 fingerprint TEXT NOT NULL,actor TEXT NOT NULL,reviewed_at INTEGER NOT NULL,site_revision INTEGER NOT NULL,
 product_id TEXT,affiliate_link TEXT,amount INTEGER,source TEXT,checked_at INTEGER)`,
 // Also protect a Worker using the old SQL. A new observation never inherits a previous approval.
 `CREATE TRIGGER IF NOT EXISTS erp_price_observation_pending_v1 AFTER INSERT ON offer_price_sources
 WHEN NEW.note IN ('win-collector','erp-orchestrator')
 BEGIN
   UPDATE offer_price_sources SET reference_url='' WHERE observation_id=NEW.observation_id AND reference_url<>'';
   INSERT OR IGNORE INTO decision_logs(id,agent_name,department,reference_id,input_summary,decision_json,confidence_score,outcome_status)
   SELECT h.observation_id,'priceintel','pricing',h.product_id,h.affiliate_link,
    json_object('amount',h.amount,'source',NEW.source,'observation',h.observation_id,'collector',NEW.note),0,'pending'
    FROM offer_price_history h WHERE h.observation_id=NEW.observation_id;
 END`,
 `CREATE TRIGGER IF NOT EXISTS erp_price_requires_receipt_v1 BEFORE UPDATE OF outcome_status ON decision_logs
 WHEN OLD.department='pricing' AND OLD.outcome_status<>'approved' AND NEW.outcome_status='approved'
 AND NOT EXISTS(SELECT 1 FROM erp_price_review_audit a WHERE a.decision_id=OLD.id AND a.decision='approved'
   AND a.product_id=OLD.reference_id AND a.affiliate_link=OLD.input_summary
   AND json_valid(OLD.decision_json) AND a.amount=json_extract(OLD.decision_json,'$.amount')
   AND a.source=json_extract(OLD.decision_json,'$.source'))
 BEGIN SELECT RAISE(ABORT,'ERP_HUMAN_APPROVAL_REQUIRED'); END`,
 `CREATE TRIGGER IF NOT EXISTS erp_price_no_agent_approved_insert_v1 BEFORE INSERT ON decision_logs
 WHEN NEW.department='pricing' AND NEW.outcome_status='approved' AND COALESCE(NEW.agent_name,'')<>'owner'
 BEGIN SELECT RAISE(ABORT,'ERP_HUMAN_APPROVAL_REQUIRED'); END`,
 `CREATE TRIGGER IF NOT EXISTS erp_price_review_final_v1 BEFORE UPDATE OF outcome_status ON decision_logs
 WHEN OLD.department='pricing' AND OLD.outcome_status IN ('approved','rejected') AND NEW.outcome_status<>OLD.outcome_status
 AND EXISTS(SELECT 1 FROM erp_price_review_audit a WHERE a.decision_id=OLD.id)
 BEGIN SELECT RAISE(ABORT,'ERP_REVIEW_ALREADY_DECIDED'); END`,
 `CREATE TRIGGER IF NOT EXISTS erp_price_source_requires_receipt_v1 BEFORE UPDATE OF reference_url ON offer_price_sources
 WHEN NEW.note IN ('win-collector','erp-orchestrator') AND NEW.reference_url<>'' AND
 NOT EXISTS(SELECT 1 FROM erp_price_review_audit a WHERE a.decision_id=NEW.observation_id AND a.decision='approved' AND a.affiliate_link=NEW.reference_url)
 BEGIN SELECT RAISE(ABORT,'ERP_EXACT_OBSERVATION_REQUIRED'); END`
];
export async function ensurePriceReview(db){await db.batch(reviewSchema.map(sql=>db.prepare(sql)));}
function json(s){try{return JSON.parse(s)}catch{return null}}
async function hash(x){return [...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(x))))].map(b=>b.toString(16).padStart(2,'0')).join('')}
function evidence(row,site,now){
 const p=site.products.find(p=>p.id===row.reference_id&&p.visible),q=json(row.decision_json);
 const checkedAt=row.obs_time,source=row.obs_source,amount=row.obs_amount,link=p?.link||'';
 const ttl=source==='official'?hour:24*hour;
 let reason='';
 if(!p||link!==row.input_summary||!partnerOf(link))reason='Produto, anúncio ou link mudou.';
 else if(!q||q.observation!==row.id||row.obs_id!==row.id||q.amount!==amount||q.source!==source||q.collector!==row.obs_note||
 !sources.has(source)||!autoNotes.includes(row.obs_note)||!Number.isSafeInteger(amount)||amount<=0||amount>MAX_CENTS||row.obs_url!==''
 ||(source!=='official'&&source!==partnerOf(link)))reason='Cotação original ou fonte não confirmada.';
 else if(row.obs_note==='browser-manual'&&(!row.manual_valid||q.executor!=='browser_manual'||q.evidenceMethod!=='human_confirmation'||q.condition!=='regular'))reason=q?.condition==='pix'?'Preço Pix condicional: confira o preço regular antes de aprovar.':'Identidade manual alterada ou sem evidência.';
 else if(!Number.isSafeInteger(checkedAt)||checkedAt>now||checkedAt<=now-ttl)reason='Cotação desatualizada. Faça nova conferência.';
 else if(row.newer)reason='Existe uma conferência mais recente. Revise a nova cotação.';
 return {eligible:!reason,reason,checkedAt,source,amount,link,expiresAt:Number.isSafeInteger(checkedAt)?checkedAt+ttl:null};
}
const stateFields=['id','agent_name','department','reference_id','input_summary','decision_json','confidence_score','outcome_status','feedback_notes','created_at','obs_id','obs_amount','obs_time','obs_source','obs_url','obs_note','obs_updated','newer','manual_valid'];
async function annotate(row,site,now){
 if(row.department!=='pricing'||row.outcome_status!=='pending')return row.audit_actor?{...row,reviewAudit:{actor:row.audit_actor,reviewedAt:row.audit_time,decision:row.audit_decision,fingerprint:row.audit_fingerprint}}:row;
 return {...row,priceReview:{...evidence(row,site,now),fingerprint:await hash([site.revision,...stateFields.map(k=>row[k]??null)])}};
}
async function hasManual(db){try{return !!(await db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='browser_manual_checks'").first());}catch{return false;}}
export async function priceReviewRows(db,site,now=Date.now()){
 const {results}=await db.prepare(selectRows(recent,await hasManual(db))).all();
 return Promise.all(results.map(row=>annotate(row,site,now)));
}
export function validReviewSelection(rows){
 return Array.isArray(rows)&&rows.length>=1&&rows.length<=30&&new Set(rows.map(r=>r?.id)).size===rows.length&&
 rows.every(r=>typeof r?.id==='string'&&r.id.length>0&&r.id.length<=128&&/^[a-f0-9]{64}$/.test(r.fingerprint||''));
}

// Re-read and compare the full visible snapshot again inside the D1 batch.
// All selected rows must be current, still visible in the list, and unchanged.
export async function decidePriceSelection(db,rows,{actor,decision='approved',now=Date.now()}={}){
 if(!validReviewSelection(rows)||!['approved','rejected'].includes(decision)||!/^admin-session:[a-f0-9]{64}$/.test(actor||''))return {status:400};
 await ensurePriceReview(db);
 const site=await readSite(db),visible=await priceReviewRows(db,site,now);
 const validated=rows.map(r=>visible.find(x=>x.id===r.id&&x.priceReview?.fingerprint===r.fingerprint));
 if(validated.some(x=>!x||(decision==='approved'&&!x.priceReview.eligible)))return {status:409};
 if(decision==='approved'&&new Set(validated.map(x=>x.reference_id)).size!==validated.length)return {status:409};
 const snapshots=JSON.stringify(validated.map(x=>({...Object.fromEntries(stateFields.map(k=>[k,x[k]??null])),fingerprint:x.priceReview.fingerprint})));
 const batch=crypto.randomUUID();
 const equality=stateFields.map(k=>`r.${k} IS json_extract(j.value,'$.${k}')`).join(' AND ');
 const ttl="CASE WHEN r.obs_source='official' THEN 3600000 ELSE 86400000 END";
 const current=decision==='approved'? `AND r.obs_time<=? AND r.obs_time>MAX(?,unixepoch()*1000)-(${ttl}) AND r.newer=0`:'';
 const sql=`WITH visible AS MATERIALIZED (${selectRows(recent,await hasManual(db))}),
 selected AS MATERIALIZED (SELECT r.*,json_extract(j.value,'$.fingerprint') AS fingerprint
 FROM visible r JOIN json_each(?) j ON r.id=json_extract(j.value,'$.id')
 WHERE r.department='pricing' AND r.outcome_status='pending' AND ${equality} ${current}
 AND NOT EXISTS(SELECT 1 FROM erp_price_review_audit a WHERE a.decision_id=r.id))
 INSERT INTO erp_price_review_audit(decision_id,batch_id,decision,fingerprint,actor,reviewed_at,site_revision,product_id,affiliate_link,amount,source,checked_at)
 SELECT id,?,?,fingerprint,?,?,?,reference_id,input_summary,obs_amount,obs_source,obs_time FROM selected
 WHERE (SELECT count(*) FROM selected)=? AND COALESCE((SELECT MAX(revision) FROM site_versions),0)=?`;
 const [audit,updated]=await db.batch([
  db.prepare(sql).bind(snapshots,...(decision==='approved'?[now,now]:[]),batch,decision,actor,now,site.revision,rows.length,site.revision),
  db.prepare(`UPDATE decision_logs SET outcome_status=?,feedback_notes=?,evaluated_at=datetime(?/1000,'unixepoch')
    WHERE id IN (SELECT decision_id FROM erp_price_review_audit WHERE batch_id=?) AND outcome_status='pending'`)
    .bind(decision,decision==='approved'?'Aprovação humana da cotação exata no ERP':'Recusada pela administração no ERP',now,batch),
  ...(decision==='approved'?[db.prepare(`UPDATE offer_price_sources SET reference_url=(SELECT affiliate_link FROM erp_price_review_audit a
   WHERE a.batch_id=? AND a.decision_id=offer_price_sources.observation_id)
   WHERE observation_id IN(SELECT decision_id FROM erp_price_review_audit WHERE batch_id=? AND decision='approved')`).bind(batch,batch)]:[])
 ]);
 return audit.meta.changes===rows.length&&updated.meta.changes===rows.length?{status:200,count:rows.length}:{status:409};
}
