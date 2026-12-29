import { ensureReviewDedupe, pendingDone } from './review-dedupe.js';
import { catalogDecisionKinds, executiveApproved, executiveSchema } from './executive.js';
import { hydrateSite, readSite } from './site.js';
import { officialSnapshot, recentProductDemand, verifiedOffers } from './agent-policy.js';
import { state } from './automation.js';
// ai-team imports review-preview, which reads requiresReview during module evaluation.
// Load health on demand after this module initializes to avoid that import cycle.
const automationHealth=async(...args)=>(await import('./ai-team.js')).automationHealth(...args);

export const requiresReview = `(
 (status='awaiting_review' AND kind IN ('campaign_draft','social_reply','social_creative','seo_guide','organic_editorial'))
 OR (status IN ('awaiting_review','approved') AND kind IN ${catalogDecisionKinds} AND ${executiveApproved})
)`;

export async function inspectVisibleOffers(db, site, now, monitor,options={}) {
  return visibleOfferRows(site, now, monitor, await verifiedOffers(db, site, now, monitor,options));
}

function visibleOfferRows(site, now, monitor, checks) {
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

const reviewQuery = dedupe => dedupe ? `WITH ranked AS (
        SELECT ai_proposals.id,title,kind,author_id,created_at,
        row_number() OVER(PARTITION BY COALESCE(k.exact_key,json_array('single',ai_proposals.id))
         ORDER BY EXISTS(SELECT 1 FROM ai_executive_decisions e WHERE e.proposal_id=ai_proposals.id AND e.outcome='support') DESC,created_at,ai_proposals.id) AS priority
        FROM ai_proposals LEFT JOIN review_exact_index k ON k.proposal_id=ai_proposals.id
        LEFT JOIN review_exact_decisions d ON d.exact_key=k.exact_key
        WHERE ${requiresReview} AND NOT COALESCE(${pendingDone},0)
         AND NOT EXISTS(SELECT 1 FROM review_exact_index other JOIN ai_proposals reviewed ON reviewed.id=other.proposal_id
           WHERE other.exact_key=k.exact_key AND reviewed.status IN ('reviewed','sent'))
        ) SELECT id,title,kind,author_id,created_at FROM ranked WHERE priority=1 ORDER BY created_at,id`
       : `SELECT id,title,kind,author_id,created_at FROM ai_proposals WHERE ${requiresReview} ORDER BY created_at,id`;

export async function dailyQueue(db, now = Date.now(), currentSite,{dedupe=false,readOnly=false}={}) {
  if(readOnly)return readOnlyQueue(selectOnlyDb(db),now,currentSite,dedupe);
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
      const { results } = await db.prepare(reviewQuery(dedupe)).all();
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


// The exact Preview admin GET uses this capability-limited wrapper. A new
// helper cannot accidentally initialize schema, persist history or approve work.
export function selectOnlyDb(db) {
  const wrap=statement=>({
    bind:(...args)=>wrap(statement.bind(...args)),
    first:(...args)=>statement.first(...args),
    all:()=>statement.all(),
  });
  return {
    prepare(sql) {
      if(typeof sql!=='string'||!/^\s*(?:SELECT|WITH)\b/i.test(sql)||
         /\b(?:INSERT|UPDATE|DELETE|REPLACE|CREATE|ALTER|DROP|PRAGMA|ATTACH|DETACH|VACUUM|REINDEX|ANALYZE)\b/i.test(sql))throw Error('Consulta somente leitura.');
      return wrap(db.prepare(sql));
    },
  };
}

const unavailable=async load=>{try{return await load();}catch{return null;}};

async function offerContext(db, now, currentSite) {
  const [site,monitor]=await Promise.all([
    currentSite??db.prepare('SELECT revision,content FROM site_versions ORDER BY revision DESC LIMIT 1').first()
      .then(row=>{if(!row)throw Error('Catálogo ainda sem registro.');return hydrateSite(row.revision,JSON.parse(row.content));}),
    db.prepare('SELECT * FROM automation_state WHERE id=1').first(),
  ]);
  if(!Array.isArray(site?.products)||!monitor||![0,1].includes(monitor.enabled)||
    !Number.isSafeInteger(monitor.finished)||monitor.finished<0||monitor.finished>now||
    !['pending','running','ok','error'].includes(monitor.status))throw Error('Catálogo ou monitor indisponível.');
  // A corrupt snapshot must not look like a successful empty collection.
  if(monitor.enabled&&['ok','running'].includes(monitor.status)&&monitor.finished>0&&now-monitor.finished<3600000){
    const snapshot=JSON.parse(monitor.offers);
    if(!snapshot||typeof snapshot!=='object'||Array.isArray(snapshot))throw Error('Observação oficial inválida.');
  }
  const checks=await verifiedOffers(db,site,now,monitor,{readOnly:true});
  return {site,monitor,checks};
}

async function readOnlyReviews(db,dedupe) {
  if(dedupe){
    // Missing setup is unavailable, never an invitation to initialize or
    // bypass deduplication by displaying potentially repeated proposals.
    const triggers=await db.prepare("SELECT count(*) AS ready FROM sqlite_master WHERE type='trigger' AND name IN ('review_exact_index_insert_v2','review_exact_index_update_v2','review_exact_index_delete_v1')").first();
    if(triggers?.ready!==3)throw Error('Índice de revisão ainda indisponível.');
  }
  const {results}=await db.prepare(reviewQuery(dedupe)).all();
  return group(results, (a,b)=>a.created_at-b.created_at||a.id.localeCompare(b.id));
}

const stageDefinitions=[
  {key:'verified_offers',title:'Oferta conferida',href:'/admin/ofertas',action:'Conferir ofertas'},
  {key:'maya_requests',title:'Pedido à Maya',href:'/admin/criativos#cr-requests-panel',action:'Abrir fila da Maya'},
  {key:'creative_review',title:'Criativo em revisão',href:'/admin/criativos#cr-list',action:'Revisar criativos'},
  {key:'active_campaigns',title:'Campanha ativa',href:'/admin/marketing#campanhas',action:'Gerenciar campanhas'},
  {key:'results',title:'Resultado',href:'/admin/marketing#experimentos',action:'Ver experimentos'},
];
const stage=(index,data)=>({
  step:index+1,...stageDefinitions[index],
  ...(data??{state:null,status:'unavailable',blocker:'Consulta indisponível. Aguarde uma leitura válida.'}),
});

async function readOnlyPipeline(db, contextPromise) {
  const [context, requests, creatives, campaigns, finance]=await Promise.all([
    contextPromise,
    unavailable(()=>db.prepare("SELECT SUM(CASE WHEN status='open' THEN 1 ELSE 0 END) AS open_total,COUNT(*) AS total FROM ai_creative_requests").first()),
    unavailable(()=>db.prepare("SELECT SUM(CASE WHEN status='pending_review' THEN 1 ELSE 0 END) AS pending,SUM(CASE WHEN status='approved' THEN 1 ELSE 0 END) AS approved FROM ai_creatives").first()),
    unavailable(()=>db.prepare("SELECT SUM(CASE WHEN status='active' THEN 1 ELSE 0 END) AS active,SUM(CASE WHEN status='planned' THEN 1 ELSE 0 END) AS planned FROM marketing_campaigns").first()),
    unavailable(()=>db.prepare("SELECT SUM(CASE WHEN f.status IN ('approved','received') THEN f.amount END) AS confirmed,SUM(CASE WHEN f.status='received' THEN f.amount END) AS received FROM finance_entries f WHERE f.kind='commission'").first()),
  ]);
  const number=v=>Number(v??0);
  const visible=context?.site.products.filter(p=>p.visible).length;
  const checked=context?.checks.length;
  const official=context?.checks.filter(c=>c.source==='official').length;
  const openReqs=number(requests?.open_total),totalReqs=number(requests?.total);
  const pendingCr=number(creatives?.pending),approvedCr=number(creatives?.approved);
  const activeCamp=number(campaigns?.active),plannedCamp=number(campaigns?.planned);
  const confirmed=finance?.confirmed??null;
  return [
    stage(0,context?{
      state:official>0?`${official}/${visible} oficial(is)`:`${checked}/${visible} conferida(s)`,
      status:checked>0?'ok':'blocked',
      blocker:!context.monitor.enabled?'Monitor automático desativado.':context.monitor.status==='error'?'A última consulta do monitor falhou.':!checked?'Nenhuma oferta conferida recentemente.':'',
    }:null),
    stage(1,requests?{
      state:`${openReqs} aberto(s) · ${totalReqs} no total`,
      status:openReqs>0?'warning':totalReqs>0?'ok':'idle',
      blocker:openReqs>0?'Pedidos aguardando preparação no Estúdio da Maya.':'',
    }:null),
    stage(2,creatives?{
      state:`${pendingCr} em revisão · ${approvedCr} aprovado(s)`,
      status:pendingCr>0?'warning':approvedCr>0?'ok':'idle',
      blocker:pendingCr>0?'Aprovação humana necessária antes de exportar.':'',
    }:null),
    stage(3,campaigns?{
      state:`${activeCamp} ativa(s) · ${plannedCamp} planejada(s)`,
      status:activeCamp>0?'ok':plannedCamp>0?'warning':'idle',
      blocker:!activeCamp&&plannedCamp>0?'Campanhas planejadas aguardando ativação manual.':!activeCamp?'Nenhuma campanha ativa no momento.':'',
    }:null),
    stage(4,finance&&confirmed!==null?{
      state:`R$ ${(confirmed/100).toFixed(2).replace('.',',')} registrados como confirmados`,
      status:confirmed>0?'ok':'idle',
      blocker:'Lançamentos financeiros; não demonstram atribuição ou relatório do parceiro por si só.',
    }:finance?{
      state:null,status:'unavailable',
      blocker:'Nenhum lançamento confirmado informado; não equivale a comissão zero.',
    }:null),
  ];
}

async function readOnlyQueue(db,now,currentSite,dedupe) {
  // Exactly one site/monitor/evidence read per request, including failures.
  const contextPromise=unavailable(()=>offerContext(db,now,currentSite));
  const [offers,reviews,agents,pipeline,health]=await Promise.all([
    unavailable(async()=>{
      const [context,counts]=await Promise.all([contextPromise,recentProductDemand(db,now)]);
      if(!context)return null;
      const {site,monitor,checks}=context;
      return group(visibleOfferRows(site,now,monitor,checks).filter(item=>item.source!=='official')
        .map(({id,name,reason,source})=>({id,name,reason,source,clicks:counts?(counts.get(id)||0):null})),
        (a,b)=>(b.clicks??0)-(a.clicks??0)||Number(!!a.source)-Number(!!b.source)||a.name.localeCompare(b.name,'pt-BR'));
    }),
    unavailable(()=>readOnlyReviews(db,dedupe)),
    unavailable(async()=>{
      const {results}=await db.prepare("SELECT id,name,status,last_run,last_summary FROM ai_agents WHERE enabled=1 AND status IN ('error','blocked')").all();
      return group(results,(a,b)=>Number(b.status==='blocked')-Number(a.status==='blocked')||a.last_run-b.last_run||a.id.localeCompare(b.id));
    }),
    readOnlyPipeline(db,contextPromise),
    unavailable(()=>automationHealth(db,now,{readOnly:true})),
  ]);
  return {now,offers,reviews,agents,pipeline,health};
}
