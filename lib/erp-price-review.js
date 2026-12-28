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
 ${manual?`CASE WHEN s.note='browser-manual' THEN EXISTS(SELECT 1 FROM browser_manual_checks c WHERE c.id=h.observation_id AND c.availability='available' AND EXISTS(SELECT 1 FROM affiliate_release_links l WHERE l.scope='catalog' AND l.key=c.product_id AND l.product_id=c.product_id AND l.link=c.affiliate_link AND l.listing=c.reference_listing AND l.verified_at>unixepoch()*1000-2592000000 AND l.verified_at<=unixepoch()*1000+999)) ELSE 1 END`:`CASE WHEN s.note='browser-manual' THEN 0 ELSE 1 END`} AS manual_valid,
 ${manual?`(SELECT l.snapshot FROM browser_manual_checks c JOIN affiliate_release_links l ON l.scope='catalog' AND l.key=c.product_id AND l.product_id=c.product_id AND l.link=c.affiliate_link AND l.listing=c.reference_listing WHERE c.id=h.observation_id)`:'NULL'} AS manual_snapshot
 FROM (${lim}) d LEFT JOIN offer_price_history h ON h.observation_id=d.id AND h.product_id=d.reference_id AND h.affiliate_link=d.input_summary
 LEFT JOIN offer_price_sources s ON s.observation_id=h.observation_id
 LEFT JOIN erp_price_review_audit a ON a.decision_id=d.id`;

// DDL lives only in the explicit migration. Reject incomplete installations.
export async function ensurePriceReview(db){
 const schema=await db.prepare(`SELECT COUNT(*) n FROM sqlite_master WHERE
 (type='table' AND name='erp_price_review_audit') OR (type='trigger' AND name IN
 ('erp_price_observation_pending_v1','erp_price_requires_receipt_v1','erp_price_no_agent_approved_insert_v1',
  'erp_price_review_final_v1','erp_price_source_requires_receipt_v1'))`).first();
 if(schema?.n!==6)throw Error('ERP_REVIEW_SCHEMA_REQUIRED');
}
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
 else if(row.obs_note==='browser-manual'&&(!row.manual_valid||row.manual_snapshot!==JSON.stringify([p.name,p.category,p.description,p.link])||q.executor!=='browser_manual'||q.evidenceMethod!=='human_confirmation'||q.condition!=='regular'))reason=q?.condition==='pix'?'Preço Pix condicional: confira o preço regular antes de aprovar.':'Identidade manual alterada ou sem evidência.';
 else if(!Number.isSafeInteger(checkedAt)||checkedAt>now||checkedAt<=now-ttl)reason='Cotação desatualizada. Faça nova conferência.';
 else if(row.newer)reason='Existe uma conferência mais recente. Revise a nova cotação.';
 return {eligible:!reason,reason,checkedAt,source,amount,link,expiresAt:Number.isSafeInteger(checkedAt)?checkedAt+ttl:null};
}
const stateFields=['id','agent_name','department','reference_id','input_summary','decision_json','confidence_score','outcome_status','feedback_notes','created_at','obs_id','obs_amount','obs_time','obs_source','obs_url','obs_note','obs_updated','newer','manual_valid','manual_snapshot'];
async function annotate(row,site,now){
 if(row.department!=='pricing'||row.outcome_status!=='pending')return row.audit_actor?{...row,reviewAudit:{actor:row.audit_actor,reviewedAt:row.audit_time,decision:row.audit_decision,fingerprint:row.audit_fingerprint}}:row;
 return {...row,priceReview:{...evidence(row,site,now),fingerprint:await hash([site.revision,...stateFields.map(k=>row[k]??null)])}};
}
async function hasManual(db){try{return !!(await db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='browser_manual_checks'").first());}catch{return false;}}
export async function priceReviewRows(db,site,now=Date.now(),exactId=null){
 const q=db.prepare(selectRows(exactId?'SELECT * FROM decision_logs WHERE id=?':recent,await hasManual(db)));
 const {results}=await (exactId?q.bind(exactId):q).all();
 return Promise.all(results.map(row=>annotate(row,site,now)));
}
export function validReviewSelection(rows){
 return Array.isArray(rows)&&rows.length>=1&&rows.length<=30&&new Set(rows.map(r=>r?.id)).size===rows.length&&
 rows.every(r=>typeof r?.id==='string'&&r.id.length>0&&r.id.length<=128&&/^[a-f0-9]{64}$/.test(r.fingerprint||''));
}

// Re-read and compare the full visible snapshot again inside the D1 batch.
// All selected rows must be current, still visible in the list, and unchanged.
export async function decidePriceSelection(db,rows,{actor,decision='approved',now=Date.now(),exact=false}={}){
 if(!validReviewSelection(rows)||(exact&&rows.length!==1)||!['approved','rejected'].includes(decision)||!/^admin-session:[a-f0-9]{64}$/.test(actor||''))return {status:400};
 await ensurePriceReview(db);
 const site=await readSite(db),visible=await priceReviewRows(db,site,now,exact?rows[0].id:null);
 const validated=rows.map(r=>visible.find(x=>x.id===r.id&&x.priceReview?.fingerprint===r.fingerprint));
 if(validated.some(x=>!x||(exact&&x.obs_note!=='browser-manual')||(decision==='approved'&&!x.priceReview.eligible)))return {status:409};
 if(decision==='approved'&&new Set(validated.map(x=>x.reference_id)).size!==validated.length)return {status:409};
 const snapshots=JSON.stringify(validated.map(x=>({...Object.fromEntries(stateFields.map(k=>[k,x[k]??null])),fingerprint:x.priceReview.fingerprint})));
 const batch=crypto.randomUUID();
 const equality=stateFields.map(k=>`r.${k} IS json_extract(j.value,'$.${k}')`).join(' AND ');
 const ttl="CASE WHEN r.obs_source='official' THEN 3600000 ELSE 86400000 END";
 const current=decision==='approved'? `AND r.obs_time<=? AND r.obs_time>MAX(?,unixepoch()*1000)-(${ttl}) AND r.newer=0 AND r.manual_valid=1`:'';
 const sql=`WITH visible AS MATERIALIZED (${selectRows(exact?'SELECT * FROM decision_logs WHERE id=?':recent,await hasManual(db))}),
 selected AS MATERIALIZED (SELECT r.*,json_extract(j.value,'$.fingerprint') AS fingerprint
 FROM visible r JOIN json_each(?) j ON r.id=json_extract(j.value,'$.id')
 WHERE r.department='pricing' AND r.outcome_status='pending' AND ${equality} ${current}
 AND NOT EXISTS(SELECT 1 FROM erp_price_review_audit a WHERE a.decision_id=r.id))
 INSERT INTO erp_price_review_audit(decision_id,batch_id,decision,fingerprint,actor,reviewed_at,site_revision,product_id,affiliate_link,amount,source,checked_at)
 SELECT id,?,?,fingerprint,?,?,?,reference_id,input_summary,obs_amount,obs_source,obs_time FROM selected
 WHERE (SELECT count(*) FROM selected)=? AND COALESCE((SELECT MAX(revision) FROM site_versions),0)=?`;
 const [audit,updated]=await db.batch([
  db.prepare(sql).bind(...(exact?[rows[0].id]:[]),snapshots,...(decision==='approved'?[now,now]:[]),batch,decision,actor,now,site.revision,rows.length,site.revision),
  db.prepare(`UPDATE decision_logs SET outcome_status=?,feedback_notes=?,evaluated_at=datetime(?/1000,'unixepoch')
    WHERE id IN (SELECT decision_id FROM erp_price_review_audit WHERE batch_id=?) AND outcome_status='pending'`)
    .bind(decision,decision==='approved'?'Aprovação humana da cotação exata no ERP':'Recusada pela administração no ERP',now,batch),
  ...(decision==='approved'?[db.prepare(`UPDATE offer_price_sources SET reference_url=(SELECT affiliate_link FROM erp_price_review_audit a
   WHERE a.batch_id=? AND a.decision_id=offer_price_sources.observation_id)
   WHERE observation_id IN(SELECT decision_id FROM erp_price_review_audit WHERE batch_id=? AND decision='approved')`).bind(batch,batch)]:[])
 ]);
 return audit.meta.changes===rows.length&&updated.meta.changes===rows.length?{status:200,count:rows.length}:{status:409};
}
