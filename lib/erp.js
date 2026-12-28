import {ensureOfferHistory} from './offer-history.js';
export async function ensureErp(db){
 await ensureOfferHistory(db);
 await db.batch([
  "CREATE TABLE IF NOT EXISTS erp_sync(source TEXT PRIMARY KEY,at_ms INTEGER NOT NULL,total INTEGER NOT NULL,state TEXT NOT NULL)",
  "CREATE TABLE IF NOT EXISTS company_policies(policy_key TEXT PRIMARY KEY,policy_value TEXT NOT NULL,description TEXT,updated_at TEXT DEFAULT CURRENT_TIMESTAMP)",
  "INSERT OR IGNORE INTO company_policies(policy_key,policy_value,description) VALUES('price_max_age_hours','6','Intervalo de revisão em horas (1 a 24)')",
  "CREATE TABLE IF NOT EXISTS agent_tasks(id TEXT PRIMARY KEY,issued_by TEXT,department TEXT,task_type TEXT,reference_id TEXT,payload_json TEXT,priority INTEGER,status TEXT DEFAULT 'pending',attempts INTEGER DEFAULT 0,last_error TEXT,created_at TEXT DEFAULT CURRENT_TIMESTAMP,updated_at TEXT DEFAULT CURRENT_TIMESTAMP)",
  "CREATE TABLE IF NOT EXISTS decision_logs(id TEXT PRIMARY KEY,agent_name TEXT,department TEXT,task_id TEXT,reference_id TEXT,input_summary TEXT,decision_json TEXT,confidence_score REAL,outcome_status TEXT,feedback_notes TEXT,created_at TEXT DEFAULT CURRENT_TIMESTAMP,evaluated_at TEXT)",
  "CREATE TABLE IF NOT EXISTS store_trust_audits(product_id TEXT PRIMARY KEY,partner TEXT NOT NULL,store_name TEXT,store_url TEXT,trust_level TEXT NOT NULL,trust_score INTEGER NOT NULL DEFAULT 0,trust_label TEXT NOT NULL,signals_json TEXT,checked_at INTEGER NOT NULL)"
 ].map(sql=>db.prepare(sql)));
}
export function partnerOf(link){
 const u=URL.parse(link);
 if(!u||u.protocol!=='https:'||u.username||u.password||u.port)return null;
 const h=u.hostname;
 if(/(^|\.)(meli\.la|mercadolivre\.com\.br)$/.test(h))return 'mercadolivre';
 if(/(^|\.)(magazineluiza\.com\.br|magazinevoce\.com\.br|magalu\.com)$/.test(h))return 'magalu';
 if(/(^|\.)(facebook\.com|instagram\.com)$/.test(h))return 'facebook';
 return null;
}
export function evaluateStoreTrust(a,partner){
 const name=typeof a?.storeName==='string'?a.storeName.trim().slice(0,100):'';
 const mag=partner==='magalu'&&a?.soldByMagalu===true;
 const official=a?.isOfficial===true||mag;
 const medal=partner==='mercadolivre'&&typeof a?.medal==='string'?a.medal.toLowerCase():'';
 const storeName=name||(mag?'Magalu':'');
 const stock=a?.inStock===true;
 const unavailable=a?.inStock===false;
 const rating=typeof a?.rating==='number'&&a.rating<=5?a.rating:0;
 const therm=partner==='mercadolivre'&&[4,5].includes(a?.thermometer)?a.thermometer:0;
 const badge=official?45:/^(mercado[líi]+der\s*)?platinum$/.test(medal)?45:/^(mercado[líi]+der\s*)?gold$/.test(medal)?40:partner==='magalu'&&a?.deliveredByMagalu===true?25:0;
 const score=unavailable?0:!stock||!storeName||!(badge||therm)?null:Math.min(100,40+badge+(therm===5?15:therm===4?8:0)+(rating>=4.5?10:rating>=4?5:0));
 const level=score===null?'pendente':score>=80?'alta':score>=55?'media':'atencao';
 const label=unavailable?'Indisponível':level==='pendente'?'Reputação pendente':level==='alta'?'Sinais favoráveis':level==='media'?'Sinais moderados':'Atenção';
 return {storeName,level,label,score,signals:{official,therm,rating,unavailable}};
}
export function priceStatements(db,p,amount,source,note,now,audit,strict=false,observationId=crypto.randomUUID(),collectorMeta={}){
 const id=observationId,manual=source==='manual',browser=note==='browser-manual',trust=evaluateStoreTrust(audit,source);
 const meta=browser&&strict&&collectorMeta.executor==='browser_manual'&&collectorMeta.evidenceMethod==='human_confirmation'?{...collectorMeta}:['windows','termux','other'].includes(collectorMeta.executor)&&typeof collectorMeta.listingId==='string'&&/^[a-z0-9-]{1,30}$/i.test(collectorMeta.listingId)&&collectorMeta.evidenceMethod==='jsonld_offer'?
  {executor:collectorMeta.executor,listingId:collectorMeta.listingId,evidenceMethod:collectorMeta.evidenceMethod}:{};

 const rows=[
 db.prepare('INSERT INTO offer_price_history(product_id,affiliate_link,observation_id,amount,checked_at) VALUES(?,?,?,?,?)').bind(p.id,p.link,id,amount,now),
 db.prepare(`INSERT INTO offer_price_sources(observation_id,source,reference_url,note,updated_at)
 SELECT ?,?,CASE WHEN ?=1 OR (?=1 AND EXISTS(
  SELECT 1 FROM decision_logs
  WHERE department='pricing' AND reference_id=? AND input_summary=?
   AND outcome_status='approved'
   AND CASE WHEN json_valid(decision_json) THEN json_extract(decision_json,'$.amount') END=?
   AND created_at>=datetime('now','-'||COALESCE((SELECT policy_value FROM company_policies WHERE policy_key='price_max_age_hours'),'6')||' hours')
 )) THEN ? ELSE '' END,?,?`).bind(id,source,manual?1:0,strict?0:1,p.id,p.link,amount,p.link,note,now),
 db.prepare("UPDATE agent_tasks SET status='done',last_error=NULL,updated_at=datetime('now') WHERE department='pricing' AND task_type='confirm_offer_price' AND reference_id=? AND status IN ('pending','running','failed') AND CASE WHEN json_valid(payload_json) THEN json_extract(payload_json,'$.link')=? ELSE 0 END").bind(p.id,p.link),
 db.prepare(`INSERT INTO decision_logs(id,agent_name,department,reference_id,input_summary,decision_json,confidence_score,outcome_status)
 SELECT ?,?,'pricing',?,?,?,?,?
 WHERE ?=1 OR NOT EXISTS(
  SELECT 1 FROM decision_logs
  WHERE department='pricing' AND reference_id=? AND input_summary=?
   AND outcome_status IN ('pending','approved')
   AND CASE WHEN json_valid(decision_json) THEN json_extract(decision_json,'$.amount') END=?
   AND (outcome_status='pending' OR created_at>=datetime('now','-'||COALESCE((SELECT policy_value FROM company_policies WHERE policy_key='price_max_age_hours'),'6')||' hours'))
 )`).bind(id,manual?'owner':'priceintel',p.id,p.link,JSON.stringify({amount,source,observation:id,collector:note,storeName:trust.storeName,trustLabel:manual?null:trust.label,...meta}),manual?1:(trust.score||0)/100,manual?'approved':'pending',manual||browser?1:0,p.id,p.link,amount)
 ];
 // The Preview DB trigger also protects older Worker code. Enrich this new pending observation only.
 if(strict&&!manual)rows.push(db.prepare("UPDATE decision_logs SET decision_json=?,confidence_score=? WHERE id=? AND department='pricing' AND outcome_status='pending'")
  .bind(JSON.stringify({amount,source,observation:id,collector:note,storeName:trust.storeName,trustLabel:trust.label,...meta}),(trust.score||0)/100,id));
 if(note==='win-collector')rows.push(db.prepare('INSERT OR REPLACE INTO store_trust_audits(product_id,partner,store_name,store_url,trust_level,trust_score,trust_label,signals_json,checked_at) VALUES(?,?,?,?,?,?,?,?,?)').bind(p.id,source,trust.storeName,p.link,trust.level,trust.score??0,trust.label,JSON.stringify({...trust.signals,observation:id,...meta}),now));
 return rows;
}
export function syncEvent(db,source,total,state='ok'){
 return db.prepare('INSERT OR REPLACE INTO erp_sync(source,at_ms,total,state) VALUES(?,?,?,?)').bind(source,Date.now(),total,state);
}
