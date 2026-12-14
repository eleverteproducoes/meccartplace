import { ensureMarketing } from './marketing.js';
import { ensureFinance } from './finance.js';
import { readSite } from './site.js';
import { verifiedOffers } from './agent-policy.js';
import { campaignId, productId } from '../assets/marketing-model.js';
import { today, validDate } from '../assets/finance-model.js';

const decisions = new Set(['repeat', 'adjust', 'stop', 'inconclusive']);
const clean = (value, max) => typeof value === 'string' && value.trim().length <= max ? value.trim() : '';

export async function ensureExperiments(db) {
  await db.prepare(`CREATE TABLE IF NOT EXISTS marketing_experiments (
    id TEXT PRIMARY KEY, campaign_id TEXT NOT NULL, name TEXT NOT NULL, hypothesis TEXT NOT NULL,
    variable TEXT NOT NULL DEFAULT '', variants_json TEXT NOT NULL DEFAULT '[]', creative_ids_json TEXT NOT NULL DEFAULT '[]',
    starts TEXT NOT NULL, ends TEXT NOT NULL, decision TEXT, conclusion TEXT, closed_at INTEGER,
    created_at INTEGER NOT NULL
  )`).run();
  const { results: cols } = await db.prepare('PRAGMA table_info(marketing_experiments)').all();
  const existing = new Set((cols || []).map(c => c.name));
  for (const [col, def] of [
    ['variable', "TEXT NOT NULL DEFAULT ''"],
    ['variants_json', "TEXT NOT NULL DEFAULT '[]'"],
    ['creative_ids_json', "TEXT NOT NULL DEFAULT '[]'"],
  ]) {
    if (!existing.has(col)) {
      await db.prepare(`ALTER TABLE marketing_experiments ADD COLUMN ${col} ${def}`).run().catch(() => {});
    }
  }
}

async function metricsForCampaign(db, campId, target, starts, ends) {
  const [clicksRow, viewsRow, estRow, confRow, recRow] = await Promise.all([
    db.prepare('SELECT COALESCE(SUM(total),0) AS total FROM marketing_metrics WHERE campaign=? AND day BETWEEN ? AND ? AND event=?').bind(campId, starts, ends, target).first(),
    db.prepare("SELECT COALESCE(SUM(total),0) AS total FROM marketing_metrics WHERE campaign=? AND day BETWEEN ? AND ? AND event='view'").bind(campId, starts, ends).first(),
    db.prepare("SELECT COALESCE(SUM(f.amount),0) AS total FROM finance_commission_sources s JOIN finance_entries f ON f.id=s.entry_id WHERE s.campaign_id=? AND f.kind='commission' AND f.status='estimated' AND f.event_date BETWEEN ? AND ?").bind(campId, starts, ends).first(),
    db.prepare("SELECT COALESCE(SUM(f.amount),0) AS total FROM finance_commission_sources s JOIN finance_entries f ON f.id=s.entry_id WHERE s.campaign_id=? AND f.kind='commission' AND f.status='approved' AND f.event_date BETWEEN ? AND ?").bind(campId, starts, ends).first(),
    db.prepare("SELECT COALESCE(SUM(f.amount),0) AS total FROM finance_commission_sources s JOIN finance_entries f ON f.id=s.entry_id WHERE s.campaign_id=? AND f.kind='commission' AND f.status='received' AND f.event_date BETWEEN ? AND ?").bind(campId, starts, ends).first(),
  ]);
  const estimated = Number(estRow?.total || 0);
  const confirmedOnly = Number(confRow?.total || 0);
  const received = Number(recRow?.total || 0);
  return {
    views: Number(viewsRow?.total || 0),
    clicks: Number(clicksRow?.total || 0),
    estimated,
    confirmed: confirmedOnly + received,
    confirmedOnly,
    received,
  };
}

export async function experiments(db, limit = 100) {
  await Promise.all([ensureExperiments(db), ensureMarketing(db), ensureFinance(db)]);
  const { results } = await db.prepare(`SELECT e.*, c.name AS campaign_name, c.channel, c.target,
    COALESCE((SELECT SUM(m.total) FROM marketing_metrics m
      WHERE m.campaign=e.campaign_id AND m.day BETWEEN e.starts AND e.ends AND m.event=c.target), 0) AS clicks,
    COALESCE((SELECT SUM(m.total) FROM marketing_metrics m
      WHERE m.campaign=e.campaign_id AND m.day BETWEEN e.starts AND e.ends AND m.event='view'), 0) AS views,
    COALESCE((SELECT SUM(f.amount) FROM finance_commission_sources s JOIN finance_entries f ON f.id=s.entry_id
      WHERE s.campaign_id=e.campaign_id AND f.kind='commission' AND f.status='estimated'
        AND f.event_date BETWEEN e.starts AND e.ends), 0) AS estimated,
    COALESCE((SELECT SUM(f.amount) FROM finance_commission_sources s JOIN finance_entries f ON f.id=s.entry_id
      WHERE s.campaign_id=e.campaign_id AND f.kind='commission' AND f.status='approved'
        AND f.event_date BETWEEN e.starts AND e.ends), 0) AS confirmed_only,
    COALESCE((SELECT SUM(f.amount) FROM finance_commission_sources s JOIN finance_entries f ON f.id=s.entry_id
      WHERE s.campaign_id=e.campaign_id AND f.kind='commission' AND f.status='received'
        AND f.event_date BETWEEN e.starts AND e.ends), 0) AS received,
    COALESCE((SELECT SUM(f.amount) FROM finance_commission_sources s JOIN finance_entries f ON f.id=s.entry_id
      WHERE s.campaign_id=e.campaign_id AND f.kind='commission' AND f.status IN ('approved','received')
        AND f.event_date BETWEEN e.starts AND e.ends), 0) AS confirmed
    FROM marketing_experiments e JOIN marketing_campaigns c ON c.id=e.campaign_id
    ORDER BY (e.decision IS NOT NULL), e.created_at DESC, e.id LIMIT ?`).bind(limit).all();

  const enriched = [];
  for (const row of results) {
    let variants = [];
    let creativeIds = [];
    try { variants = JSON.parse(row.variants_json || '[]'); } catch {}
    try { creativeIds = JSON.parse(row.creative_ids_json || '[]'); } catch {}
    const variantMetrics = [];
    for (const v of (Array.isArray(variants) ? variants : [])) {
      if (v && campaignId(v.campaignId)) {
        const m = await metricsForCampaign(db, v.campaignId, row.target, row.starts, row.ends);
        variantMetrics.push({ ...v, ...m });
      }
    }
    const totalEstimated = variantMetrics.length ? variantMetrics.reduce((s, v) => s + v.estimated, 0) : Number(row.estimated || 0);
    const totalConfirmedOnly = variantMetrics.length ? variantMetrics.reduce((s, v) => s + v.confirmedOnly, 0) : Number(row.confirmed_only || 0);
    const totalReceived = variantMetrics.length ? variantMetrics.reduce((s, v) => s + v.received, 0) : Number(row.received || 0);
    const totalConfirmed = variantMetrics.length ? variantMetrics.reduce((s, v) => s + v.confirmed, 0) : Number(row.confirmed || 0);
    enriched.push({
      ...row,
      estimated: totalEstimated,
      confirmed_only: totalConfirmedOnly,
      received: totalReceived,
      confirmed: totalConfirmed,
      attributionAvailable: (totalEstimated + totalConfirmed) > 0,
      variants: variantMetrics,
      creativeIds: Array.isArray(creativeIds) ? creativeIds : [],
    });
  }
  return enriched;
}

export async function saveExperiment(db, body, now = Date.now()) {
  await ensureExperiments(db);
  if (typeof body.id !== 'string' || !/^[a-f0-9-]{36}$/.test(body.id)) return false;
  if (body.action === 'close') {
    const conclusion = clean(body.conclusion, 500);
    if (!conclusion || !decisions.has(body.decision)) return false;
    const day = new Date(now).toISOString().slice(0, 10);
    const result = await db.prepare(`UPDATE marketing_experiments SET decision=?, conclusion=?, closed_at=?
      WHERE id=? AND decision IS NULL AND (ends<? OR ?='inconclusive')`)
      .bind(body.decision, conclusion, now, body.id, day, body.decision).run();
    return Boolean(result.meta.changes);
  }
  const name = clean(body.name, 80);
  const hypothesis = clean(body.hypothesis, 300);
  const variable = clean(body.variable || '', 120);
  const variants = Array.isArray(body.variants) ? body.variants.slice(0, 4) : [];
  const creativeIds = Array.isArray(body.creativeIds) ? body.creativeIds.filter(id => typeof id === 'string' && id.length <= 64).slice(0, 6) : [];
  if (body.action !== 'create' || !name || !hypothesis || !campaignId(body.campaign) ||
      !validDate(body.starts) || !validDate(body.ends) || body.starts > body.ends ||
      Date.parse(body.ends) - Date.parse(body.starts) > 89 * 86400000) return false;
  await ensureMarketing(db);
  const campaign = await db.prepare('SELECT id, target FROM marketing_campaigns WHERE id=?').bind(body.campaign).first();
  if (!productId(campaign?.target)) return false;
  const result = await db.prepare(`INSERT OR IGNORE INTO marketing_experiments
    (id, campaign_id, name, hypothesis, variable, variants_json, creative_ids_json, starts, ends, created_at)
    SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
    WHERE (SELECT COUNT(*) FROM marketing_experiments) < 100
      AND NOT EXISTS(SELECT 1 FROM marketing_experiments WHERE campaign_id=? AND starts<=? AND ends>=?)`)
    .bind(body.id, body.campaign, name, hypothesis, variable, JSON.stringify(variants), JSON.stringify(creativeIds), body.starts, body.ends, now, body.campaign, body.ends, body.starts).run();
  return Boolean(result.meta.changes);
}

export async function createLattafaAsadPilot(db, now = Date.now()) {
  await Promise.all([ensureExperiments(db), ensureMarketing(db), ensureFinance(db)]);
  const site = await readSite(db);
  const lattafa = site.products.find(p => p.visible && p.id === 'lattafa-asad') || site.products.find(p => p.visible && /asad/i.test(p.name)) || site.products.find(p => p.visible);
  if (!lattafa) throw Error('Nenhum produto visível na vitrine para montar o piloto.');
  const verified = await verifiedOffers(db, site, now).catch(() => []);
  const verifiedLattafa = verified.find(v => v.product.id === lattafa.id);
  const isTestData = !verifiedLattafa;

  const campA = 'c-' + crypto.randomUUID().replaceAll('-', '').slice(0, 24);
  const campB = 'c-' + crypto.randomUUID().replaceAll('-', '').slice(0, 24);
  const crA = 'cr-' + crypto.randomUUID().replaceAll('-', '').slice(0, 16);
  const crB = 'cr-' + crypto.randomUUID().replaceAll('-', '').slice(0, 16);
  const expId = crypto.randomUUID();
  const starts = today(new Date(now));
  const ends = new Date(Date.parse(starts + 'T00:00:00Z') + 6 * 86400000).toISOString().slice(0, 10);
  const sharedCta = 'Confira na vitrine MECCARTPLACE';
  const hookA = 'Fixação intensa por horas no dia a dia';
  const hookB = 'Perfume árabe marcante com ótimo custo-benefício';
  const priceLabel = verifiedLattafa ? (verifiedLattafa.amount / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }) : '';
  const priceAt = verifiedLattafa?.checkedAt || 0;

  await db.batch([
    db.prepare("INSERT INTO marketing_campaigns(id, name, channel, medium, status, date, caption, target, created, updated) VALUES(?, ?, 'instagram', 'social', 'planned', ?, ?, ?, ?, ?)")
      .bind(campA, `Piloto Story A · ${lattafa.name}`.slice(0, 80), starts, `${hookA} · ${sharedCta}`, lattafa.id, now, now),
    db.prepare("INSERT INTO marketing_campaigns(id, name, channel, medium, status, date, caption, target, created, updated) VALUES(?, ?, 'instagram', 'social', 'planned', ?, ?, ?, ?, ?)")
      .bind(campB, `Piloto Story B · ${lattafa.name}`.slice(0, 80), starts, `${hookB} · ${sharedCta}`, lattafa.id, now, now),
    db.prepare("INSERT INTO ai_creatives(id, created_at, updated_at, requester_id, product_id, campaign_id, format, title, price_label, price_verified_at, story_headline, story_cta, reel_script_json, caption, image_url, hypothesis, status) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,'pending_review')")
      .bind(crA, now, now, 'analyst', lattafa.id, campA, 'story', `Story A (7s) · ${lattafa.name}`.slice(0, 110), priceLabel, priceAt, hookA, sharedCta, JSON.stringify({ duration: '7s', durationSeconds: 7, triggerHook: hookA, affiliateLink: lattafa.link, imageUrls: [lattafa.image].filter(Boolean) }), `${hookA}. ${sharedCta}. (Divulgação de link de afiliado)`, lattafa.image || '', 'Variante A: foco em fixação', ),
    db.prepare("INSERT INTO ai_creatives(id, created_at, updated_at, requester_id, product_id, campaign_id, format, title, price_label, price_verified_at, story_headline, story_cta, reel_script_json, caption, image_url, hypothesis, status) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,'pending_review')")
      .bind(crB, now, now, 'analyst', lattafa.id, campB, 'story', `Story B (7s) · ${lattafa.name}`.slice(0, 110), priceLabel, priceAt, hookB, sharedCta, JSON.stringify({ duration: '7s', durationSeconds: 7, triggerHook: hookB, affiliateLink: lattafa.link, imageUrls: [lattafa.image].filter(Boolean) }), `${hookB}. ${sharedCta}. (Divulgação de link de afiliado)`, lattafa.image || '', 'Variante B: foco em custo-benefício', ),
  ]);

  const variants = [
    { label: 'Variante A', name: 'Gancho Fixação', campaignId: campA, creativeId: crA, hook: hookA },
    { label: 'Variante B', name: 'Gancho Custo-Benefício', campaignId: campB, creativeId: crB, hook: hookB },
  ];
  await saveExperiment(db, {
    action: 'create',
    id: expId,
    name: `Piloto 7d · ${lattafa.name}${isTestData ? ' (Dados de teste)' : ''}`.slice(0, 80),
    hypothesis: 'Comparar dois Stories de 7s que variam apenas o gancho inicial mantendo produto, imagem, CTA e canal iguais.',
    variable: 'Gancho inicial do Story (Fixação vs Custo-Benefício)',
    campaign: campA,
    variants,
    creativeIds: [crA, crB],
    starts,
    ends,
  }, now);

  return { id: expId, isTestData, product: lattafa.name, campaigns: [campA, campB], creatives: [crA, crB], starts, ends };
}

export async function experimentEvidence(db) {
  const rows = await experiments(db);
  return rows.filter(row => row.decision).slice(0, 6).map(({ name, hypothesis, variable, decision, conclusion, starts, ends, clicks, views, confirmed, received }) =>
    ({ name, hypothesis, variable, decision, conclusion, starts, ends, clicks, views, confirmedCents: confirmed, receivedCents: received }));
}
