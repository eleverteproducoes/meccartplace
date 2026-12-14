import { ensureMarketing } from './marketing.js';

const dayMs = 86400000;
const day = value => new Date(value).toISOString().slice(0, 10);

export async function ensureCreativePublications(db) {
  await db.prepare(`CREATE TABLE IF NOT EXISTS creative_publications (
    creative_id TEXT PRIMARY KEY, version INTEGER NOT NULL, published_at INTEGER NOT NULL)`).run();
}

export async function campaignFatigue(db, now = Date.now()) {
  await Promise.all([ensureMarketing(db), ensureCreativePublications(db)]);
  const start = Date.parse(day(now) + 'T00:00:00Z');
  const oldStart = day(start - 14 * dayMs);
  const recentStart = day(start - 7 * dayMs);
  const end = day(start - dayMs);
  const { results } = await db.prepare(`
    WITH original AS (
      SELECT a.campaign_id, a.product_id, a.id AS creative_id, a.updated_at AS version, p.published_at
      FROM ai_creatives a JOIN creative_publications p ON p.creative_id=a.id AND p.version=a.updated_at
      WHERE a.status='published'
    ), measured AS (
      SELECT c.id,c.target,c.channel,o.creative_id,o.version,
        SUM(CASE WHEN m.day<? AND m.event='view' THEN m.total ELSE 0 END) AS before_views,
        SUM(CASE WHEN m.day<? AND m.event=c.target THEN m.total ELSE 0 END) AS before_clicks,
        SUM(CASE WHEN m.day>=? AND m.event='view' THEN m.total ELSE 0 END) AS after_views,
        SUM(CASE WHEN m.day>=? AND m.event=c.target THEN m.total ELSE 0 END) AS after_clicks
      FROM marketing_campaigns c JOIN marketing_metrics m ON m.campaign=c.id AND m.day BETWEEN ? AND ?
      JOIN original o ON o.campaign_id=c.id AND o.product_id=c.target
      WHERE c.status='active' AND c.target<>'catalog'
        AND c.channel IN ('instagram','facebook')
        AND (SELECT COUNT(*) FROM original z WHERE z.campaign_id=c.id AND z.product_id=c.target)=1
        AND NOT EXISTS (SELECT 1 FROM ai_creatives a JOIN creative_publications p ON p.creative_id=a.id
          WHERE a.campaign_id=c.id AND a.product_id=c.target AND p.published_at>=?)
      GROUP BY c.id,c.target,c.channel,o.creative_id,o.version
    ) SELECT * FROM measured WHERE before_views>=100 AND after_views>=100 AND before_clicks>=12
      AND after_clicks*10<=before_clicks*6
      AND after_clicks*before_views*10<=before_clicks*after_views*6
    ORDER BY before_clicks-after_clicks DESC,id LIMIT 3`)
    .bind(recentStart,recentStart,recentStart,recentStart,oldStart,end,start-14*dayMs).all();
  return results;
}
