import { manualCommercialGuard } from '../lib/manual-price-identity.js';
import { automaticVitrine, vitrinePreviewOrigin } from '../lib/automatic-publication.js';
import { humanPublicationRequired } from '../lib/human-publication-policy.js';
import { exactPriceReceiptSql,receiptBoundOfficialOffers,currentOfficialIdentityOffers } from '../lib/price-publication-receipts.js';
import { officialSnapshot } from '../lib/agent-policy.js';
import { readSite } from '../lib/site.js';
import { campaignId } from '../assets/marketing-model.js';
import { internalTrafficHref, trafficContext } from '../assets/traffic-source.js';

function esc(v) {
  return String(v || '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

const fmtPrice = cents => (Number(cents) / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

export async function onRequestGet({ env,request }) {
  const db = env.TRAFFIC_DB;
  const receiptRequired=humanPublicationRequired(env,request);
  const source=request?trafficContext(request.url):null;
  const internal=href=>source?internalTrafficHref(href,request.url,source):href;
  let site = { fields: {}, products: [] };
  let creatives = [];
  const priceStats = new Map();

  if (db) {
    try {
      site = await readSite(db);
    } catch {}
    try {
      const rows = await db
        .prepare("SELECT c.product_id, c.campaign_id, c.image_url FROM ai_creatives c JOIN ai_creative_approvals a ON a.creative_id = c.id AND a.version = c.updated_at JOIN marketing_campaigns m ON m.id = c.campaign_id AND m.status = 'active' AND m.target = c.product_id WHERE c.status = 'published' ORDER BY c.updated_at DESC LIMIT 6")
        .all();
      creatives = rows.results || [];
    } catch {}
    try {
      const since = Date.now() - 30 * 86400 * 1000;
      const hist = await db
        .prepare(`SELECT h.product_id, h.affiliate_link AS reference_url, h.amount, h.checked_at, s.source FROM offer_price_history h JOIN offer_price_sources s USING(observation_id) WHERE h.checked_at >= ? AND s.reference_url=h.affiliate_link AND s.source IN ('official','manual','mercadolivre','magalu','facebook') AND h.amount BETWEEN 1 AND 100000000 ${receiptRequired?'AND '+exactPriceReceiptSql+' AND '+await manualCommercialGuard(db):''} ORDER BY h.checked_at DESC,h.observation_id DESC`)
        .bind(since)
        .all();
      let observedOfficial={},admittedOfficial={};
      if(receiptRequired){
        const monitor=await db.prepare('SELECT * FROM automation_state WHERE id=1').first().catch(()=>null);
        observedOfficial=Object.fromEntries(Object.entries(officialSnapshot(monitor)).map(([id,o])=>[id,{...o,checkedAt:monitor.finished}]));
        admittedOfficial=await receiptBoundOfficialOffers(db,observedOfficial,site.products,Date.now()).catch(()=>({}));
        observedOfficial=await currentOfficialIdentityOffers(db,observedOfficial,site.products,Date.now()).catch(()=>({}));
      }
      const grouped = new Map();
      for (const row of hist.results || []) {
        if (!grouped.has(row.product_id)) grouped.set(row.product_id, []);
        grouped.get(row.product_id).push(row);
      }
      const now = Date.now();
      for (const [pid, list] of grouped.entries()) {
        const prod = (site.products || []).find(p => p.id === pid);
        if (!prod?.visible) continue;
        const rows = list.filter(r => r.reference_url === prod.link && Number.isSafeInteger(r.checked_at) && r.checked_at<=now);
        const latest = rows[0];
        if (!latest || (now - latest.checked_at) >= (latest.source==='official'?3600000:86400000)) continue;
        if(receiptRequired){
          const official=observedOfficial[pid];
          if(latest.source==='official'&&admittedOfficial[pid]?.checkedAt!==latest.checked_at)continue;
          if(official?.link===prod.link&&Math.round(official.price*100)!==latest.amount)continue;
        }
        // Never mix historical unbound official rows into commercial price comparisons.
        const amounts = rows.filter(r=>!receiptRequired||r.source!=='official'||admittedOfficial[pid]?.checkedAt===r.checked_at).map(r => Number(r.amount)).filter(n => Number.isFinite(n) && n > 0);
        if (!amounts.length) continue;
        const min30 = Math.min(...amounts);
        const prev = amounts.slice(1);
        const meanPrev = prev.length ? prev.reduce((a, b) => a + b, 0) / prev.length : 0;
        const isLowest = amounts.length >= 2 && Number(latest.amount) <= min30;
        const dropPct = meanPrev && Number(latest.amount) < meanPrev * 0.97
          ? Math.round(100 * (1 - Number(latest.amount) / meanPrev))
          : 0;
        priceStats.set(pid, { amount: Number(latest.amount), isLowest, dropPct });
      }
    } catch {}
  }

  const editorial=request&&vitrinePreviewOrigin(request.url)?await automaticVitrine(db,{details:true}).catch(()=>[]):[];
  const visible = (site.products || []).filter((p) => p.visible);
  const cards = [];
  const seen = new Set();

  for (const c of creatives) {
    const prod = visible.find((p) => p.id === c.product_id);
    if (!prod || seen.has(prod.id) || !campaignId(c.campaign_id)) continue;
    seen.add(prod.id);
    const st = priceStats.get(prod.id);
    const sub = st
      ? `${fmtPrice(st.amount)} · ${st.isLowest ? 'Menor em 30d' : st.dropPct ? `${st.dropPct}% abaixo da média` : 'Oferta conferida'}`
      : (prod.category || 'Oferta em destaque');
    cards.push({
      title: prod.name,
      subtitle: sub,
      img: c.image_url || prod.image || '',
      href: `/?mc_campaign=${encodeURIComponent(c.campaign_id)}#${encodeURIComponent(prod.id)}`,
      badge: 'Story / Reel',
    });
  }

  const rankedDeals = visible
    .filter(p => !seen.has(p.id) && priceStats.has(p.id))
    .sort((a, b) => {
      const sa = priceStats.get(a.id);
      const sb = priceStats.get(b.id);
      return (Number(sb.isLowest) * 100 + sb.dropPct) - (Number(sa.isLowest) * 100 + sa.dropPct);
    });

  for (const prod of rankedDeals) {
    if (cards.length >= 6) break;
    const st = priceStats.get(prod.id);
    if (!st.isLowest && !st.dropPct) continue;
    seen.add(prod.id);
    cards.push({
      title: prod.name,
      subtitle: `${fmtPrice(st.amount)} · ${st.isLowest ? 'Menor preço em 30 dias' : `${st.dropPct}% abaixo da média`}`,
      img: prod.image || '',
      href: `/#${encodeURIComponent(prod.id)}`,
      badge: st.isLowest ? 'Menor em 30d' : 'Queda de preço',
    });
  }

  for (const prod of visible) {
    if (cards.length >= 6) break;
    if (seen.has(prod.id)) continue;
    seen.add(prod.id);
    const st = priceStats.get(prod.id);
    cards.push({
      title: prod.name,
      subtitle: st ? `${fmtPrice(st.amount)} · Conferido recentemente` : (prod.category || 'Ver na vitrine'),
      img: prod.image || '',
      href: `/#${encodeURIComponent(prod.id)}`,
      badge: 'Vitrine',
    });
  }

  const brandName = esc(site.fields?.brandName || 'MECCARTPLACE');
  const wa = String(site.fields?.whatsapp || '').replace(/\D/g, '');
  const waHref = wa ? `https://wa.me/${wa}?text=${encodeURIComponent('Olá! Quero receber as ofertas VIP da MECCARTPLACE.')}` : '';

  const html = `<!doctype html><html lang="pt-BR"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${brandName} · Links &amp; Ofertas</title>
<link rel="icon" href="/assets/favicon.svg">
<style>
*{box-sizing:border-box}
body{margin:0;min-height:100vh;background:#0e1015;color:#f8fafc;font:15px/1.45 system-ui,-apple-system,sans-serif;display:flex;justify-content:center;padding:28px 16px 48px}
.wrap{width:100%;max-width:440px;display:flex;flex-direction:column;gap:14px}
.hero{text-align:center;padding:12px 8px}
.mark{width:56px;height:56px;border-radius:16px;background:#d6b66b;color:#171719;font-weight:800;font-size:26px;display:grid;place-items:center;margin:0 auto 10px}
.hero h1{margin:0;font-size:22px;letter-spacing:-.02em}
.hero p{margin:6px 0 0;color:#94a3b8;font-size:13px}
.card{display:flex;align-items:center;gap:12px;padding:10px 12px;border-radius:16px;background:#171a22;border:1px solid #272c38;color:inherit;text-decoration:none;transition:transform .14s ease,border-color .14s ease}
.card:hover{transform:translateY(-2px);border-color:#d6b66b}
.card img{width:62px;height:62px;border-radius:12px;object-fit:cover;background:#111;flex:none}
.card .info{min-width:0;flex:1}
.card .tag{display:inline-block;font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:.06em;color:#d6b66b;margin-bottom:2px}
.card strong{display:block;font-size:14px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.card small{color:#10b981;font-weight:600;font-size:12.5px}
.cta{display:block;text-align:center;padding:13px 16px;border-radius:14px;background:#d6b66b;color:#171719;font-weight:700;text-decoration:none;margin-top:6px}
.cta-vip{display:block;text-align:center;padding:12px 16px;border-radius:14px;background:#10b981;color:#fff;font-weight:700;text-decoration:none}
.foot{text-align:center;color:#64748b;font-size:11.5px;margin-top:8px}
</style></head><body><main class="wrap">
<header class="hero">
  <div class="mark">M</div>
  <h1>${brandName}</h1>
  <p>Ofertas conferidas e destaques dos Stories &amp; Reels</p>
</header>
${editorial.length?`<section aria-label="Campanhas aprovadas"><h2>Da nossa vitrine</h2>${editorial.map(item=>
  `<a class="card" data-editorial-campaign="${esc(item.campaignId)}" data-editorial-product="${esc(item.productId)}" href="${esc(item.url)}" target="_blank" rel="noopener sponsored"><div class="info"><span class="tag">Link de afiliado</span><strong>${esc(item.name||item.title)}</strong><small>Ver anúncio conferido</small></div><span aria-hidden="true">↗</span></a>`
 ).join('')}</section>`:''}
${cards.map((c) => `<a class="card" href="${esc(internal(c.href))}">${c.img ? `<img src="${esc(c.img)}" alt="${esc(c.title)}">` : ''}<div class="info"><span class="tag">${esc(c.badge)}</span><strong>${esc(c.title)}</strong><small>${esc(c.subtitle)}</small></div><span>↗</span></a>`).join('')}
${waHref ? `<a class="cta-vip" href="${waHref}" target="_blank" rel="noopener noreferrer">Pedir ofertas pelo WhatsApp</a>` : ''}
<a class="cta" href="${esc(internal('/'))}">Abrir Vitrine Completa ↗</a>
<p class="foot">Divulgação de links de afiliado · ${brandName}</p>
</main><script src="/assets/traffic.js" type="module"></script></body></html>`;

  const tracker="; script-src 'self'; connect-src 'self'";
  return new Response(html, { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; img-src 'self' https://images.unsplash.com https://http2.mlstatic.com https://http2.mlstatic.com.br; base-uri 'none'; frame-ancestors 'none'; form-action 'none'"+tracker } });
}


