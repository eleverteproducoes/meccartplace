import { PREVIEW_ORIGIN } from './human-publication-policy.js';
import { ensureTeam } from './ai-team.js';
import { requireSiteReleaseOutboxSchema, backfillSiteReleaseOutbox, verifyOutboxItem } from './site-release-outbox.js';

const MAX_PER_RUN=6, LEASE_MS=60_000, MAX_BACKOFF_MS=900_000;
const cleanLimit=n=>Number.isSafeInteger(n)?Math.min(MAX_PER_RUN,Math.max(0,n)):MAX_PER_RUN;
const enabled=env=>env?.MELI_OAUTH_ORIGIN===PREVIEW_ORIGIN&&env?.REVIEW_DEDUP_PREVIEW==='1'&&env?.TRAFFIC_DB;
const shortHash=async value=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value))),n=>n.toString(16).padStart(2,'0')).join('').slice(0,16);
const claimable=`attempts<max_attempts AND ((state IN ('pending','retry') AND available_at<=?) OR (state='running' AND lease_expires_at<=?))`;
const leased=`id=? AND state='running' AND lease_token=? AND attempts=? AND lease_expires_at>?`;
const leaseArgs=(row,now)=>[row.id,row.lease_token,row.attempts,now];
const terminalBudget=`attempts>=max_attempts AND ((state IN ('pending','retry') AND available_at<=?) OR (state='running' AND lease_expires_at<=?))`;

async function expireBudget(db,now,limit){
  const res=await db.prepare(`UPDATE site_release_outbox SET state='failed',reason='ATTEMPTS_EXHAUSTED',lease_token=NULL,lease_expires_at=NULL,finished_at=?,updated_at=?
    WHERE id IN (SELECT id FROM site_release_outbox WHERE ${terminalBudget} ORDER BY updated_at,id LIMIT ?)`).bind(now,now,now,now,limit).run();
  return Number(res.meta.changes)||0;
}
async function claim(db,id,now){
  const token=crypto.randomUUID();
  const result=await db.prepare(`UPDATE site_release_outbox SET state='running',attempts=attempts+1,lease_token=?,lease_expires_at=?,reason='',updated_at=?
    WHERE id=? AND ${claimable}`).bind(token,now+LEASE_MS,now,id,now,now).run();
  if(!result.meta.changes)return null;
  return db.prepare("SELECT * FROM site_release_outbox WHERE id=? AND lease_token=? AND state='running'").bind(id,token).first();
}
async function markSkipped(db,row,now){
  const result=await db.prepare(`UPDATE site_release_outbox SET state='skipped',reason='STALE_RELEASE_OR_PRODUCT',lease_token=NULL,lease_expires_at=NULL,finished_at=?,updated_at=? WHERE ${leased}`)
   .bind(now,now,...leaseArgs(row,now)).run();
  return result.meta.changes?'skipped':'lost';
}
async function markFailure(db,row,now,reason){
  const exhausted=row.attempts>=row.max_attempts;
  const next=now+Math.min(MAX_BACKOFF_MS,30_000*(2**Math.min(8,row.attempts-1)));
  const result=await db.prepare(`UPDATE site_release_outbox SET state=?,reason=?,available_at=?,lease_token=NULL,lease_expires_at=NULL,finished_at=?,updated_at=? WHERE ${leased}`)
   .bind(exhausted?'failed':'retry',reason,exhausted?now:next,exhausted?now:null,now,...leaseArgs(row,now)).run();
  return result.meta.changes?(exhausted?'failed':'retry'):'lost';
}
function exactGuard(row,verified,now){
  // Check the same database snapshots inside the write transaction, not only
  // before an await. Accept later unrelated site revisions only after rereading
  // and validating the exact same visible product with verifyOutboxItem.
  return {
    sql:leased+` AND release_id=? AND product_id=? AND kind=? AND site_revision=? AND release_fingerprint=? AND product_json=?
      AND EXISTS(SELECT 1 FROM site_release_requests r WHERE r.id=? AND r.status='published' AND r.kind='site'
         AND r.fingerprint=? AND r.published_revision=? AND r.content IS ? AND r.base_content IS ?
         AND r.approved_by=? AND r.approved_at=? AND r.decided_by=? AND r.decided_at=?)
      AND COALESCE((SELECT MAX(revision) FROM site_versions),0)=?
      AND (SELECT content FROM site_versions ORDER BY revision DESC LIMIT 1) IS ?
      AND EXISTS(SELECT 1 FROM site_versions WHERE revision=? AND content IS ?)`,
    args:[...leaseArgs(row,now),row.release_id,row.product_id,row.kind,row.site_revision,row.release_fingerprint,row.product_json,
       row.release_id,row.release_fingerprint,row.site_revision,verified.release.content,verified.release.base_content,verified.release.approved_by,verified.release.approved_at,verified.release.decided_by,verified.release.decided_at,verified.site.revision,verified.siteContent,row.site_revision,verified.release.content]
  };
}
async function queueCreative(db,row,verified,now){
  const guard=exactGuard(row,verified,now);
  const group=row.product_id+'::instagram::conversao::standard';
  const newId='req-'+await shortHash(group);
  // Standard group attaches evidence to an existing request instead of
  // creating a second draft or reopening one already prepared.
  const evidence=`Produto recém-publicado · revisão ${row.site_revision} · ${row.release_id}`;
  const reason='Novo produto publicado — preparar criativo inicial';
  const [done]=await db.batch([
    db.prepare(`UPDATE site_release_outbox SET state='done',reason='QUEUED_CREATIVE_REQUEST',
      output_id=COALESCE((SELECT id FROM ai_creative_requests WHERE group_key=?),?),lease_token=NULL,lease_expires_at=NULL,finished_at=?,updated_at=?
      WHERE ${guard.sql}
        AND NOT EXISTS(SELECT 1 FROM ai_creative_requests WHERE id=? AND group_key<>?)
        AND NOT EXISTS(SELECT 1 FROM ai_creative_requests WHERE group_key=? AND (product_id<>? OR channel<>'instagram' OR goal<>'conversao'))
        AND NOT EXISTS(SELECT 1 FROM ai_creative_request_items i JOIN ai_creative_requests r ON r.id=i.request_id
          WHERE r.group_key=? AND i.agent_id='siteeditor' AND i.evidence=? AND (i.reason<>? OR i.format<>'both'))`)
      .bind(group,newId,now,now,...guard.args,newId,group,group,row.product_id,group,evidence,reason),
    // First mark the leased item done, then queue its effect only when that
    // exact update changed one row. No OR IGNORE of arbitrary errors: any SQL
    // failure rolls back both changes in this D1 batch.
    db.prepare(`INSERT INTO ai_creative_requests(id,group_key,product_id,channel,format,goal,reason,status,created_at,updated_at)
      SELECT output_id,?,?,'instagram','both','conversao',?,'open',?,? FROM site_release_outbox WHERE id=? AND changes()=1
      ON CONFLICT(group_key) DO UPDATE SET updated_at=ai_creative_requests.updated_at`)
      .bind(group,row.product_id,reason,now,now,row.id),
    db.prepare(`INSERT INTO ai_creative_request_items(request_id,agent_id,evidence,reason,format,created_at)
      SELECT id,'siteeditor',?,?, 'both',? FROM ai_creative_requests WHERE group_key=? AND changes()=1
      ON CONFLICT(request_id,agent_id,evidence) DO NOTHING`).bind(evidence,reason,now,group),
    // A downstream trigger may suppress an insert without throwing. Assert
    // the exact effect exists; the immutable/terminal-output constraints
    // abort this transaction if it does not.
    db.prepare(`UPDATE site_release_outbox SET output_id=NULL WHERE id=? AND state='done' AND finished_at=?
      AND NOT EXISTS(SELECT 1 FROM ai_creative_requests r JOIN ai_creative_request_items i ON i.request_id=r.id
       WHERE r.id=site_release_outbox.output_id AND r.group_key=? AND r.product_id=? AND r.channel='instagram' AND r.goal='conversao'
       AND i.agent_id='siteeditor' AND i.evidence=? AND i.reason=? AND i.format='both')`)
      .bind(row.id,now,group,row.product_id,evidence,reason)
  ]);
  return Boolean(done.meta.changes);
}
async function queueNotification(db,row,verified,now){
  const guard=exactGuard(row,verified,now),id='msg-'+await shortHash(row.id);
  const seo=row.kind==='seo';
  const agent=seo?'publisher':'producthunter',topic=seo?'Validação SEO pós-publicação':'Galeria pós-publicação';
  const message=(seo
   ?`O produto "${verified.product.name}" foi publicado na revisão ${row.site_revision}. Revise título, descrição e SEO e proponha ajustes para revisão humana.`
   :`O produto "${verified.product.name}" tem poucas fotos. Pesquise a mesma variante/anúncio e proponha galeria somente com autorização, para revisão humana.`).slice(0,420);
  const [done]=await db.batch([
    db.prepare(`UPDATE site_release_outbox SET state='done',reason=?,output_id=?,lease_token=NULL,lease_expires_at=NULL,finished_at=?,updated_at=?
      WHERE ${guard.sql}
      AND NOT EXISTS(SELECT 1 FROM ai_messages WHERE id=? AND (from_agent<>'siteeditor' OR to_agent<>? OR topic<>? OR message<>? OR proposal_id<>?))`)
      .bind(seo?'QUEUED_SEO_MESSAGE':'QUEUED_GALLERY_MESSAGE',id,now,now,...guard.args,id,agent,topic,message,row.release_id),
    db.prepare(`INSERT INTO ai_messages(id,created_at,from_agent,to_agent,topic,message,proposal_id)
      SELECT ?,?,'siteeditor',?,?,?,? WHERE changes()=1 ON CONFLICT(id) DO NOTHING`)
       .bind(id,now,agent,topic,message,row.release_id),
    db.prepare(`UPDATE site_release_outbox SET output_id=NULL WHERE id=? AND state='done' AND finished_at=?
      AND NOT EXISTS(SELECT 1 FROM ai_messages WHERE id=site_release_outbox.output_id AND from_agent='siteeditor' AND to_agent=? AND topic=? AND message=? AND proposal_id=?)`)
       .bind(row.id,now,agent,topic,message,row.release_id)
  ]);
  return Boolean(done.meta.changes);
}
async function execute(db,row,clock){
  try{
    const verified=await verifyOutboxItem(db,row);
    if(!verified)return markSkipped(db,row,clock());
    const now=clock();
    const ok=row.kind==='creative'?await queueCreative(db,row,verified,now):
       ['seo','gallery'].includes(row.kind)?await queueNotification(db,row,verified,now):false;
    if(ok)return 'done';
    // A site edit raced the claim or another executor acquired the lease.
    // Never manufacture a success receipt, and never retry a stale product.
    if(!await verifyOutboxItem(db,row))return markSkipped(db,row,clock());
    return markFailure(db,row,clock(),'TASK_CONFLICT');
  }catch{
    // Raw SQL errors can contain private content/parameters. Store only
    // fixed operational codes; the task remains recoverable after backoff.
    return markFailure(db,row,clock(),'TASK_WRITE_FAILED');
  }
}

/** Worker-only deterministic internal handoff. No network/fetch/generation. */
export async function drainSiteReleaseOutbox(env,{limit=MAX_PER_RUN,clock=Date.now}={}){
  if(!enabled(env))return {enabled:false,backfilled:0,done:0,skipped:0,retry:0,failed:0,lost:0};
  const db=env.TRAFFIC_DB,total=cleanLimit(limit),now=clock();
  const stats={enabled:true,backfilled:0,done:0,skipped:0,retry:0,failed:0,lost:0};
  await requireSiteReleaseOutboxSchema(db);
  // Old C2 ledger publications are eligible only on exact independently
  // approved, published snapshots. The helper never infers approval.
  const backfilled=await backfillSiteReleaseOutbox(db,{limit:5});
  stats.backfilled=Number(backfilled?.enqueued)||0;
  if(!total)return stats;
  stats.failed+=await expireBudget(db,now,total);
  const {results}=await db.prepare(`SELECT id FROM site_release_outbox WHERE ${claimable}
    ORDER BY available_at,created_at,id LIMIT ?`).bind(now,now,total).all();
  let prepared=true;
  if(results?.length){try{await ensureTeam(db);}catch{prepared=false;}} // local schema only, no provider call.
  for(const item of results||[]){
    const row=await claim(db,item.id,clock());
    if(!row)continue;
    try{stats[prepared?await execute(db,row,clock):await markFailure(db,row,clock(),'TASK_DEPENDENCY_UNAVAILABLE')]++;}
    catch{stats.lost++;} // lease expiry recovers a task if even the retry-write failed.
  }
  return stats;
}
