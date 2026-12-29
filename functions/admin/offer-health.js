import { inspectVisibleOffers } from '../../lib/operator-queue.js';
import { state } from '../../lib/automation.js';
import { ensureMarketing } from '../../lib/marketing.js';
import { readSite } from '../../lib/site.js';
import { ensureTeam } from '../../lib/ai-team.js';
import { comparePricesBySource } from '../../lib/offer-history.js';
import { ensureReferenceAudit, inspectProductNow } from '../../lib/offer-reference-audit.js';
import { cloudPriceReview, ensureCloudPriceReview } from '../../lib/cloud-price-review.js';

const headers = { 'Cache-Control': 'no-store' };

export async function onRequestGet({ env,request }) {
  const db = env.TRAFFIC_DB;
  try {
    const [site, monitor] = await Promise.all([readSite(db), state(db), ensureMarketing(db), ensureTeam(db)]);
    const reviewReady = Promise.all([ensureCloudPriceReview(db), ensureReferenceAudit(db)]).then(() => true, () => false);
    const now = Date.now();
    const [checks, campaigns, decisions, references] = await Promise.all([
      inspectVisibleOffers(db, site, now, monitor,{requireOfficialIdentity:request?.url?new URL(request.url).origin==='https://feature-control-theme.meccartplace.pages.dev':undefined}),
      db.prepare('SELECT target,name,status,created FROM marketing_campaigns ORDER BY created DESC').all(),
      db.prepare(`SELECT json_extract(CASE WHEN json_valid(p.payload_json) THEN p.payload_json END,'$.productId') AS product_id,
        p.title,p.status,p.created_at,r.verdict,r.summary
        FROM ai_proposals p LEFT JOIN ai_ceo_reviews r ON r.proposal_id=p.id AND r.decision_status=p.status
        WHERE p.kind IN ('update_image','add_gallery_images','create_product','council_decision')
        ORDER BY p.created_at DESC`).all(),
      db.prepare(`SELECT product_id,reference_url,checked_at,result,streak FROM offer_reference_checks
        ORDER BY checked_at DESC`).all().catch(() => ({ results: [] })),
    ]);
    const comparisons = await Promise.all(
      checks.map(offer => {
        const product = site.products.find(p => p.id === offer.id);
        return product ? comparePricesBySource(db, product).catch(() => ({ sources: [], bestSource: '', bestAmount: 0, spreadCents: 0 })) : Promise.resolve({ sources: [], bestSource: '', bestAmount: 0, spreadCents: 0 });
      })
    );
    const reviews = await Promise.all(checks.map(offer => {
      const product = site.products.find(p => p.id === offer.id);
      return product ? reviewReady.then(ready => ready ? cloudPriceReview(db, product, now) : Promise.reject()).catch(() => ({
        status:'unavailable', reason:'Não foi possível ler as cotações agendadas.'
      })) : null;
    }));
    const offers = checks.map((offer, i) => ({
      ...offer,
      comparison: comparisons[i],
      cloudReview: reviews[i],
      referenceChecks: references.results.filter(row => row.product_id === offer.id).slice(0, 5)
        .map(({ reference_url, checked_at, result, streak }) => ({ checkedAt:checked_at, result, streak, listing:reference_url === offer.link })),
      campaigns: campaigns.results.filter(row => row.target === offer.id).slice(0, 5),
      decisions: decisions.results.filter(row => row.product_id === offer.id).slice(0, 5),
    }));
    return Response.json({ offers }, { headers });
  } catch {
    return Response.json({ error: 'Saúde das ofertas indisponível.' }, { status: 503, headers });
  }
}

export async function onRequestPost({ env, request }) {
  if (request.headers.get('Origin') !== new URL(request.url).origin) {
    return Response.json({ error: 'Origem inválida.' }, { status: 403, headers });
  }
  const db = env.TRAFFIC_DB;
  if (!db) return Response.json({ error: 'Banco indisponível.' }, { status: 503, headers });
  const url = new URL(request.url);
  let productId = (url.searchParams.get('product') || '').trim();
  if (!productId) {
    const body = await request.json().catch(() => ({}));
    productId = String(body?.productId || '').trim();
  }
  if (!productId) return Response.json({ error: 'Produto não informado.' }, { status: 400, headers });
  const site = await readSite(db);
  const product = (site.products || []).find(p => p.id === productId && p.visible);
  if (!product) return Response.json({ error: 'Produto visível não encontrado.' }, { status: 404, headers });
  const outcome = await inspectProductNow(db, product, Date.now());
  return Response.json({ ok: true, ...outcome }, { headers });
}
