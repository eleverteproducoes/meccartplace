import {
  AGENT_DEFS,
  addCreativeBenchmark,
  cancelScheduledPublication,
  scheduleCreativePublication,
  createCreativeDemand,
  generateSeoGuide,
  importProductFromLink,
  publishCreativeToSocial,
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

async function loadInsights(db) {
  const insights = { categories: [], visibility: [], campaigns: [], versions: 0, views: 0, clicks: 0, catalog: [] };
  try {
    const site = await readSite(db);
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
    insights.catalog = site.products.map((p) => ({
      id: p.id,
      name: p.name,
      price: p.price || '',
      image: p.image || '',
      images: Array.isArray(p.images) && p.images.length ? p.images : (p.image ? [p.image] : []),
      category: p.category || '',
      visible: Boolean(p.visible),
    }));
  } catch {}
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

export async function onRequestGet({ env }) {
  if (!env.TRAFFIC_DB) return Response.json({ error: 'Banco indisponível.' }, { status: 503 });
  const [data, insights] = await Promise.all([teamStatus(env.TRAFFIC_DB), loadInsights(env.TRAFFIC_DB)]);
  return Response.json({ configured: Boolean(env.GEMINI_API_KEY), ...data, insights });
}

export async function onRequestPost({ request, env }) {
  const origin = new URL(request.url).origin;
  if (request.headers.get('Origin') !== origin ||
      request.headers.get('Content-Type') !== 'application/json') {
    return Response.json({ error: 'Origem ou formato inválido.' }, { status: 403 });
  }
  if (!env.TRAFFIC_DB) return Response.json({ error: 'Banco indisponível.' }, { status: 503 });
  const body = await request.json().catch(() => null);
  if (!body || typeof body.action !== 'string') {
    return Response.json({ error: 'Ação inválida.' }, { status: 400 });
  }
  if (body.action === 'toggle') {
    const ok = await setAgent(env.TRAFFIC_DB, body.id, Boolean(body.enabled), Number(body.interval));
    if (!ok) return Response.json({ error: 'Configuração inválida.' }, { status: 400 });
    const [data, insights] = await Promise.all([teamStatus(env.TRAFFIC_DB), loadInsights(env.TRAFFIC_DB)]);
    return Response.json({ configured: Boolean(env.GEMINI_API_KEY), ...data, insights });
  }
  if (body.action === 'run') {
    const ids = body.id === 'all' ? AGENT_DEFS.map((a) => a.id) : [body.id];
    for (let i = 0; i < ids.length; i += 3) {
      await Promise.allSettled(ids.slice(i, i + 3).map((id) => runAgent(env, id, 'manual')));
    }
    const [data, insights] = await Promise.all([teamStatus(env.TRAFFIC_DB), loadInsights(env.TRAFFIC_DB)]);
    return Response.json({ configured: Boolean(env.GEMINI_API_KEY), ...data, insights });
  }
  if (body.action === 'agent_task') {
    try {
      const taskResult = await runAgentTask(env, body.id, body.task);
      const [data, insights] = await Promise.all([teamStatus(env.TRAFFIC_DB), loadInsights(env.TRAFFIC_DB)]);
      return Response.json({ configured: Boolean(env.GEMINI_API_KEY), ...data, insights, taskResult });
    } catch (err) {
      return Response.json({ error: err?.message || 'Falha ao executar função do especialista.' }, { status: 400 });
    }
  }
  if (body.action === 'creative_demand') {
    try {
      const creativeResult = await createCreativeDemand(env, {
        requesterId: body.requesterId || 'researcher',
        productId: body.productId || '',
        priceLabel: body.priceLabel || '',
        hypothesis: body.hypothesis || '',
        pilot: Boolean(body.pilot),
        durationSeconds: Number(body.durationSeconds || 0),
        triggerType: body.triggerType || '',
        accentColor: body.accentColor || '',
        marketingGoal: body.marketingGoal || '',
      });
      const [data, insights] = await Promise.all([teamStatus(env.TRAFFIC_DB), loadInsights(env.TRAFFIC_DB)]);
      return Response.json({ configured: Boolean(env.GEMINI_API_KEY), ...data, insights, creativeResult });
    } catch (err) {
      return Response.json({ error: err?.message || 'Falha ao gerar Story/Reel.' }, { status: 400 });
    }
  }
  if (body.action === 'creative_save_manual') {
    try {
      const savedCreative = await saveManualCreative(env.TRAFFIC_DB, body.creative || {});
      const [data, insights] = await Promise.all([teamStatus(env.TRAFFIC_DB), loadInsights(env.TRAFFIC_DB)]);
      return Response.json({ configured: Boolean(env.GEMINI_API_KEY), ...data, insights, savedCreative });
    } catch (err) {
      return Response.json({ error: err?.message || 'Falha ao salvar rascunho.' }, { status: 400 });
    }
  }
  if (body.action === 'creative_test_publish') {
    try {
      const testResult = await testCreativePublication(env, body.creative || {}, origin);
      const [data, insights] = await Promise.all([teamStatus(env.TRAFFIC_DB), loadInsights(env.TRAFFIC_DB)]);
      return Response.json({ configured: Boolean(env.GEMINI_API_KEY), ...data, insights, testResult });
    } catch (err) {
      return Response.json({ error: err?.message || 'Falha ao simular publicação.' }, { status: 400 });
    }
  }
  if (body.action === 'creative_schedule') {
    try {
      const scheduled = await scheduleCreativePublication(env.TRAFFIC_DB, body.creative || {}, body.scheduledAt);
      const [data, insights] = await Promise.all([teamStatus(env.TRAFFIC_DB), loadInsights(env.TRAFFIC_DB)]);
      return Response.json({ configured: Boolean(env.GEMINI_API_KEY), ...data, insights, scheduled });
    } catch (err) {
      return Response.json({ error: err?.message || 'Falha ao agendar publicação.' }, { status: 400 });
    }
  }
  if (body.action === 'creative_schedule_cancel') {
    const ok = await cancelScheduledPublication(env.TRAFFIC_DB, body.id);
    if (!ok) return Response.json({ error: 'Agendamento não encontrado.' }, { status: 400 });
    const [data, insights] = await Promise.all([teamStatus(env.TRAFFIC_DB), loadInsights(env.TRAFFIC_DB)]);
    return Response.json({ configured: Boolean(env.GEMINI_API_KEY), ...data, insights });
  }
  if (body.action === 'creative_publish_social') {
    try {
      const publishResult = await publishCreativeToSocial(env, body.creative || {}, origin);
      const [data, insights] = await Promise.all([teamStatus(env.TRAFFIC_DB), loadInsights(env.TRAFFIC_DB)]);
      return Response.json({ configured: Boolean(env.GEMINI_API_KEY), ...data, insights, publishResult });
    } catch (err) {
      return Response.json({ error: err?.message || 'Falha ao publicar nas redes.' }, { status: 400 });
    }
  }
  if (body.action === 'creative_benchmark_add') {
    try {
      const benchmark = await addCreativeBenchmark(env.TRAFFIC_DB, body.benchmark || {});
      const [data, insights] = await Promise.all([teamStatus(env.TRAFFIC_DB), loadInsights(env.TRAFFIC_DB)]);
      return Response.json({ configured: Boolean(env.GEMINI_API_KEY), ...data, insights, benchmark });
    } catch (err) {
      return Response.json({ error: err?.message || 'Falha ao salvar referência de aprendizado.' }, { status: 400 });
    }
  }
  if (body.action === 'creative_status') {
    const ok = await updateCreativeStatus(env.TRAFFIC_DB, body.id, body.status);
    if (!ok) return Response.json({ error: 'Criativo ou status inválido.' }, { status: 400 });
    const [data, insights] = await Promise.all([teamStatus(env.TRAFFIC_DB), loadInsights(env.TRAFFIC_DB)]);
    return Response.json({ configured: Boolean(env.GEMINI_API_KEY), ...data, insights });
  }
  if (body.action === 'council_audit') {
    try {
      const debateResult = await runCouncilFullAudit(env);
      const [data, insights] = await Promise.all([teamStatus(env.TRAFFIC_DB), loadInsights(env.TRAFFIC_DB)]);
      return Response.json({ configured: Boolean(env.GEMINI_API_KEY), ...data, insights, debateResult });
    } catch (err) {
      return Response.json({ error: err?.message || 'Falha ao auditar operação no Conselho.' }, { status: 400 });
    }
  }
  if (body.action === 'chatroom_discuss') {
    try {
      const debateResult = await runCouncilRoom(env, body.topic || '');
      const [data, insights] = await Promise.all([teamStatus(env.TRAFFIC_DB), loadInsights(env.TRAFFIC_DB)]);
      return Response.json({ configured: Boolean(env.GEMINI_API_KEY), ...data, insights, debateResult });
    } catch (err) {
      return Response.json({ error: err?.message || 'Falha ao iniciar debate no Conselho.' }, { status: 400 });
    }
  }
  if (body.action === 'seo_guide_generate') {
    try {
      const guide = await generateSeoGuide(env, body.productId || '');
      const [data, insights] = await Promise.all([teamStatus(env.TRAFFIC_DB), loadInsights(env.TRAFFIC_DB)]);
      return Response.json({ configured: Boolean(env.GEMINI_API_KEY), ...data, insights, guide });
    } catch (err) {
      return Response.json({ error: err?.message || 'Falha ao gerar guia SEO.' }, { status: 400 });
    }
  }
  if (body.action === 'import_link') {
    try {
      const result = await importProductFromLink(env, body.url, body.category);
      const [data, insights] = await Promise.all([teamStatus(env.TRAFFIC_DB), loadInsights(env.TRAFFIC_DB)]);
      return Response.json({ configured: Boolean(env.GEMINI_API_KEY), ...data, insights, importResult: result });
    } catch (err) {
      return Response.json({ error: err?.message || 'Falha ao importar link.' }, { status: 400 });
    }
  }
  return Response.json({ error: 'Ação desconhecida.' }, { status: 400 });
}
