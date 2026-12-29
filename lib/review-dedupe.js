export const REVIEW_PREVIEW='https://feature-control-theme.meccartplace.pages.dev';
const encoder=new TextEncoder();

const safe=p=>`CASE WHEN json_valid(${p}.payload_json) THEN ${p}.payload_json ELSE '{}' END`;
const jsonAt=(p,path)=>`json_extract(${safe(p)},'${path}')`;
const family=p=>`json_array(${p}.kind, COALESCE(
 ${jsonAt(p,'$.productId')}, ${jsonAt(p,'$.product.id')}, ${jsonAt(p,'$.product.link')},
 ${jsonAt(p,'$.slug')}, ${jsonAt(p,'$.target')},
 CASE WHEN ${p}.kind='update_seo' THEN 'global' ELSE ${p}.id END),
 CASE WHEN ${p}.kind='social_reply' THEN ${p}.id ELSE '' END)`;
const key=p=>`json_array(${p}.kind,${p}.title,CASE WHEN ${p}.kind='social_reply' THEN ${p}.id ELSE '' END,
 (SELECT json_group_array(json_array(fullkey,type,atom)) FROM
 (SELECT fullkey,type,atom FROM json_tree(${safe(p)}) ORDER BY fullkey COLLATE BINARY)))`;
const canIndex=p=>`json_valid(${p}.payload_json) AND length(${p}.payload_json)<=24000
 AND ${p}.kind IN ('campaign_draft','organic_editorial','social_reply','social_creative','seo_guide','update_seo','update_product','update_image','add_gallery_images','create_product')`;
const save=(p)=>`INSERT OR REPLACE INTO review_exact_index(proposal_id,exact_key,family_key)
 SELECT ${p}.id,${key(p)},${family(p)} WHERE ${canIndex(p)}`;

export async function ensureReviewDedupe(db){
 if(await db.prepare("SELECT 1 AS ready FROM sqlite_master WHERE type='trigger' AND name='review_exact_index_insert_v2'").first())return;
 await db.batch([
  db.prepare('CREATE TABLE IF NOT EXISTS review_exact_index(proposal_id TEXT PRIMARY KEY,exact_key TEXT NOT NULL,family_key TEXT NOT NULL)'),
  db.prepare('CREATE INDEX IF NOT EXISTS review_exact_by_key ON review_exact_index(exact_key)'),
  db.prepare('CREATE INDEX IF NOT EXISTS review_exact_by_family ON review_exact_index(family_key)'),
  db.prepare("CREATE TABLE IF NOT EXISTS review_exact_decisions(exact_key TEXT PRIMARY KEY, proposal_id TEXT NOT NULL, attempt TEXT NOT NULL, state TEXT NOT NULL, updated_at INTEGER NOT NULL CHECK(updated_at>0))"),
  db.prepare('DROP TRIGGER IF EXISTS review_exact_index_insert_v1'),
  db.prepare('DROP TRIGGER IF EXISTS review_exact_index_update_v1'),
  db.prepare(`CREATE TRIGGER IF NOT EXISTS review_exact_index_insert_v2 AFTER INSERT ON ai_proposals BEGIN ${save('NEW')}; END`),
  db.prepare(`CREATE TRIGGER IF NOT EXISTS review_exact_index_update_v2 AFTER UPDATE OF title,kind,payload_json ON ai_proposals BEGIN
   DELETE FROM review_exact_index WHERE proposal_id=NEW.id; ${save('NEW')}; END`),
  db.prepare(`CREATE TRIGGER IF NOT EXISTS review_exact_index_delete_v1 AFTER DELETE ON ai_proposals
   BEGIN DELETE FROM review_exact_index WHERE proposal_id=OLD.id; END`),
  db.prepare(`INSERT OR IGNORE INTO review_exact_index(proposal_id,exact_key,family_key)
   SELECT p.id,${key('p')},${family('p')} FROM ai_proposals p WHERE ${canIndex('p')}`),
 ]);
}

export const reviewHandle=async key=>{
 if(!key)return null;
 const hash=await crypto.subtle.digest('SHA-256',encoder.encode(key));
 return [...new Uint8Array(hash)].map(x=>x.toString(16).padStart(2,'0')).join('');
};

// Content fingerprint groups identical occurrences; this separate token binds the
// exact row and decision state the operator saw, including votes and CEO review.
export const reviewDecisionFields=['id','created_at','status','kind','title','payload_json','votes_json','author_id','detail','executive_rationale','ceo_supported'];
export const reviewDecisionVersion=row=>row?reviewHandle(JSON.stringify(reviewDecisionFields.map(field=>row[field]??null))):null;
export async function reviewDecisionSnapshot(db,id){
 return db.prepare(`SELECT p.id,p.created_at,p.status,p.kind,p.title,p.payload_json,p.votes_json,p.author_id,p.detail,i.exact_key,
  (SELECT e.rationale FROM ai_executive_decisions e WHERE e.proposal_id=p.id) AS executive_rationale,
  EXISTS(SELECT 1 FROM ai_executive_decisions e WHERE e.proposal_id=p.id AND e.outcome='support') AS ceo_supported
  FROM ai_proposals p JOIN review_exact_index i ON i.proposal_id=p.id WHERE p.id=?`).bind(id).first();
}
export function decisionSnapshotWhere(alias){
 return ` AND ${alias}.created_at=? AND ${alias}.kind=? AND ${alias}.title=? AND ${alias}.payload_json=?
  AND ${alias}.votes_json=? AND ${alias}.author_id=? AND ${alias}.detail IS ?
  AND (SELECT e.rationale FROM ai_executive_decisions e WHERE e.proposal_id=${alias}.id) IS ?
  AND EXISTS(SELECT 1 FROM ai_executive_decisions e WHERE e.proposal_id=${alias}.id AND e.outcome='support')=?`;
}
export const decisionSnapshotArgs=row=>[row.created_at,row.kind,row.title,row.payload_json,row.votes_json,row.author_id,row.detail??null,row.executive_rationale??null,row.ceo_supported];

export async function claimReview(db,id,key,now=Date.now()){
 const attempt=crypto.randomUUID();
 const result=await db.prepare(`INSERT INTO review_exact_decisions(exact_key,proposal_id,attempt,state,updated_at)
 SELECT ?,?,?,'running',? WHERE EXISTS(SELECT 1 FROM review_exact_index WHERE proposal_id=? AND exact_key=?)
 ON CONFLICT(exact_key) DO UPDATE SET proposal_id=excluded.proposal_id,attempt=excluded.attempt,updated_at=excluded.updated_at
 WHERE review_exact_decisions.state='running' AND review_exact_decisions.updated_at<?
 AND EXISTS(SELECT 1 FROM ai_proposals p JOIN review_exact_index i ON i.proposal_id=p.id
  WHERE p.id=review_exact_decisions.proposal_id AND p.status IN ('approved','awaiting_review') AND i.exact_key=excluded.exact_key)`)
 .bind(key,id,attempt,now,id,key,now-600000).run();
 return result.meta.changes?attempt:null;
}

export async function releaseReview(db,key,attempt,done){
 if(!attempt)return;
 const sql=done
  ? "UPDATE review_exact_decisions SET state='done',updated_at=? WHERE exact_key=? AND attempt=?"
  : "DELETE FROM review_exact_decisions WHERE exact_key=? AND attempt=? AND state='running'";
 return done?db.prepare(sql).bind(Date.now(),key,attempt).run():db.prepare(sql).bind(key,attempt).run();
}

export const pendingDone=`(d.state='done' OR (d.state='running' AND EXISTS (
 SELECT 1 FROM ai_proposals prior JOIN review_exact_index ref ON ref.proposal_id=prior.id
 WHERE prior.id=d.proposal_id AND ref.exact_key=d.exact_key AND prior.status IN ('rejected','applied','reviewed','sent','unchanged','archived')
)))`;

function stable(v){
 if(Array.isArray(v))return '['+v.map(stable).join(',')+']';
 if(v&&typeof v==='object')return '{'+Object.keys(v).sort().map(k=>JSON.stringify(k)+':'+stable(v[k])).join(',')+'}';
 return JSON.stringify(v);
}
const labels={
 price:'Preço',amount:'Preço',priceAmount:'Preço',payment:'Pagamento',priceLabel:'Preço', priceSource:'Fonte de preço',
 source:'Fonte',url:'Endereço',link:'Link da oferta',sourceLink:'Fonte da oferta',image:'Imagem',images:'Imagens',
 imageUrl:'Imagem',imageUrls:'Galeria',imagePath:'Imagem',destination:'Destino',target:'Destino',productId:'Produto',
 campaignId:'Campanha',caption:'Legenda',header:'Cabeçalho',story:'Story',reel:'Reel',scenes:'Cenas',
 reply:'Resposta',description:'Descrição',name:'Nome',title:'Título',seoTitle:'Título SEO',seoDescription:'Descrição SEO',
 format:'Formato',channel:'Canal', CTA:'Chamada',checkedAt:'Data da conferência',sourceLinks:'Fontes',
};
export function describeVersion(oldTitle,oldPayload,title,payload){
 const summaries=new Set();
 if(oldTitle!==title)summaries.add('Título');
 function diff(x,y,context){
  if(stable(x)===stable(y))return;
  if(x&&y&&typeof x==='object'&&typeof y==='object'&&!Array.isArray(x)&&!Array.isArray(y)){
   for(const k of new Set([...Object.keys(x),...Object.keys(y)]))diff(x[k],y[k],labels[k]||context||'Conteúdo ou contexto');
  }else summaries.add(context||'Conteúdo ou contexto');
 }
 diff(oldPayload,payload,'');
 return [...summaries].slice(0,8);
}
