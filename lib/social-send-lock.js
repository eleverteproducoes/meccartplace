// Shared by both Meta actions and the manual receipt. Never retry an unconfirmed send.
export async function ensureSocialSendLock(db){
 await db.prepare(`CREATE TABLE IF NOT EXISTS instagram_feed_attempts (
  campaign_id TEXT PRIMARY KEY, proposal_id TEXT NOT NULL, fingerprint TEXT NOT NULL, started_at INTEGER NOT NULL,
  state TEXT NOT NULL, container TEXT NOT NULL DEFAULT '', media TEXT NOT NULL DEFAULT '', permalink TEXT NOT NULL DEFAULT '')`).run();
}
export const MANUAL_CHANNELS=new Set(['instagram','facebook','tiktok','youtube','whatsapp']);
