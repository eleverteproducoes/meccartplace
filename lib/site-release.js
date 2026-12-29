import {requireTransactionInvariants,transactionInvariantStatement} from './transaction-invariants.js';
import {requireSiteReleaseOutboxSchema,siteReleaseOutboxSummaries,siteReleaseFingerprint} from './site-release-outbox.js';
import {humanDecisionActorFor} from '../functions/admin/_middleware.js';
import {cleanSite,ensureAudit} from './security.js';
import {hydrateSite, validSite, findDuplicateProduct} from './site.js';
import {initialSite} from './defaults.js';
import {mediaExists,MEDIA_PATH} from './media.js';

const actorValid=a=>typeof a==='string'&&/^admin-session:[a-f0-9]{64}$/.test(a);
const approvedDetail='Conteúdo aprovado; aguardando aplicação explícita.';
const baseGuard="COALESCE((SELECT MAX(revision) FROM site_versions),0)=? AND (SELECT content FROM site_versions ORDER BY revision DESC LIMIT 1) IS ?";
const baseArgs=r=>[r.baseRevision,r.baseContent];
const guideColumns=['id','slug','title','summary','body_html','product_ids_json','faq_json','updated_at'];
const proposalColumns=['id','kind','title','payload_json','votes_json','created_at','author_id'];
const proposalGuard=proposalColumns.map(k=>'ai_proposals.'+k+' IS ?').join(' AND ')+" AND ai_proposals.status='reviewed' AND ai_proposals.detail=?";
const proposalArgs=p=>[...proposalColumns.map(k=>p[k]),approvedDetail];
export async function requireSiteReleaseSchema(db){
  if(!db)throw Error('SITE_RELEASE_SCHEMA_REQUIRED');
  // No opportunistic DDL: the explicit Preview migration is a rollout gate.
  try{await db.prepare('SELECT id,kind,source,status,base_revision,base_content,content,proposal_json,guide_base_json,fingerprint,created_by,created_at,approved_by,approved_at,decided_by,decided_at,published_revision,post_publish_state FROM site_release_requests LIMIT 0').all();}
  catch{throw Error('SITE_RELEASE_SCHEMA_REQUIRED');}
}
async function currentBase(db){
  const row=await db.prepare('SELECT revision,content FROM site_versions ORDER BY revision DESC LIMIT 1').first();
  return {baseRevision:row?.revision??0,baseContent:row?.content??null,site:row?hydrateSite(row.revision,JSON.parse(row.content)):{revision:0,...initialSite}};
}
async function guideBase(db,slug){
 return (await db.prepare('SELECT '+guideColumns.join(',')+' FROM seo_guides WHERE slug=?').bind(slug).first())??null;
}
function guideGuard(r){
 const slug=r.content.slug;
 return r.guideBase
  ? {sql:' AND EXISTS(SELECT 1 FROM seo_guides WHERE '+guideColumns.map(k=>k+' IS ?').join(' AND ')+')',args:guideColumns.map(k=>r.guideBase[k])}
  : {sql:' AND NOT EXISTS(SELECT 1 FROM seo_guides WHERE slug=?)',args:[slug]};
}
function mediaGuard(site){
 const paths=[site.fields.banner,site.fields.featuredImage,site.fields.brandLogo,site.fields.brandFavicon,...site.products.flatMap(p=>[p.image,...(p.images||[])])];
 const ids=[...new Set(paths.filter(v=>MEDIA_PATH.test(v)).map(v=>v.slice(7,-5)))];
 return ids.length?{sql:' AND (SELECT COUNT(*) FROM media_library WHERE id IN (SELECT value FROM json_each(?)))=?',args:[JSON.stringify(ids),ids.length]}:{sql:'',args:[]};
}
async function siteCandidate(db,site){
 if(!validSite(site)||!(await mediaExists(db,site,{readOnly:true})))return null;
 if(site.products.some(p=>findDuplicateProduct(site.products,p.link,'',p.id)))return null;
 const {fields,products}=cleanSite(site);const result={fields,products};return new TextEncoder().encode(JSON.stringify(result)).length<=400000?result:null;
}
async function fingerprint(r){
 return siteReleaseFingerprint(r);
}
function fromRow(row){
 if(!row)return null;
 return {id:row.id,kind:row.kind,source:row.source,status:row.status,baseRevision:row.base_revision,baseContent:row.base_content,content:JSON.parse(row.content),proposal:row.proposal_json?JSON.parse(row.proposal_json):null,guideBase:row.guide_base_json?JSON.parse(row.guide_base_json):null,fingerprint:row.fingerprint,createdBy:row.created_by,createdAt:row.created_at,approvedBy:row.approved_by,approvedAt:row.approved_at,decidedBy:row.decided_by,decidedAt:row.decided_at,publishedRevision:row.published_revision,postPublish:row.post_publish_state,reviewedDetail:approvedDetail};
}
const response=r=>({id:r.id,fingerprint:r.fingerprint,status:r.status,baseRevision:r.baseRevision});
function insert(db,r,actor,extraSql='',extraArgs=[]){
 const now=Date.now();
 return db.prepare(`INSERT OR IGNORE INTO site_release_requests(id,kind,source,status,base_revision,base_content,content,proposal_json,guide_base_json,fingerprint,created_by,created_at,approved_by,approved_at)
 SELECT ?,?,?,?,?,?,?,?,?,?,?,?,?,? WHERE ${baseGuard} AND (SELECT COUNT(*) FROM site_release_requests WHERE status IN ('draft','approved'))<30${extraSql}`).bind(r.id,r.kind,r.source,r.status,r.baseRevision,r.baseContent,JSON.stringify(r.content),r.proposal?JSON.stringify(r.proposal):null,r.guideBase?JSON.stringify(r.guideBase):null,r.fingerprint,actor,now,r.status==='approved'?actor:null,r.status==='approved'?now:null,...baseArgs(r),...extraArgs);
}
export async function createSiteDraft(db,{site,baseRevision,baseContent,actor}){
 await requireSiteReleaseSchema(db);
 if(!actorValid(actor)||!Number.isSafeInteger(baseRevision)||baseRevision<0)return null;
 const base=await currentBase(db);
 if(base.baseRevision!==baseRevision||(baseContent!==undefined&&base.baseContent!==baseContent))return null;
 const content=await siteCandidate(db,site); if(!content)return null;
 const {fields,products}=cleanSite(base.site);
 if(JSON.stringify(content)===JSON.stringify({fields,products}))return null;
 const r={id:'sr-'+crypto.randomUUID(),kind:'site',source:'editor',status:'draft',baseRevision,baseContent:base.baseContent,content,proposal:null,guideBase:null};
 r.fingerprint=await fingerprint(r);
 const media=mediaGuard(content);
 return (await insert(db,r,actor,media.sql,media.args).run()).meta.changes?response(r):null;
}
export async function approveProposalRelease(db,{kind,proposal,baseRevision,content,data,request,guardSql='',guardArgs=[]}){
 const actor=humanDecisionActorFor(data,request,db);
 if(!actor||new URL(request.url).pathname!=='/admin/review-data'||request.method!=='POST')return null;
 await requireSiteReleaseSchema(db);
 if(!actorValid(actor)||!['site','guide'].includes(kind)||!proposal?.id||!Number.isSafeInteger(baseRevision))return null;
 const base=await currentBase(db); if(base.baseRevision!==baseRevision)return null;
 if(kind==='site'){content=await siteCandidate(db,content);if(!content)return null;}
 else if(!validGuide(content,base.site))return null;
 const r={id:'sr-'+crypto.randomUUID(),kind,source:'proposal',status:'approved',baseRevision,baseContent:base.baseContent,content,proposal,guideBase:kind==='guide'?await guideBase(db,content.slug):null};
 r.fingerprint=await fingerprint(r);
 const extra=kind==='site'?mediaGuard(content):guideGuard(r);
 // Caller supplies the executive/feed/exact guards; require unchanged proposal row as well.
 const rowGuard=proposalColumns.map(k=>'ai_proposals.'+k+' IS ?').join(' AND ')+' AND ai_proposals.status=? AND ai_proposals.detail IS ?';
 const rowArgs=[...proposalColumns.map(k=>proposal[k]),proposal.status,proposal.detail];
 await requireTransactionInvariants(db);
 const res=await db.batch([
  insert(db,r,actor,' AND EXISTS(SELECT 1 FROM ai_proposals WHERE '+rowGuard+guardSql+')'+extra.sql,[...rowArgs,...guardArgs,...extra.args]),
  db.prepare("UPDATE ai_proposals SET status='reviewed',detail=? WHERE id=? AND changes()=1").bind(approvedDetail,proposal.id),
  transactionInvariantStatement(db,{sql:"EXISTS(SELECT 1 FROM site_release_requests WHERE id=? AND fingerprint=?) AND NOT EXISTS(SELECT 1 FROM ai_proposals WHERE "+proposalGuard+")",args:[r.id,r.fingerprint,...proposalArgs(proposal)]})
 ]);
 return res[0].meta.changes?response(r):null;
}
function safeGuideHtml(html,productIds){
 const allowed=new Set(['section','h2','h3','p','ul','ol','li','table','thead','tbody','tr','td','th','strong','em','br']);
 const remainder=html.replace(/<[^<>]*>/g,tag=>{
  const plain=/^<\/?([a-z0-9]+)>$/.exec(tag);
  if(plain&&(allowed.has(plain[1])||tag==='</a>'))return '';
  const link=/^<a href="\/#([a-z0-9-]+)">$/.exec(tag);
  return link&&productIds.includes(link[1])?'':'<INVALID>';
 });
 return !/[<>]/.test(remainder);
}
function validGuide(g,site){
 return g&&typeof g.slug==='string'&&/^[a-z0-9][a-z0-9-]{0,159}$/.test(g.slug)&&typeof g.title==='string'&&g.title.length>0&&g.title.length<=110
 &&typeof g.summary==='string'&&g.summary.length<=260&&typeof g.bodyHtml==='string'&&g.bodyHtml.length<=100000&&Array.isArray(g.products)&&g.products.length>0&&g.products.length<=3
 &&new Set(g.products.map(p=>p.id)).size===g.products.length&&g.products.every(p=>site.products.some(s=>s.visible&&['id','link','image','description','name','category'].every(k=>s[k]===p[k])))
 &&safeGuideHtml(g.bodyHtml,g.products.map(p=>p.id))&&new TextEncoder().encode(JSON.stringify(g)).length<=400000
 &&Array.isArray(g.faq)&&g.faq.length<=4&&g.faq.every(x=>typeof x?.q==='string'&&typeof x?.a==='string');
}
export async function listSiteReleases(db,id=null){
 await requireSiteReleaseSchema(db);
 const base=await currentBase(db);
 const summary=row=>({id:row.id,kind:row.kind,source:row.source,status:row.status,baseRevision:row.base_revision,fingerprint:row.fingerprint,createdAt:row.created_at,approvedAt:row.approved_at,decidedAt:row.decided_at,publishedRevision:row.published_revision,postPublish:row.post_publish_state,title:row.title||'Alteração do editor',stale:['draft','approved'].includes(row.status)&&(row.base_revision!==base.baseRevision||row.base_content!==base.baseContent)});
 if(id){
  const row=await db.prepare("SELECT *,json_extract(proposal_json,'$.title') AS title FROM site_release_requests WHERE id=?").bind(id).first();
  if(!row)return null;
  const r=fromRow(row);
  const comparisonBase=r.kind==='site'?(r.baseContent?hydrateSite(r.baseRevision,JSON.parse(r.baseContent)):{revision:0,...initialSite}):undefined;
  const guideChanged=r.kind==='guide'&&JSON.stringify(await guideBase(db,r.content.slug))!==JSON.stringify(r.guideBase);
  const outbox=(await siteReleaseOutboxSummaries(db,[id],{detail:true})).get(id);
  return {currentRevision:base.baseRevision,request:{...summary(row),outbox,stale:summary(row).stale||(['draft','approved'].includes(r.status)&&guideChanged),content:r.content,comparisonBase,guideBase:r.guideBase,proposal:r.proposal?{id:r.proposal.id}:null,createdBy:r.createdBy?.slice(0,26)||null,approvedBy:r.approvedBy?.slice(0,26)||null,decidedBy:r.decidedBy?.slice(0,26)||null}};
 }
 const {results}=await db.prepare("SELECT id,kind,source,status,base_revision,fingerprint,created_at,approved_at,decided_at,published_revision,post_publish_state,json_extract(proposal_json,'$.title') AS title,base_content IS ? AS same_base FROM site_release_requests ORDER BY CASE WHEN status IN ('draft','approved') THEN 0 ELSE 1 END,created_at DESC LIMIT 30").bind(base.baseContent).all();
 const summaries=await siteReleaseOutboxSummaries(db,results.map(row=>row.id));
 return {currentRevision:base.baseRevision,requests:results.map(row=>({...summary(row),outbox:summaries.get(row.id),stale:['draft','approved'].includes(row.status)&&(row.base_revision!==base.baseRevision||!row.same_base)}))};
}
export async function decideSiteRelease(db,{id,fingerprint:seen,action,data,request}){
 const actor=humanDecisionActorFor(data,request,db);
 if(!actor||new URL(request.url).pathname!=='/admin/site-release'||request.method!=='POST')return null;
 await requireSiteReleaseSchema(db);
 if(!actorValid(actor))return null;
 const raw=await db.prepare('SELECT * FROM site_release_requests WHERE id=?').bind(id).first();
 const r=fromRow(raw);
 if(!r||seen!==r.fingerprint||await fingerprint(r)!==seen||!['draft','approved'].includes(r.status))return null;
 const now=Date.now();
 const exactColumns=['id','status','fingerprint','kind','source','base_revision','content','base_content','proposal_json','guide_base_json','created_by','created_at','approved_by','approved_at','decided_by','decided_at','published_revision','post_publish_state'];
 const common=exactColumns.map(k=>raw[k]);
 const exact=exactColumns.map(k=>k+' IS ?').join(' AND ');
 if(action==='discard'){
  if(r.proposal)await requireTransactionInvariants(db);
  const result=await db.batch([
   db.prepare(`UPDATE site_release_requests SET status='discarded',decided_by=?,decided_at=? WHERE ${exact}`).bind(actor,now,...common),
   ...(r.proposal?[db.prepare("UPDATE ai_proposals SET status='archived',detail='Aplicação descartada; histórico de aprovação preservado.' WHERE changes()=1 AND "+proposalGuard).bind(...proposalArgs(r.proposal)),
    transactionInvariantStatement(db,{sql:"EXISTS(SELECT 1 FROM site_release_requests WHERE id=? AND status='discarded' AND decided_by=? AND decided_at=?) AND EXISTS(SELECT 1 FROM ai_proposals WHERE "+proposalGuard+")",args:[id,actor,now,...proposalArgs(r.proposal)]})]:[])
  ]);
  return result[0].meta.changes?{...response(r),status:'discarded'}:null;
 }
 if(action==='approve'&&r.status!=='draft'||action==='publish'&&r.status!=='approved'||!['approve','publish'].includes(action))return null;
 const base=await currentBase(db);
 if(base.baseRevision!==r.baseRevision||base.baseContent!==r.baseContent)return null;
 if(r.kind==='site'&&!(await siteCandidate(db,r.content))||r.kind==='guide'&&!validGuide(r.content,base.site))return null;
 const extra=r.kind==='site'?mediaGuard(r.content):guideGuard(r);
 let prop={sql:'',args:[]};
 if(r.proposal){
  const {validateProposalRelease}=await import('./ai-team.js');
  const check=await validateProposalRelease(db,r,base.site);
  if(!check)return null;
  prop={sql:' AND EXISTS(SELECT 1 FROM ai_proposals WHERE '+proposalGuard+check.sql+')',args:[...proposalArgs(r.proposal),...check.args]};
 }
 const where=exact+' AND '+baseGuard+extra.sql+prop.sql;
 const args=[...common,...baseArgs(r),...extra.args,...prop.args];
 if(action==='approve'){
  const result=await db.prepare(`UPDATE site_release_requests SET status='approved',approved_by=?,approved_at=? WHERE ${where}`).bind(actor,now,...args).run();
  return result.meta.changes?{...response(r),status:'approved'}:null;
 }
 const version=r.kind==='site'?r.baseRevision+1:null;
 const newlyVisible=r.kind==='site'?r.content.products.filter(p=>p.visible&&!base.site.products.some(old=>old.id===p.id&&old.visible)):[];
 const postPublish=newlyVisible.length?'pending_c4':'not_required';
 if(newlyVisible.length)await requireSiteReleaseOutboxSchema(db);
 await requireTransactionInvariants(db);
 if(version!==null)await ensureAudit(db);
 const write=r.kind==='site'
 ?db.prepare('INSERT INTO site_versions(revision,content) SELECT ?,? WHERE changes()=1').bind(version,raw.content)
 :db.prepare(`INSERT INTO seo_guides(id,slug,title,summary,body_html,product_ids_json,faq_json,updated_at)
 SELECT ?,?,?,?,?,?,?,? WHERE changes()=1 ON CONFLICT(slug) DO UPDATE SET title=excluded.title,summary=excluded.summary,body_html=excluded.body_html,product_ids_json=excluded.product_ids_json,faq_json=excluded.faq_json,updated_at=excluded.updated_at`).bind(r.proposal.id,r.content.slug,r.content.title,r.content.summary,r.content.bodyHtml,JSON.stringify(r.content.products.map(p=>p.id)),JSON.stringify(r.content.faq),now);
 const appliedDetail=version?'Publicada na Versão '+version+' após aplicação explícita.':'Guia publicado após aplicação explícita.';
 const stateGuard="EXISTS(SELECT 1 FROM site_release_requests WHERE id=? AND fingerprint=? AND status='published' AND decided_by=? AND decided_at=? AND published_revision IS ?)";
 const stateParams=[id,seen,actor,now,version];
 const materialGuard=version!==null?{sql:'NOT EXISTS(SELECT 1 FROM site_versions WHERE revision=? AND content=?) OR NOT EXISTS(SELECT 1 FROM publication_audit WHERE revision=?)',args:[version,raw.content,version]}:
  {sql:"NOT EXISTS(SELECT 1 FROM seo_guides WHERE slug=? AND title=? AND summary=? AND body_html=? AND product_ids_json=? AND faq_json=? AND updated_at=?)",args:[r.content.slug,r.content.title,r.content.summary,r.content.bodyHtml,JSON.stringify(r.content.products.map(p=>p.id)),JSON.stringify(r.content.faq),now]};
 const tasks=newlyVisible.flatMap(p=>['creative','seo',...((p.images||[]).length<=1?['gallery']:[])].map(kind=>({id:id+':'+p.id+':'+kind,productId:p.id,kind,product:p})));
 const taskGuard=tasks.length?{sql:` OR (SELECT count(*) FROM site_release_outbox WHERE release_id=?)<>? OR EXISTS(
 SELECT 1 FROM json_each(?) j WHERE NOT EXISTS(SELECT 1 FROM site_release_outbox o WHERE o.id=json_extract(j.value,'$.id') AND o.release_id=? AND o.product_id=json_extract(j.value,'$.productId') AND o.kind=json_extract(j.value,'$.kind') AND o.site_revision=? AND o.release_fingerprint=? AND json(o.product_json)=json(json_extract(j.value,'$.product')) AND o.state='pending' AND o.attempts=0 AND o.created_at=?))`,args:[id,tasks.length,JSON.stringify(tasks),id,version,seen,now]}:{sql:'',args:[]};
 const proposalState=r.proposal?{sql:" OR NOT EXISTS(SELECT 1 FROM ai_proposals WHERE "+proposalColumns.map(k=>'ai_proposals.'+k+' IS ?').join(' AND ')+" AND status='applied' AND detail=?)",args:[...proposalColumns.map(k=>r.proposal[k]),appliedDetail]}:{sql:'',args:[]};
 const result=await db.batch([
  db.prepare(`UPDATE site_release_requests SET status='published',decided_by=?,decided_at=?,published_revision=?,post_publish_state=? WHERE ${where}`).bind(actor,now,version,postPublish,...args),
  write,
  ...(r.proposal?[db.prepare("UPDATE ai_proposals SET status='applied',detail=? WHERE id=? AND changes()=1").bind(appliedDetail,r.proposal.id)]:[]),
  transactionInvariantStatement(db,{sql:stateGuard+' AND ('+materialGuard.sql+taskGuard.sql+proposalState.sql+')',args:[...stateParams,...materialGuard.args,...taskGuard.args,...proposalState.args]})
 ]);
 if(!result[0].meta.changes)return null;
 // An AFTER INSERT trigger enqueues all exact tasks inside the same batch.
 // Nothing is sent or processed during publication.
 const outbox=(await siteReleaseOutboxSummaries(db,[r.id]).catch(()=>new Map([[r.id,{available:false,counts:{pending:0,running:0,retry:0,done:0,skipped:0,failed:0,total:0},readError:true}]]))).get(r.id);
 return {...response(r),status:'published',revision:version,postPublish,outbox};
}
