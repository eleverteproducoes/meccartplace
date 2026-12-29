import { reviewHandle } from './review-dedupe.js';
import { activeFeedRef } from './shopee-reference.js';
import { MEDIA_PATH } from './media.js';
import { reviewPayload, reviewCampaignId } from './review-publication-choice.js';

export const mayaAngles=Object.freeze({
  rotina:'Uso no dia a dia',
  escolha:'O que conferir antes de escolher',
});
export const mayaReasons=Object.freeze({
  abertura:'Manter a abertura',
  direto:'Deixar a legenda mais direta',
  contexto:'Explicar melhor para quem serve',
  fonte:'Reforçar a fonte ou o fato',
  foto:'Trocar imagem ou conferir autorização',
});
const factsHumanOnly=new Set(['direto','contexto','fonte','foto']);
const when=(now,days=30)=>[new Date(now-(days-1)*86400000).toISOString().slice(0,10),new Date(now).toISOString().slice(0,10)];
export function isMayaAngle(angle){return typeof angle==='string'&&Object.hasOwn(mayaAngles,angle);}
export function mayaReason(reason){return typeof reason==='string'&&Object.hasOwn(mayaReasons,reason)?reason:'';}
async function ensure(db){
 await db.prepare(`CREATE TABLE IF NOT EXISTS maya_organic_feedback (
  proposal_id TEXT NOT NULL, created_at INTEGER NOT NULL, outcome TEXT NOT NULL, reason TEXT NOT NULL,
  reviewed_at INTEGER NOT NULL, PRIMARY KEY(proposal_id,created_at))`).run();
}
export async function mayaFeedbackBatch(db,proposal,enabled,reason,outcome,now=Date.now()){
 const p=reviewPayload(proposal);
 if(!enabled||proposal.kind!=='organic_editorial'||proposal.author_id!=='copywriter'||!isMayaAngle(p?.maya?.angle))return statements=>statements;
 await ensure(db);
 // Feedback and the human decision are in the same transaction.
 return statements=>[...statements,db.prepare(`INSERT OR IGNORE INTO maya_organic_feedback(proposal_id,created_at,outcome,reason,reviewed_at)
  SELECT id,created_at,?,?,? FROM ai_proposals WHERE id=? AND created_at=? AND status=? AND payload_json=? AND changes()=1`)
  .bind(outcome,mayaReason(reason),now,proposal.id,proposal.created_at,outcome,proposal.payload_json)];
}
export function mayaPreference(rows){
 const angles={rotina:{approved:0,rejected:0},escolha:{approved:0,rejected:0}};
 const suggestions=new Map();
 for(const row of rows){
  if(!isMayaAngle(row.angle))continue;
  if(row.outcome==='applied')angles[row.angle].approved++;
  if(row.outcome==='rejected')angles[row.angle].rejected++;
  if(factsHumanOnly.has(row.reason))suggestions.set(row.reason,(suggestions.get(row.reason)||0)+1);
 }
 const score=o=>o.approved-o.rejected;
 const [first,second]=Object.keys(angles).sort((a,b)=>score(angles[b])-score(angles[a]));
 const preferred=angles[first].approved>=2&&score(angles[first])-score(angles[second])>=2?first:'';
 return {angles,preferred,notes:[...suggestions].sort((a,b)=>b[1]-a[1]).map(([key,count])=>({key,label:mayaReasons[key],count}))};
}
export async function mayaDecisions(db,productId,now=Date.now()){
 await ensure(db);
 const {results}=await db.prepare(`SELECT f.proposal_id AS id,f.outcome,f.reason,f.reviewed_at AS reviewedAt,
  json_extract(p.payload_json,'$.maya.angle') AS angle,
  p.kind,p.created_at,p.payload_json,p.title
  FROM maya_organic_feedback f JOIN ai_proposals p ON p.id=f.proposal_id AND p.created_at=f.created_at AND p.status=f.outcome
  WHERE json_valid(p.payload_json) AND json_extract(p.payload_json,'$.productId')=? AND f.reviewed_at<=? AND f.reviewed_at>?
  ORDER BY f.reviewed_at DESC LIMIT 30`).bind(productId,now,now-180*86400000).all();
 return (results||[]).filter(r=>isMayaAngle(r.angle));
}
export async function mayaLearned(db,productId,now=Date.now()){
 return mayaPreference(await mayaDecisions(db,productId,now));
}

// A partner feed suggests images; only a rights-approved, digitally stored,
// council-approved photo of the exact catalog variant is ever proposed.
export async function mayaArt(db,product){
 const ref=await activeFeedRef(db,product).catch(()=>null);
 if(!ref?.rights||!ref.approved_image||!MEDIA_PATH.test(ref.media)||
    ![product.image,...(product.images||[])].includes(ref.media))return {kind:'text'};
 const proof=await db.prepare(`SELECT 1 FROM ai_proposals WHERE kind='add_gallery_images' AND author_id='producthunter'
  AND status='applied' AND json_valid(payload_json) AND json_extract(payload_json,'$.productId')=?
  AND json_extract(payload_json,'$.feedVersion')=? AND json_extract(payload_json,'$.feedListing')=?
  AND json_extract(payload_json,'$.imageUrl')=?`).bind(product.id,ref.version,ref.listing,ref.media).first();
 const media=await db.prepare('SELECT 1 FROM media_library WHERE id=?').bind(ref.media.slice(7,-5)).first().catch(()=>null);
 return proof&&media?{kind:'photo',image:ref.media,listing:ref.listing,version:ref.version}:{kind:'text'};
}

export async function mayaArtStillValid(db,product,art,{listing}={}){
 if(!art||art.kind==='text')return true;
 if(!product||art.kind!=='photo'||(listing!==undefined&&art.listing!==listing))return false;
 const current=await mayaArt(db,product);
 return current.kind==='photo'&&current.image===art.image&&current.listing===art.listing&&current.version===art.version;
}

// Reports are shown campaign by campaign. They never overwrite human editorial
// evidence, and the Preview's website clicks are never a learning signal.
export async function mayaOutcomes(db,decisions,now=Date.now()){
 const [from,to]=when(now);
 const tables=await db.prepare(`SELECT name FROM sqlite_master WHERE type='table'
  AND name IN ('publication_review_receipts','affiliate_commissions','affiliate_campaign_labels','marketing_metrics')`).all();
 const tableNames=new Set((tables.results||[]).map(x=>x.name));
 if(!tableNames.has('publication_review_receipts'))return [];
 const data=[];
 for(const row of decisions.filter(r=>r.outcome==='applied').slice(0,8)){
  const campaign=await reviewCampaignId(row);
  const receipts=await db.prepare(`SELECT proposal_id,fingerprint,recorded_at FROM publication_review_receipts
    WHERE campaign_id=? ORDER BY recorded_at LIMIT 2`).bind(campaign).all();
  const receiptsRows=receipts.results||[];
  const version=await reviewHandle(JSON.stringify([row.id,row.kind,row.created_at,'applied',row.title,row.payload_json]));
  if(receiptsRows.length!==1||receiptsRows[0].proposal_id!==row.id||receiptsRows[0].fingerprint!==version)continue;
  // Day totals contain traffic from before a post on the receipt day.
  const after=new Date(receiptsRows[0].recorded_at+86400000).toISOString().slice(0,10);
  const since=after>from?after:from;
  const target=reviewPayload(row)?.productId;
  const click=tableNames.has('marketing_metrics')?await db.prepare(`SELECT
   SUM(CASE WHEN event='view' THEN total END) AS views,SUM(CASE WHEN event=? THEN total END) AS clicks
   FROM marketing_metrics WHERE campaign=? AND day BETWEEN ? AND ?`).bind(target,campaign,since,to).first():null;
  const commission=tableNames.has('affiliate_commissions')&&tableNames.has('affiliate_campaign_labels')?await db.prepare(`
    SELECT COUNT(*) AS reports, SUM(CASE WHEN a.status='approved' AND a.amount_cents>0 THEN 1 ELSE 0 END) AS approved,
    SUM(CASE WHEN a.status='pending' THEN 1 ELSE 0 END) AS pending,
    SUM(CASE WHEN a.status='reversed' THEN 1 ELSE 0 END) AS reversed
    FROM affiliate_commissions a JOIN affiliate_campaign_labels l USING(partner,label)
    WHERE l.campaign_id=? AND a.reported_on BETWEEN ? AND ?`).bind(campaign,since,to).first():null;
  data.push({title:row.title,campaign,angle:row.angle,recordedAt:receiptsRows[0].recorded_at,
   clicks:click?.clicks??null,views:click?.views??null,commission:commission?.reports?commission:null,source:'campaign'});
 }
 return data;
}
