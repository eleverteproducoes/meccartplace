import { ensureMarketing } from './marketing.js';

export const PACE_PREVIEW='https://feature-control-theme.meccartplace.pages.dev';
export const WEEK=7*86400000;
export const paceLevels=[
 {name:'Piloto',active:1,planned:3,launches:1,clicks:0,commissionCampaigns:0},
 {name:'Expansão controlada',active:2,planned:6,launches:2,clicks:25,commissionCampaigns:1},
 {name:'Ritmo validado',active:3,planned:9,launches:3,clicks:60,commissionCampaigns:2},
];
const codes={
 MC_PACE_PLANNED:'Fila de campanhas no limite. Use ou encerre um rascunho existente antes de criar outro.',
 MC_PACE_ACTIVE:'O limite de campanhas ativas foi atingido. Acompanhe as atuais antes de liberar outra.',
 MC_PACE_WINDOW:'O limite de novas ativações em 7 dias foi atingido. Consulte a próxima vaga no Ritmo das campanhas.',
 MC_PACE_PAID:'A ativação de mídia paga não faz parte deste piloto. Requer autorização separada.',
};
export function paceError(error){
 return Object.entries(codes).find(([key])=>String(error?.message||'').includes(key))?.[1]||'';
}
const clock="(1000 * CAST(strftime('%s','now') AS INTEGER))";
const cap=(column,values)=>`(SELECT CASE level ${values.map((x,i)=>'WHEN '+i+' THEN '+x[column]).join(' ')} ELSE ${values[0][column]} END FROM campaign_pace WHERE id=1)`;
const startedRecently=`EXISTS(SELECT 1 FROM campaign_pace_launches WHERE campaign_id=NEW.id AND at_ms > ${clock}-${WEEK})`;
const condition=`SELECT CASE
 WHEN NEW.status='active' AND NEW.medium='paid_social' THEN RAISE(ABORT,'MC_PACE_PAID')
 WHEN NEW.status='active' AND (SELECT COUNT(*) FROM marketing_campaigns WHERE status='active')>=${cap('active',paceLevels)} THEN RAISE(ABORT,'MC_PACE_ACTIVE')
 WHEN NEW.status='active' AND NOT ${startedRecently} AND (SELECT COUNT(*) FROM campaign_pace_launches WHERE at_ms > ${clock}-${WEEK})>=${cap('launches',paceLevels)} THEN RAISE(ABORT,'MC_PACE_WINDOW')
 WHEN NEW.status='planned' AND (SELECT COUNT(*) FROM marketing_campaigns WHERE status='planned')>=${cap('planned',paceLevels)} THEN RAISE(ABORT,'MC_PACE_PLANNED')
 END;`;
export async function ensureCampaignPace(db){
 if(await db.prepare("SELECT 1 AS installed FROM sqlite_master WHERE type='trigger' AND name='campaign_pace_count_update'").first())return;
 await ensureMarketing(db);
 await db.batch([
  db.prepare(`CREATE TABLE IF NOT EXISTS campaign_pace(id INTEGER PRIMARY KEY CHECK(id=1),level INTEGER NOT NULL DEFAULT 0 CHECK(level BETWEEN 0 AND 2),
   version INTEGER NOT NULL DEFAULT 1, since_ms INTEGER NOT NULL)`),
  db.prepare(`INSERT OR IGNORE INTO campaign_pace(id,since_ms) VALUES(1,${clock})`),
  db.prepare('CREATE TABLE IF NOT EXISTS campaign_pace_launches(seq INTEGER PRIMARY KEY AUTOINCREMENT,campaign_id TEXT NOT NULL,at_ms INTEGER NOT NULL)'),
  db.prepare('CREATE INDEX IF NOT EXISTS campaign_pace_at ON campaign_pace_launches(at_ms)'),
  db.prepare('CREATE TABLE IF NOT EXISTS campaign_pace_history(seq INTEGER PRIMARY KEY AUTOINCREMENT,level INTEGER NOT NULL,updated_ms INTEGER NOT NULL,reason TEXT NOT NULL)'),
  db.prepare(`CREATE TRIGGER IF NOT EXISTS campaign_pace_guard_insert BEFORE INSERT ON marketing_campaigns
   WHEN NEW.status IN ('planned','active')
   BEGIN ${condition} END`),
  db.prepare(`CREATE TRIGGER IF NOT EXISTS campaign_pace_guard_status BEFORE UPDATE OF status ON marketing_campaigns
   WHEN OLD.status<>NEW.status AND NEW.status IN ('planned','active')
   BEGIN ${condition} END`),
  db.prepare(`CREATE TRIGGER IF NOT EXISTS campaign_pace_count_insert AFTER INSERT ON marketing_campaigns
   WHEN NEW.status='active' AND NOT ${startedRecently} BEGIN INSERT INTO campaign_pace_launches(campaign_id,at_ms) VALUES(NEW.id,${clock}); END`),
  db.prepare(`CREATE TRIGGER IF NOT EXISTS campaign_pace_count_update AFTER UPDATE OF status ON marketing_campaigns
   WHEN OLD.status<>'active' AND NEW.status='active' AND NOT ${startedRecently}
   BEGIN INSERT INTO campaign_pace_launches(campaign_id,at_ms) VALUES(NEW.id,${clock}); END`),
 ]);
}
export function paceEligible(s,e,target,now){
 const next=paceLevels[target];
 return next&&target===s.level+1&&now-s.since_ms>=WEEK&&e.clicks>=next.clicks&&e.commissionCampaigns>=next.commissionCampaigns;
}
const evidenceSql=`WITH started AS (SELECT campaign_id,MIN(at_ms) AS started FROM campaign_pace_launches GROUP BY campaign_id)
 SELECT COALESCE((SELECT SUM(m.total) FROM marketing_metrics m JOIN marketing_campaigns c ON c.id=m.campaign JOIN started a ON a.campaign_id=c.id
  WHERE m.event<>'view' AND c.target=m.event AND m.day>=? AND m.day<=? AND m.day>=date(a.started/1000,'unixepoch')),0) AS clicks,
 (SELECT COUNT(DISTINCT l.campaign_id) FROM affiliate_commissions a JOIN affiliate_campaign_labels l ON l.partner=a.partner AND l.label=a.label
  JOIN started b ON b.campaign_id=l.campaign_id JOIN marketing_campaigns c ON c.id=l.campaign_id AND c.target<>'catalog'
  WHERE a.status='approved' AND a.amount_cents>0 AND a.reported_on>=? AND a.reported_on<=? AND a.reported_on>=date(b.started/1000,'unixepoch')) AS commissionCampaigns`;
const bounds=now=>[new Date(now-29*86400000).toISOString().slice(0,10),new Date(now).toISOString().slice(0,10)];
export async function readCampaignPace(db,now=Date.now()){
 const [since,through]=bounds(now);
 const [s,counts,starts,e,history]=await db.batch([
  db.prepare('SELECT level,version,since_ms FROM campaign_pace WHERE id=1'),
  db.prepare("SELECT COUNT(*) FILTER (WHERE status='planned') AS planned, COUNT(*) FILTER (WHERE status='active') AS active FROM marketing_campaigns"),
  db.prepare('SELECT at_ms FROM campaign_pace_launches WHERE at_ms>? ORDER BY at_ms,seq').bind(now-WEEK),
  db.prepare(evidenceSql).bind(since,through,since,through),
  db.prepare('SELECT level,updated_ms,reason FROM campaign_pace_history ORDER BY seq DESC LIMIT 5'),
 ]);
 const state=s.results[0],evidence=e.results[0],current=paceLevels[state.level],capacity=counts.results[0],used=starts.results.length;
 return {...state,current,capacity,used,evidence,history:history.results,next:paceLevels[state.level+1]||null,
  canAdvance:Boolean(paceEligible(state,evidence,state.level+1,now)),
  nextStart:used>=current.launches?starts.results[used-current.launches].at_ms+WEEK:null};
}
export async function setCampaignPace(db,{target,version,reason},now=Date.now()){
 if(!Number.isSafeInteger(target)||!paceLevels[target]||!Number.isSafeInteger(version)||version<1||
  typeof reason!=='string'||reason.trim().length<8||reason.length>240)return false;
 const [since,through]=bounds(now);
 const next=paceLevels[target];
 const [write]=await db.batch([
  db.prepare(`UPDATE campaign_pace SET level=?,version=version+1,since_ms=? WHERE id=1 AND version=? AND
    (?<level OR (?=level+1 AND since_ms<=? AND EXISTS(
      SELECT 1 FROM (${evidenceSql}) e WHERE e.clicks>=? AND e.commissionCampaigns>=?)))`)
   .bind(target,now,version,target,target,now-WEEK,since,through,since,through,next.clicks,next.commissionCampaigns),
  db.prepare('INSERT INTO campaign_pace_history(level,updated_ms,reason) SELECT ?,?,? WHERE changes()=1').bind(target,now,reason.trim()),
 ]);
 return Boolean(write.meta.changes);
}
