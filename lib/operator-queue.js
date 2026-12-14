import { ensureReviewDedupe, pendingDone } from './review-dedupe.js';
import { catalogDecisionKinds, executiveApproved, executiveSchema } from './executive.js';
import { readSite } from './site.js';
import { officialSnapshot, recentProductDemand, verifiedOffers } from './agent-policy.js';
import { state } from './automation.js';
import { automationHealth } from './ai-team.js';

export const requiresReview = `(
 (status='awaiting_review' AND kind IN ('campaign_draft','social_reply','social_creative','seo_guide','organic_editorial'))
 OR (status IN ('awaiting_review','approved') AND kind IN ${catalogDecisionKinds} AND ${executiveApproved})
)`;

export async function inspectVisibleOffers(db, site, now, monitor) {
  const checks = await verifiedOffers(db, site, now, monitor);
  const verified = new Map(checks.map(check => [check.product.id, check]));
  const official = officialSnapshot(monitor, now);
  return site.products.filter(product => product.visible).map(product => {
    const check = verified.get(product.id);
    let reason = '';
    if (check && check.source !== 'official') reason = 'Cotação vinculada ao link da vitrine. Disponibilidade a confirmar.';
    else if (!check) {
      if (!monitor.enabled) reason = 'Monitor desativado.';
      else if (monitor.status === 'error') reason = 'A última consulta do monitor falhou.';
      else if (official[product.id]?.link && official[product.id].link !== product.link) reason = 'O link verificado difere do link da vitrine.';
      else if (!Object.keys(official).length && monitor.finished && now - monitor.finished >= 3600000) reason = 'Verificação expirada.';
      else reason = 'Sem confirmação recente para este anúncio.';
    }
    return {
      id: product.id, name: product.name, link: product.link, reason,
      amount: check?.amount ?? null, checkedAt: check?.checkedAt ?? null, source: check?.source ?? null,
      availability: check?.source === 'official' ? 'Disponível na última consulta' : 'Disponibilidade a confirmar',
    };
  });
}

function group(items, sort) {
  return { total: items.length, items: items.sort(sort).slice(0, 10) };
}

export async function dailyQueue(db, now = Date.now(), currentSite,{dedupe=false}={}) {
  const result = { now, offers: null, reviews: null, agents: null, pipeline: null, health: null };
  async function read(key, get) { try { result[key] = await get(); } catch { /* Each module reports its own availability. */ } }

  let siteRef = currentSite || null;
  let monitorRef = null;

  await Promise.all([
    read('offers', async () => {
      const [site, monitor] = await Promise.all([currentSite ?? readSite(db), state(db)]);
      siteRef = site;
      monitorRef = monitor;
      const [offers, counts] = await Promise.all([inspectVisibleOffers(db, site, now, monitor), recentProductDemand(db, now)]);
      return group(offers.filter(item => item.source !== 'official').map(({ id, name, reason, source }) => ({
        id, name, reason, source, clicks: counts ? (counts.get(id) || 0) : null,
      })), (a, b) => (b.clicks ?? 0) - (a.clicks ?? 0) || Number(!!a.source) - Number(!!b.source) || a.name.localeCompare(b.name, 'pt-BR'));
    }),
    read('reviews', async () => {
      await db.prepare(executiveSchema).run();
      if(dedupe)await ensureReviewDedupe(db);
      const { results } = await db.prepare(dedupe ? `WITH ranked AS (
        SELECT ai_proposals.id,title,kind,author_id,created_at,
        row_number() OVER(PARTITION BY COALESCE(k.exact_key,json_array('single',ai_proposals.id))
         ORDER BY EXISTS(SELECT 1 FROM ai_executive_decisions e WHERE e.proposal_id=ai_proposals.id AND e.outcome='support') DESC,created_at,ai_proposals.id) AS priority
        FROM ai_proposals LEFT JOIN review_exact_index k ON k.proposal_id=ai_proposals.id
        LEFT JOIN review_exact_decisions d ON d.exact_key=k.exact_key
        WHERE ${requiresReview} AND NOT COALESCE(${pendingDone},0)
         AND NOT EXISTS(SELECT 1 FROM review_exact_index other JOIN ai_proposals reviewed ON reviewed.id=other.proposal_id
           WHERE other.exact_key=k.exact_key AND reviewed.status IN ('reviewed','sent'))
        ) SELECT id,title,kind,author_id,created_at FROM ranked WHERE priority=1 ORDER BY created_at,id`
       : `SELECT id,title,kind,author_id,created_at FROM ai_proposals WHERE ${requiresReview} ORDER BY created_at,id`).all();
      return group(results, (a, b) => a.created_at - b.created_at || a.id.localeCompare(b.id));
    }),
    read('agents', async () => {
      const { results } = await db.prepare(`SELECT id,name,status,last_run,last_summary FROM ai_agents
        WHERE enabled=1 AND status IN ('error','blocked')`).all();
      return group(results, (a, b) => Number(b.status === 'blocked') - Number(a.status === 'blocked') || a.last_run - b.last_run || a.id.localeCompare(b.id));
    }),
    read('health', async () => automationHealth(db, now)),
  ]);

  await read('pipeline', async () => {
    const site = siteRef ?? await readSite(db);
    const monitor = monitorRef ?? await state(db);
    const visible = site.products.filter(p => p.visible);
    const checks = await verifiedOffers(db, site, now, monitor).catch(() => []);
    const officialCount = checks.filter(c => c.source === 'official').length;

    const [reqCounts, crCounts, campCounts, resRow] = await Promise.all([
      db.prepare("SELECT SUM(CASE WHEN status='open' THEN 1 ELSE 0 END) AS open_total, COUNT(*) AS total FROM ai_creative_requests").first().catch(() => ({ open_total: 0, total: 0 })),
      db.prepare("SELECT SUM(CASE WHEN status='pending_review' THEN 1 ELSE 0 END) AS pending, SUM(CASE WHEN status='approved' THEN 1 ELSE 0 END) AS approved FROM ai_creatives").first().catch(() => ({ pending: 0, approved: 0 })),
      db.prepare("SELECT SUM(CASE WHEN status='active' THEN 1 ELSE 0 END) AS active, SUM(CASE WHEN status='planned' THEN 1 ELSE 0 END) AS planned FROM marketing_campaigns").first().catch(() => ({ active: 0, planned: 0 })),
      db.prepare("SELECT COALESCE(SUM(CASE WHEN f.status IN ('approved','received') THEN f.amount ELSE 0 END),0) AS confirmed, COALESCE(SUM(CASE WHEN f.status='received' THEN f.amount ELSE 0 END),0) AS received FROM finance_entries f WHERE f.kind='commission'").first().catch(() => ({ confirmed: 0, received: 0 })),
    ]);

    const openReqs = Number(reqCounts?.open_total || 0);
    const totalReqs = Number(reqCounts?.total || 0);
    const pendingCr = Number(crCounts?.pending || 0);
    const approvedCr = Number(crCounts?.approved || 0);
    const activeCamp = Number(campCounts?.active || 0);
    const plannedCamp = Number(campCounts?.planned || 0);
    const confirmedCents = Number(resRow?.confirmed || 0);
    const receivedCents = Number(resRow?.received || 0);

    return [
      {
        step: 1,
        key: 'verified_offers',
        title: 'Oferta conferida',
        state: officialCount > 0 ? `${officialCount}/${visible.length} oficial(is)` : `${checks.length}/${visible.length} conferida(s)`,
        status: checks.length > 0 ? 'ok' : 'blocked',
        blocker: !monitor.enabled ? 'Monitor automático desativado.' : !checks.length ? 'Nenhuma oferta conferida recentemente.' : '',
        href: '/admin/ofertas',
        action: 'Conferir ofertas',
      },
      {
        step: 2,
        key: 'maya_requests',
        title: 'Pedido à Maya',
        state: `${openReqs} aberto(s) · ${totalReqs} no total`,
        status: openReqs > 0 ? 'warning' : totalReqs > 0 ? 'ok' : 'idle',
        blocker: openReqs > 0 ? 'Pedidos aguardando preparação no Estúdio da Maya.' : '',
        href: '/admin/criativos#cr-requests-panel',
        action: 'Abrir fila da Maya',
      },
      {
        step: 3,
        key: 'creative_review',
        title: 'Criativo em revisão',
        state: `${pendingCr} em revisão · ${approvedCr} aprovado(s)`,
        status: pendingCr > 0 ? 'warning' : approvedCr > 0 ? 'ok' : 'idle',
        blocker: pendingCr > 0 ? 'Aprovação humana necessária antes de exportar.' : '',
        href: '/admin/criativos#cr-list',
        action: 'Revisar criativos',
      },
      {
        step: 4,
        key: 'active_campaigns',
        title: 'Campanha ativa',
        state: `${activeCamp} ativa(s) · ${plannedCamp} planejada(s)`,
        status: activeCamp > 0 ? 'ok' : plannedCamp > 0 ? 'warning' : 'idle',
        blocker: !activeCamp && plannedCamp > 0 ? 'Campanhas planejadas aguardando ativação manual.' : !activeCamp ? 'Nenhuma campanha ativa no momento.' : '',
        href: '/admin/marketing#campanhas',
        action: 'Gerenciar campanhas',
      },
      {
        step: 5,
        key: 'results',
        title: 'Resultado',
        state: confirmedCents > 0 ? `R$ ${(confirmedCents / 100).toFixed(2).replace('.', ',')} confirmados` : 'Atribuição indisponível',
        status: receivedCents > 0 || confirmedCents > 0 ? 'ok' : 'idle',
        blocker: confirmedCents === 0 ? 'Nenhuma comissão confirmada pelo parceiro até o momento.' : '',
        href: '/admin/marketing#experimentos',
        action: 'Ver experimentos',
      },
    ];
  });

  return result;
}
