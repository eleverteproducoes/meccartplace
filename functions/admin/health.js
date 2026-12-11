// Rota administrativa: protegida pelo middleware /admin.
export async function onRequestGet({ env }) {
  const db = env.TRAFFIC_DB;
  const checks = { database: false, traffic: false, catalog: false, automation: false };
  let automation = { state: 'unknown', enabled: null, lastFinished: null, fresh: false };
  if (db) {
    try { await db.prepare('SELECT 1 AS ok').first(); checks.database = true; } catch {}
    if (checks.database) {
      try { await db.prepare('SELECT minute, event, total FROM traffic LIMIT 1').first(); checks.traffic = true; } catch {}
      try { await db.prepare('SELECT revision, content FROM site_versions LIMIT 1').first(); checks.catalog = true; } catch {}
      try {
        const row = await db.prepare('SELECT enabled, started, finished, status FROM automation_state WHERE id=1').first();
        if (row) {
          checks.automation = true;
          const state = ['pending','running','ok','error'].includes(row.status) ? row.status : 'unknown';
          automation = { state, enabled: row.enabled === 1, lastFinished: row.finished > 0 ? new Date(row.finished).toISOString() : null, fresh: row.enabled === 1 && state === 'ok' && Date.now() - row.finished >= 0 && Date.now() - row.finished < 3600000 };
        }
      } catch {}
    }
  }
  let oauth = { configured: Boolean(env.MELI_CLIENT_ID && env.MELI_CLIENT_SECRET && env.MELI_TOKEN_KEY), authorized: false, expires: null }; if(db) { try { const row=await db.prepare('SELECT expires FROM meli_oauth_credentials WHERE id=1').first(); if(row){oauth.authorized=true;oauth.expires=new Date(row.expires).toISOString();} } catch {} }
  const configured = { pagesMarketplaceToken: Boolean(env.MELI_ACCESS_TOKEN), pagesAffiliateOffers: Boolean(env.MELI_AFFILIATE_OFFERS) };
  return Response.json({ checks, automation, configured, oauth, checkedAt: new Date().toISOString() }, { headers: { 'Cache-Control': 'no-store' } });
}
