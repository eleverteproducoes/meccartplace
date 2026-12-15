import { guardedCreative, LINK_GATE_ERROR, LINK_GUARD_PREVIEW } from '../../lib/affiliate-link-guard.js';
import { ensureCampaignPace } from '../../lib/campaign-pace.js';
import { reviewViews } from '../../lib/review-versions.js';
import { REVIEW_PREVIEW } from '../../lib/review-dedupe.js';
import {
  AGENT_DEFS,
  addCreativeBenchmark,
  cancelScheduledPublication,
  approvedCreative,
  createCreativeDemand,
  generateSeoGuide,
  importProductFromLink,
  runAgent,
  runAgentTask,
  runCouncilFullAudit,
  runCouncilRoom,
  saveManualCreative,
  setAgent,
  teamStatus,
  testCreativePublication,
  updateCreativeStatus,
} from '../../lib/ai-team.js';
import { readSite } from '../../lib/site.js';
import { ensureMarketing } from '../../lib/marketing.js';

async function loadInsights(db, { scope, site } = {}) {
  const insights = { categories: [], visibility: [], campaigns: [], versions: 0, views: 0, clicks: 0 };
  try {
    site ??= await readSite(db);
    const counts = new Map();
    for (const p of site.products) {
      if (!p.visible) continue;
      counts.set(p.category, (counts.get(p.category) || 0) + 1);
    }
    insights.categories = [...counts.entries()].map(([label, value]) => ({ label, value }));
    const vis = site.products.filter((p) => p.visible).length;
    const hid = site.products.length - vis;
    insights.visibility = [{ label: 'Visíveis na loja', value: vis }, { label: 'Ocultos', value: hid }].filter((x) => x.value > 0);
    insights.versions = site.revision || 0;
    if (scope !== 'summary') insights.catalog = site.products.map((p) => ({
      id: p.id,
      name: p.name,
      price: p.price || '',
      image: p.image || '',
      images: Array.isArray(p.images) && p.images.length ? p.images : (p.image ? [p.image] : []),
      category: p.category || '',
      link: p.link || '',
      visible: Boolean(p.visible),
    }));
  } catch {
    if (scope !== 'summary') insights.catalog = [];
  }
  if (scope === 'creatives') return { catalog: insights.catalog || [] };
  try {
    await ensureMarketing(db);
    const rows = await db.prepare('SELECT status, COUNT(*) AS total FROM marketing_campaigns GROUP BY status').all();
    const map = { active: 'Ativas', planned: 'Planejadas', paused: 'Pausadas', finished: 'Encerradas' };
    insights.campaigns = rows.results.map((r) => ({ label: map[r.status] || r.status, value: Number(r.total) }));
  } catch {}
  try {
    const minute = Math.floor(Date.now() / 60000);
    const rows = await db
      .prepare('SELECT event, SUM(total) AS total FROM traffic WHERE minute BETWEEN ? AND ? GROUP BY event')
      .bind(minute - 10079, minute)
      .all();
    for (const r of rows.results) {
      if (r.event === 'view') insights.views += Number(r.total || 0);
      else insights.clicks += Number(r.total || 0);
    }
  } catch {}
  return insights;
}

const supportedScopes = new Set(['council', 'reviews', 'creatives', 'summary']);
const getScope = request => {
  const value = request ? new URL(request.url).searchParams.get('scope') : null;
  return supportedScopes.has(value) ? value : undefined;
};

async function responseData(env, scope, selected, site, dedupe=false, reviewView='legacy',liveReview=false) {
  const db = env.TRAFFIC_DB;
  if (scope === 'council' || scope === 'reviews')
    return { configured: Boolean(env.GEMINI_API_KEY), ...await teamStatus(db, scope, { selected,dedupe,reviewView,liveReview }) };
  const [data, insights] = await Promise.all([teamStatus(db, scope), loadInsights(db, { scope, site })]);
  return { configured: Boolean(env.GEMINI_API_KEY), ...data, insights };
}

export async function onRequestGet({ env, request }) {
  if (!env.TRAFFIC_DB) return Response.json({ error: 'Banco indisponível.' }, { status: 503 });
  const selected = request ? new URL(request.url).searchParams.get('id') : '';
  const url=request?new URL(request.url):null;
  const dedupe=url?.origin===REVIEW_PREVIEW;
  const view=url?.searchParams.get('view');
  const scope=getScope(request),headers={'Cache-Control':'no-store'};
  try{
    return Response.json(await responseData(env,scope,selected?.length<=128?selected:'',undefined,dedupe,
      dedupe&&reviewViews.has(view)?view:'legacy',dedupe),{headers});
  }catch(error){
    if(!dedupe||scope!=='reviews')throw error;
    const cause=error?.cause||error;
    const hint=String(cause?.message||'');
    const code=/too many|exceed.*limit|quota|subrequest/i.test(hint)?'limit':
     /no such (table|column)/i.test(hint)?'schema':
     /D1_|SQLITE_/i.test(hint)?'storage':
     /illegal invocation|incorrect this/i.test(hint)?'invocation':
     /request context|I\/O on behalf|different request/i.test(hint)?'request-context':
     /is not a function/i.test(hint)?'method':
     /cannot read properties/i.test(hint)?'data-shape':
     cause?.name==='ReferenceError'?'reference':cause?.name==='SyntaxError'?'syntax':'other';
    const stage=['selection','versions','version-data','offer-proof','card'].includes(error?.reviewStage)?error.reviewStage:'queue';
    const mismatch=/no such (table|column):\s*(?:main\.)?([a-z_]+(?:\.[a-z_]+)?)/i.exec(hint);
    const known=/^(?:(?:ai_proposals|prior|r|p|e|ref|k|i|d|archive|selected|older|original)\.)?(?:ai_proposals|ai_executive_decisions|review_exact_index|review_exact_decisions|review_version_archive|id|kind|title|payload_json|votes_json|detail|author_id|status|created_at|rationale|proposal_id|outcome|exact_key|family_key|state|reason|archived_at|replacement_id|selected_match|representative|ceo_supported|archive_reason)$/;
    const schema=mismatch?{kind:mismatch[1].toLowerCase(),field:known.test(mismatch[2])?mismatch[2]:'unrecognized'}:null;
    // A protected Preview diagnostic reports only allow-listed labels, never
    // error messages, SQL, proposal content, session or binding values.
    return Response.json({error:'Fila de revisão indisponível.',diagnostic:{stage,code,...(schema?{schema}:{})}},{status:503,headers});
  }
}

export async function onRequestPost({ request, env }) {
  const origin = new URL(request.url).origin;
  if (request.headers.get('Origin') !== origin ||
      request.headers.get('Content-Type') !== 'application/json') {
    return Response.json({ error: 'Origem ou formato inválido.' }, { status: 403 });
  }
  if (!env.TRAFFIC_DB) return Response.json({ error: 'Banco indisponível.' }, { status: 503 });
  if (origin===REVIEW_PREVIEW) env={...env,SHOPEE_REFERENCE_MANUAL:REVIEW_PREVIEW};
  const body = await request.json().catch(() => null);
  const respond = async (extra = {}, site) => Response.json({ ...await responseData(env, getScope(request), undefined, site), ...extra });
  if (!body || typeof body.action !== 'string') {
    return Response.json({ error: 'Ação inválida.' }, { status: 400 });
  }
  if (body.action === 'toggle') {
    const ok = await setAgent(env.TRAFFIC_DB, body.id, Boolean(body.enabled), Number(body.interval));
    if (!ok) return Response.json({ error: 'Configuração inválida.' }, { status: 400 });
    return await respond();
  }
  if(origin===REVIEW_PREVIEW&&['run','agent_task','creative_demand'].includes(body.action)){
    try{await ensureCampaignPace(env.TRAFFIC_DB);}
    catch{return Response.json({error:'Limites de campanha indisponíveis. Nenhuma ação foi executada.'},{status:503});}
  }
  if (body.action === 'run') {
    const agentEnv=origin===REVIEW_PREVIEW?{...env,PRODUCT_NOVELTY_PREVIEW:'1'}:env;
    const ids = body.id === 'all' ? AGENT_DEFS.map((a) => a.id) : [body.id];
    for (let i = 0; i < ids.length; i += 3) {
      await Promise.allSettled(ids.slice(i, i + 3).map((id) => runAgent(agentEnv, id, 'manual')));
    }
    return await respond();
  }
  if (body.action === 'agent_task') {
    try {
      const taskResult = await runAgentTask(env, body.id, body.task);
      return await respond({ taskResult });
    } catch (err) {
      return Response.json({ error: err?.message || 'Falha ao executar função do especialista.' }, { status: 400 });
    }
  }
  if (body.action === 'creative_demand') {
    try {
      const site = await readSite(env.TRAFFIC_DB);
      const creativeResult = await createCreativeDemand(env, {
        requesterId: body.requesterId || 'researcher',
        productId: body.productId || '',
        hypothesis: body.hypothesis || '',
        pilot: Boolean(body.pilot),
        durationSeconds: Number(body.durationSeconds || 0),
        triggerType: body.triggerType || '',
        accentColor: body.accentColor || '',
        marketingGoal: body.marketingGoal || '',
      }, { site });
      return await respond({ creativeResult }, site);
    } catch (err) {
      return Response.json({ error: err?.message || 'Falha ao gerar Story/Reel.' }, { status: 400 });
    }
  }
  if (body.action === 'creative_save_manual') {
    try {
      const site = await readSite(env.TRAFFIC_DB);
      const savedCreative = await saveManualCreative(env.TRAFFIC_DB, body.creative || {}, { site });
      return await respond({ savedCreative }, site);
    } catch (err) {
      return Response.json({ error: err?.message || 'Falha ao salvar rascunho.' }, { status: 400 });
    }
  }
  if (body.action === 'creative_test_publish') {
    try {
      const testResult = await testCreativePublication(env, body.creative || {}, origin);
      return await respond({ testResult });
    } catch (err) {
      return Response.json({ error: err?.message || 'Falha ao simular publicação.' }, { status: 400 });
    }
  }
  if (['creative_schedule', 'creative_publish_social'].includes(body.action)) {
    return Response.json({ error: 'Envie o material aprovado manualmente pela rede social.' }, { status: 403 });
  }
  if (body.action === 'creative_export') {
    const creative = await approvedCreative(env.TRAFFIC_DB, body.id, body.version);
    if (!creative) return Response.json({ error: 'A versão precisa de aprovação ou o preço deixou de ser válido. Recarregue o criativo.' }, { status: 409 });
    if (origin===LINK_GUARD_PREVIEW&&!await guardedCreative(env.TRAFFIC_DB,creative))return Response.json({error:LINK_GATE_ERROR},{status:409});
    if (creative.reelScript.videoPlan) return Response.json({ error: 'Exporte esta montagem pelo Editor de Vídeo 9:16.' }, { status: 409 });
    return Response.json({ creative });
  }
  if (body.action === 'creative_queue_remove' || body.action === 'creative_benchmark_remove') {
    if (typeof body.id !== 'string' || !body.id || !Number.isSafeInteger(body.createdAt)) {
      return Response.json({error:'Registro inválido.'}, {status:400});
    }
    const result = body.action === 'creative_benchmark_remove'
      ? await env.TRAFFIC_DB.prepare('DELETE FROM ai_creative_benchmarks WHERE id=? AND created_at=?').bind(body.id, body.createdAt).run()
      : await env.TRAFFIC_DB.prepare("UPDATE ai_publish_queue SET status='archived' WHERE id=? AND created_at=? AND status=? AND status IN ('published','cancelled','error')").bind(body.id, body.createdAt, String(body.status)).run();
    if (!result.meta.changes) return Response.json({error:'Registro alterado ou indisponível. Atualize a página.'}, {status:409});
    return await respond();
  }
  if (body.action === 'creative_schedule_cancel') {
    const ok = await cancelScheduledPublication(env.TRAFFIC_DB, body.id);
    if (!ok) return Response.json({ error: 'Agendamento não encontrado.' }, { status: 400 });
    return await respond();
  }
  if (body.action === 'creative_benchmark_add') {
    try {
      const benchmark = await addCreativeBenchmark(env.TRAFFIC_DB, body.benchmark || {});
      return await respond({ benchmark });
    } catch (err) {
      return Response.json({ error: err?.message || 'Falha ao salvar referência de aprendizado.' }, { status: 400 });
    }
  }
  if (body.action === 'creative_status') {
    if(origin===LINK_GUARD_PREVIEW&&body.status==='published')
      return Response.json({error:'Use a Sala de Publicação para validar o link e registrar a publicação manual.'},{status:409});
    const ok = await updateCreativeStatus(env.TRAFFIC_DB, body.id, body.status, body.version);
    if (!ok) return Response.json({ error: 'A versão mudou ou a ação não está disponível. Recarregue o criativo.' }, { status: 409 });
    return await respond();
  }
  if (body.action === 'council_audit') {
    try {
      const debateResult = await runCouncilFullAudit(env);
      return await respond({ debateResult });
    } catch (err) {
      return Response.json({ error: err?.message || 'Falha ao auditar operação no Conselho.' }, { status: 400 });
    }
  }
  if (body.action === 'chatroom_discuss') {
    try {
      const debateResult = await runCouncilRoom(env, body.topic || '');
      return await respond({ debateResult });
    } catch (err) {
      return Response.json({ error: err?.message || 'Falha ao iniciar debate no Conselho.' }, { status: 400 });
    }
  }
  if (body.action === 'seo_guide_generate') {
    try {
      const site = await readSite(env.TRAFFIC_DB);
      const guide = await generateSeoGuide(env, body.productId || '', { site, stage: true });
      return await respond({ guide }, site);
    } catch (err) {
      return Response.json({ error: err?.message || 'Falha ao gerar guia SEO.' }, { status: 400 });
    }
  }
  if (body.action === 'import_link') {
    try {
      const result = await importProductFromLink(env, body.url, body.category, { imageRightsConfirmed: body.imageRightsConfirmed === true });
      const [data, insights] = await Promise.all([teamStatus(env.TRAFFIC_DB), loadInsights(env.TRAFFIC_DB)]);
      return Response.json({ configured: Boolean(env.GEMINI_API_KEY), ...data, insights, importResult: result });
    } catch (err) {
      return Response.json({ error: err?.message || 'Falha ao importar link.' }, { status: 400 });
    }
  }
  return Response.json({ error: 'Ação desconhecida.' }, { status: 400 });
}
