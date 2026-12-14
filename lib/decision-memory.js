const windowMinutes = 1440;
const minimumViews = 30;
const publicationPrefix = 'Publicada na Versão ';
const decisionSources = `
 SELECT p.id,p.kind,p.title,a.revision,a.published_at,
  CASE WHEN p.kind='create_product' THEN json_extract(s.content,'$.products[0].id')
       ELSE json_extract(p.payload_json,'$.productId') END AS product_id
 FROM ai_proposals p
 JOIN publication_audit a ON a.revision=CAST(substr(p.detail,length('${publicationPrefix}')+1) AS INTEGER)
 JOIN site_versions s ON s.revision=a.revision
 WHERE p.status='applied' AND p.detail LIKE '${publicationPrefix}%'
`;

export async function ensureDecisionMemory(db) {
 await db.batch([
  db.prepare('CREATE TABLE IF NOT EXISTS publication_audit (revision INTEGER PRIMARY KEY, published_at INTEGER NOT NULL)'),
  db.prepare(`
  CREATE TABLE IF NOT EXISTS ai_decision_observations (
   proposal_id TEXT PRIMARY KEY, revision INTEGER NOT NULL, product_id TEXT NOT NULL,
   measured_at INTEGER NOT NULL, before_views INTEGER NOT NULL, before_clicks INTEGER NOT NULL,
   after_views INTEGER NOT NULL, after_clicks INTEGER NOT NULL, status TEXT NOT NULL
  )
  `),
 ]);
}

export async function hasDecisionWork(db,now) {
 const row=await db.prepare(`
  WITH sources AS (${decisionSources})
  SELECT EXISTS(SELECT 1 FROM ai_proposals WHERE status='executive_review') OR EXISTS(
   SELECT 1 FROM ai_proposals p
   LEFT JOIN ai_ceo_reviews r ON r.proposal_id=p.id AND r.decision_status=p.status
   LEFT JOIN ai_decision_observations m ON m.proposal_id=p.id
   WHERE (r.proposal_id IS NULL OR r.reviewed_at<m.measured_at)
       AND p.kind IN ('update_image','add_gallery_images','create_product','council_decision')
    AND (p.status IN ('applied','rejected','vetoed','unchanged') OR (p.kind='council_decision' AND p.status='approved'))
  ) OR EXISTS(
   SELECT 1 FROM sources s LEFT JOIN ai_decision_observations m ON m.proposal_id=s.id
   WHERE m.proposal_id IS NULL AND s.product_id IS NOT NULL AND CAST(s.published_at/60000 AS INTEGER)+?+1<=?
  ) AS pending
 `).bind(windowMinutes,Math.floor(now/60000)).first();
 return Boolean(row?.pending);
}

export async function measureDecisionMemory(db,now=Date.now()) {
 const minute=Math.floor(now/60000);
 const {results}=await db.prepare(`
  WITH sources AS (${decisionSources})
  SELECT s.* FROM sources s
  LEFT JOIN ai_decision_observations m ON m.proposal_id=s.id
  WHERE m.proposal_id IS NULL AND s.product_id IS NOT NULL
    AND CAST(s.published_at/60000 AS INTEGER)+?+1<=?
  ORDER BY s.published_at,s.id LIMIT 8
 `).bind(windowMinutes,minute).all();
 for(const row of results){
  const published=Math.floor(row.published_at/60000);
  const start=published-windowMinutes,end=published+windowMinutes+1;
  const totals=await db.prepare(`
   SELECT COALESCE(SUM(CASE WHEN minute<? AND event='view' THEN total END),0) AS before_views,
          COALESCE(SUM(CASE WHEN minute<? AND event=? THEN total END),0) AS before_clicks,
          COALESCE(SUM(CASE WHEN minute>? AND event='view' THEN total END),0) AS after_views,
          COALESCE(SUM(CASE WHEN minute>? AND event=? THEN total END),0) AS after_clicks
   FROM traffic WHERE minute>=? AND minute<? AND event IN ('view',?)
  `).bind(published,published,row.product_id,published,published,row.product_id,start,end,row.product_id).first();
  const overlap=await db.prepare('SELECT 1 AS present FROM publication_audit WHERE revision<>? AND published_at>=? AND published_at<? LIMIT 1')
   .bind(row.revision,start*60000,end*60000).first();
  const status=row.kind==='create_product'?'new_product'
   :totals.before_views<minimumViews||totals.after_views<minimumViews?'low_traffic'
   :overlap?'overlap':'comparable';
  await db.prepare(`
   INSERT OR IGNORE INTO ai_decision_observations
    (proposal_id,revision,product_id,measured_at,before_views,before_clicks,after_views,after_clicks,status)
   VALUES(?,?,?,?,?,?,?,?,?)
  `).bind(row.id,row.revision,row.product_id,now,totals.before_views,totals.before_clicks,totals.after_views,totals.after_clicks,status).run();
 }
}

export async function decisionMemory(db,ids) {
 if(!ids.length)return new Map();
 const {results}=await db.prepare(`
  WITH sources AS (${decisionSources})
  SELECT s.id,s.title,s.revision,s.product_id,s.published_at,
   m.measured_at,m.before_views,m.before_clicks,m.after_views,m.after_clicks,m.status
  FROM sources s LEFT JOIN ai_decision_observations m ON m.proposal_id=s.id
  WHERE s.id IN (SELECT value FROM json_each(?))
 `).bind(JSON.stringify(ids)).all();
 return new Map(results.map(row=>[row.id,row]));
}

export async function recentDecisionEvidence(db) {
 const {results}=await db.prepare(`
  SELECT p.title,m.product_id,m.revision,m.status,m.before_views,m.before_clicks,m.after_views,m.after_clicks
  FROM ai_decision_observations m JOIN ai_proposals p ON p.id=m.proposal_id
  ORDER BY m.revision DESC LIMIT 8
 `).all();
 return results;
}
