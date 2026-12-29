import { humanDecisionActorFor } from '../functions/admin/_middleware.js';
import { humanPublicationRequired } from './human-publication-policy.js';
import { hasHumanProposalReceipt,humanReceiptGuard,vitrineReceiptStatement,requireHumanPublicationSchema } from './publication-human.js';
import { canonicalMercadoLivreListing, LINK_GUARD_PREVIEW, releaseDestination } from './affiliate-link-guard.js';
import { ensureBrandSelection, selectionKey } from './brand-selection.js';
import { ensureCampaignPace, paceError } from './campaign-pace.js';
import { prepareReviewPublication, publicationFingerprint } from './review-publication.js';
import { reviewCampaignId, reviewPayload } from './review-publication-choice.js';
import { shopeeProductUrl } from './shopee-links.js';
import { readSite } from './site.js';

const week=7*86400000;
const kinds=new Set(['organic_editorial','campaign_draft']);
export async function ensureAutomaticPublication(db){
 await db.prepare(`CREATE TABLE IF NOT EXISTS automatic_vitrine_reviews (
  proposal_id TEXT NOT NULL, created_at INTEGER NOT NULL, payload TEXT NOT NULL,
  title TEXT NOT NULL, approved_at INTEGER NOT NULL, live_at INTEGER, approved_link TEXT NOT NULL DEFAULT '', listing TEXT NOT NULL DEFAULT '',
  reason TEXT NOT NULL DEFAULT '', PRIMARY KEY(proposal_id,created_at))`).run();
}

// This statement runs immediately after the human decision in the same D1 batch.
// No older approvals are imported and no vote by the agents can enqueue a post.
export function appendAutomaticPublication(db,statements,proposal,enabled,now=Date.now(),env={}){
 if(humanPublicationRequired(env)||!enabled||!kinds.has(proposal.kind))return statements;
 return [...statements,db.prepare(`INSERT OR IGNORE INTO automatic_vitrine_reviews(proposal_id,created_at,payload,title,approved_at)
   SELECT id,created_at,payload_json,title,? FROM ai_proposals
   WHERE changes()=1 AND id=? AND kind=? AND status='applied' AND created_at=? AND payload_json=? AND title=?`)
  .bind(now,proposal.id,proposal.kind,proposal.created_at,proposal.payload_json,proposal.title)];
}

async function eligible(db,job,site,now,{requireHuman=true}={}){
 if(!site.fields.sections.split(',').includes('featured'))return {reason:'A área Destaques está desativada na vitrine Preview.'};
 if(job.approved_at>now||job.approved_at<=now-week)return {reason:'A aprovação saiu da janela de 7 dias. Gere uma nova decisão.'};
 const row=await db.prepare(`SELECT * FROM ai_proposals WHERE id=? AND created_at=? AND title=?
   AND payload_json=? AND status='applied'`).bind(job.proposal_id,job.created_at,job.title,job.payload).first();
 if(!row||!kinds.has(row.kind))return {reason:'A decisão mudou.'};
 if(requireHuman&&!await hasHumanProposalReceipt(db,row))return {reason:'A aprovação antiga não possui recibo humano da versão atual.'};
 const campaign=await reviewCampaignId(row),p=reviewPayload(row);
 if(!campaign||!p?.productId||(!job.approved_link&&!p.link))return {reason:'Campanha ou destino não consta na revisão.'};
 const c=await db.prepare("SELECT * FROM marketing_campaigns WHERE id=? AND target=? AND channel='instagram' AND medium='social'")
  .bind(campaign,p.productId).first();
 if(!c||!['planned','active'].includes(c.status))return {reason:'Campanha indisponível, pausada ou encerrada.'};
 const packet=await prepareReviewPublication(db,row.id,await publicationFingerprint(row),{now,requireHuman});
 if(!packet)return {reason:'Confira a revisão atual, a cotação e o link exato antes de liberar.'};
 if(packet.url!==(job.approved_link||p.link))return {reason:'O link confirmado não é o link da versão aprovada. Envie o novo destino para revisão.'};
 const proof=await releaseDestination(db,{productId:p.productId,id:campaign,site,now,includeListing:true});
 if(!proof||proof.url!==packet.url||!proof.listing)return {reason:'Link de afiliado não conferido.'};
 if(job.listing&&job.listing!==proof.listing)return {reason:'O anúncio mudou após a aprovação. Confira e aprove a nova versão.'};
 const product=site.products.find(item=>item.id===p.productId);
 const selection=selectionKey(product);
 if(selection){
  const selected=await db.prepare(`SELECT p.partner,p.listing,p.affiliate,p.seller FROM catalog_product_selection p
   JOIN catalog_brand_selection b ON b.id=p.brand_id AND p.brand_version=b.version
   WHERE p.id=? AND p.status='approved' AND b.status='approved'`).bind(selection).first();
  const canonical=proof.partner==='shopee'?shopeeProductUrl:canonicalMercadoLivreListing;
  const listing=canonical(proof.listing);
  if(!selected?.seller||selected.partner!==proof.partner||selected.affiliate!==proof.url||
     !listing||canonical(selected.listing)!==listing||
     (proof.partner==='mercadolivre'&&!/^https:\/\/produto\.mercadolivre\.com\.br\/MLB-\d+$/.test(listing)))
   return {reason:'O anúncio conferido precisa coincidir com o vendedor aprovado em Parceiros.'};
 }
 return {row,c,packet,proof};
}

// A pre-existing approved campaign is never backfilled. Only an explicit new
// final approval can hand off that exact verified configuration for the test.
export async function approveExistingVitrine(db,{id,version,url,data,request,now=Date.now()}){
 const actor=humanDecisionActorFor(data,request,db);
 if(!actor||request.method!=='POST'||new URL(request.url).pathname!=='/admin/review-publication')return null;
 await requireHumanPublicationSchema(db);
 await ensureAutomaticPublication(db);
 await ensureBrandSelection(db);
 await ensureCampaignPace(db);
 const row=await db.prepare("SELECT * FROM ai_proposals WHERE id=? AND status='applied'").bind(id).first();
 if(!row||!kinds.has(row.kind)||await publicationFingerprint(row)!==version||!await hasHumanProposalReceipt(db,row))return null;
 const site=await readSite(db);
 const check=await eligible(db,{proposal_id:id,created_at:row.created_at,title:row.title,payload:row.payload_json,approved_at:now,approved_link:url,listing:''},site,now);
 if(!check.packet||check.packet.url!==url)return null;
 const {c,proof,packet}=check;
 const receipt=await humanReceiptGuard('proposal',row);
 const exactSite=await db.prepare('SELECT revision,content FROM site_versions ORDER BY revision DESC LIMIT 1').first();
 if((exactSite?.revision??0)!==site.revision)return null;
 const scope=proof.partner==='shopee'?'shopee':'catalog',key=scope==='shopee'?c.id:c.target;
 const linkRow=await db.prepare('SELECT * FROM affiliate_release_links WHERE scope=? AND key=?').bind(scope,key).first();
 if(!linkRow||linkRow.link!==url||linkRow.listing!==proof.listing)return null;
 // Only this explicit click can publish. The approval, Vitrine release and
 // campaign activation are a single batch; no dormant queue is created.
 try{
 const guards=`EXISTS(SELECT 1 FROM ai_proposals WHERE id=? AND created_at=? AND status='applied' AND payload_json=? AND title=?)
 AND EXISTS(SELECT 1 FROM marketing_campaigns WHERE id=? AND version=? AND status IN ('planned','active') AND caption=? AND target=?)
 AND COALESCE((SELECT MAX(revision) FROM site_versions),0)=?
 AND (SELECT content FROM site_versions ORDER BY revision DESC LIMIT 1) IS ?
 AND EXISTS(SELECT 1 FROM affiliate_release_links WHERE scope=? AND key=? AND product_id=? AND snapshot=? AND link=? AND listing=? AND verified_at=?)
 AND NOT EXISTS(SELECT 1 FROM automatic_vitrine_reviews WHERE proposal_id=? AND created_at=? AND live_at IS NOT NULL)${receipt.sql}`;
 const guardArgs=[id,row.created_at,row.payload_json,row.title,c.id,c.version,c.caption,c.target,site.revision,exactSite?.content??null,scope,key,linkRow.product_id,linkRow.snapshot,linkRow.link,linkRow.listing,linkRow.verified_at,id,row.created_at,...receipt.args];
 const result=await db.batch([
 await vitrineReceiptStatement(db,row,{campaignId:c.id,version,url,listing:proof.listing,campaignVersion:c.version,caption:packet.caption},actor,now,{sql:guards,args:guardArgs}),
 db.prepare(`INSERT INTO automatic_vitrine_reviews(proposal_id,created_at,payload,title,approved_at,live_at,approved_link,listing,reason)
 SELECT ?,?,?,?,?,?,?,?,'' WHERE changes()=1
 ON CONFLICT(proposal_id,created_at) DO UPDATE SET approved_link=excluded.approved_link,approved_at=excluded.approved_at,live_at=excluded.live_at,listing=excluded.listing,reason=''
 WHERE automatic_vitrine_reviews.live_at IS NULL`).bind(id,row.created_at,row.payload_json,row.title,now,now,url,proof.listing),
 db.prepare("UPDATE marketing_campaigns SET status='active',updated=?,version=version+1 WHERE changes()=1 AND id=? AND version=? AND status='planned'").bind(now,c.id,c.version)
 ]);
 return result[0].meta.changes?{published:true}:null;
 }catch(error){if(paceError(error))return null;throw error;}
}

export async function tickAutomaticVitrine(db,{id='',now=Date.now(),env={}}={}){
 // Cron and Worker cannot exercise a historical human approval under C3.
 if(humanPublicationRequired(env))return 0;
 await ensureAutomaticPublication(db);
 await ensureBrandSelection(db);
 await ensureCampaignPace(db);
 const {results}=await (id?db.prepare(`SELECT * FROM automatic_vitrine_reviews WHERE proposal_id=? AND live_at IS NULL
  ORDER BY approved_at DESC LIMIT 1`).bind(id):db.prepare(`SELECT * FROM automatic_vitrine_reviews
  WHERE live_at IS NULL AND approved_at>? ORDER BY approved_at ASC LIMIT 12`).bind(now-week)).all();
 if(!results?.length)return 0;
 const site=await readSite(db);
 let count=0;
 for(const job of results){
  const saveReason=reason=>db.prepare('UPDATE automatic_vitrine_reviews SET reason=? WHERE proposal_id=? AND created_at=? AND live_at IS NULL')
   .bind(reason,job.proposal_id,job.created_at).run();
  const check=await eligible(db,job,site,now,{requireHuman:false});
  if(!check.packet){await saveReason(check.reason);continue;}
  const {row,c,proof}=check;
  try{
   const [published]=await db.batch([
    db.prepare(`UPDATE automatic_vitrine_reviews SET live_at=?,listing=?,reason='' WHERE proposal_id=? AND created_at=? AND live_at IS NULL
     AND EXISTS(SELECT 1 FROM ai_proposals WHERE id=? AND kind=? AND status='applied' AND created_at=? AND title=? AND payload_json=?)
     AND EXISTS(SELECT 1 FROM marketing_campaigns WHERE id=? AND version=? AND status IN ('planned','active'))`)
     .bind(now,proof.listing,job.proposal_id,job.created_at,row.id,row.kind,row.created_at,row.title,row.payload_json,c.id,c.version),
    db.prepare(`UPDATE marketing_campaigns SET status='active',updated=?,version=version+1
     WHERE changes()=1 AND id=? AND version=? AND status='planned'`).bind(now,c.id,c.version),
   ]);
   count+=Number(published.meta.changes)||0;
  }catch(error){const reason=paceError(error);if(!reason)throw error;await saveReason(reason);}
 }
 return count;
}

async function installed(db){
 return db&&await db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='automatic_vitrine_reviews'").first();
}
export async function automaticVitrine(db,{now=Date.now(),site,details=false,forRelease=false}={}){
 if(!await installed(db))return [];
 site??=await readSite(db);
 const rows=await db.prepare(`SELECT * FROM automatic_vitrine_reviews WHERE live_at IS NOT NULL AND approved_at>?
  ORDER BY live_at DESC LIMIT 12`).bind(now-week).all();
 const items=[];
 for(const job of rows.results||[]){
  const check=await eligible(db,job,site,now,{requireHuman:forRelease});
  if(check.packet&&check.c.status==='active')items.push({title:check.row.title,caption:check.packet.caption,url:check.packet.url,
   ...(details?{id:check.row.id,version:await publicationFingerprint(check.row),name:site.products.find(p=>p.id===check.c.target)?.name||'',listing:check.proof.listing,campaignId:check.c.id,productId:check.c.target}:{}),
  });
  if(items.length===3)break;
 }
 return items;
}
export async function automaticPublicationSummary(db,now=Date.now()){
 if(!await installed(db))return [];
 const {results}=await db.prepare(`SELECT proposal_id AS id,title,created_at AS createdAt,approved_at AS approvedAt,live_at AS liveAt,reason
  FROM automatic_vitrine_reviews ORDER BY approved_at DESC LIMIT 10`).all();
 const site=await readSite(db);
 return Promise.all((results||[]).map(async row=>{
  const job=await db.prepare('SELECT * FROM automatic_vitrine_reviews WHERE proposal_id=? AND created_at=?')
   .bind(row.id,row.createdAt).first();
  if(!job)return row;
  const check=await eligible(db,job,site,now,{requireHuman:false});
  const visible=Boolean(row.liveAt&&check.packet&&check.c.status==='active');
  return {...row,visible,reason:visible?'':check.reason||row.reason||(row.liveAt?'Campanha pausada ou encerrada.':'Fila automática desativada. Reconfirme e publique explicitamente.')};
 }));
}
export function vitrinePreviewOrigin(raw){
 return new URL(raw).origin===LINK_GUARD_PREVIEW;
}
