import { hasHumanCreativeReceipt } from '../../lib/publication-human.js';
import { humanPublicationRequired } from '../../lib/human-publication-policy.js';
import { guardedCreative, LINK_GATE_ERROR, LINK_GUARD_PREVIEW } from '../../lib/affiliate-link-guard.js';
import { approvedCreative, ensureTeam, saveManualCreative } from '../../lib/ai-team.js';
import { mayaVideoCatalog, synthesizeMayaAudio } from '../../lib/maya-video.js';
import { normalizeVideoPlan, videoStyles } from '../../assets/maya-video-model.js';

const headers = { 'Cache-Control': 'no-store' };
const json = (body, status = 200) => Response.json(body, { status, headers });
const fail = (error, status = 400) => json({ error }, status);
const idPattern = /^cr-[a-z0-9-]{1,100}$/;
const money = amount => (amount / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

function decodeRow(row) {
  const script = JSON.parse(row?.reel_script_json || '{}');
  return { id: row.id, version: row.updated_at, productId: row.product_id, format: row.format,
    plan: script.videoPlan, priceLabel: row.price_label, status: row.status };
}

export async function onRequestGet({ request, env }) {
  const url = new URL(request.url);
  const id = url.searchParams.get('id');
  const exporting = url.searchParams.has('export');
  const db = env.TRAFFIC_DB;
  if (id && !idPattern.test(id)) return fail('Montagem inválida.');
  if (exporting && !id) return fail('Informe a montagem aprovada.');
  try {
    await ensureTeam(db);
    const { products } = await mayaVideoCatalog(db, url.origin);
    if (!id) return json({ products, tts: Boolean(env.MAYA_TTS_API_KEY) });
    const row = exporting
      ? await approvedCreative(db, id, Number(url.searchParams.get('version')))
      : await db.prepare('SELECT * FROM ai_creatives WHERE id=?').bind(id).first();
    if (!row || exporting&&humanPublicationRequired(env,request)&&!await hasHumanCreativeReceipt(db,row)) return fail('Aprove a versão atual e confirme a cotação antes de exportar.', 409);
    if(exporting&&humanPublicationRequired(env,request)&&!await guardedCreative(db,row))return fail(LINK_GATE_ERROR,409);
    const material = {...decodeRow(row),...(humanPublicationRequired(env,request)?{humanReceipt:await hasHumanCreativeReceipt(db,row)}:{})};
    const product = products.find(p => p.id === material.productId);
    if (!material.plan || !product) return fail('Montagem indisponível.', 409);
    if (exporting && (!product.offer || !material.priceLabel || material.priceLabel !== money(product.offer.amount)
      || !normalizeVideoPlan(material.plan, product.images))) {
      return fail('Fotos ou cotação mudaram. Salve novamente e aprove a nova versão.', 409);
    }
    return json({ products, material, tts: Boolean(env.MAYA_TTS_API_KEY) });
  } catch {
    return fail('Editor de vídeo indisponível.', 503);
  }
}

export async function onRequestPost({ request, env }) {
  const url = new URL(request.url);
  if (request.headers.get('Origin') !== url.origin || request.headers.get('Content-Type') !== 'application/json') {
    return fail('Origem ou formato inválido.', 403);
  }
  const raw = await request.text().catch(() => '');
  if (!raw || raw.length > 11000) return fail('Solicitação inválida.');
  let data;
  try { data = JSON.parse(raw); } catch { return fail('Solicitação inválida.'); }
  const db = env.TRAFFIC_DB;
  try {
    if (data?.action === 'tts') {
      if (!env.MAYA_TTS_API_KEY) return fail('Narração por API indisponível no ambiente.', 503);
      if (!idPattern.test(data.id || '') || !Number.isSafeInteger(data.version)) return fail('Versão inválida.');
      const row = await db.prepare('SELECT * FROM ai_creatives WHERE id=? AND updated_at=? AND status<>?')
        .bind(data.id, data.version, 'archived').first();
      const plan = row && decodeRow(row).plan;
      if (!plan?.narration) return fail('Salve a narração na versão atual.', 409);
      const voice = plan.scenes.map(scene => scene.voice).filter(Boolean).join('\n');
      const now = Date.now();
      await db.prepare('CREATE TABLE IF NOT EXISTS maya_tts_limits (id INTEGER PRIMARY KEY CHECK(id=1), available_at INTEGER NOT NULL)').run();
      const reservation = await db.prepare(`INSERT INTO maya_tts_limits(id,available_at) VALUES(1,?)
        ON CONFLICT(id) DO UPDATE SET available_at=excluded.available_at WHERE available_at<=?`).bind(now + 30000, now).run();
      if (!reservation.meta.changes) return fail('Aguarde 30 segundos antes de gerar outra narração.', 429);
      const wav = await synthesizeMayaAudio(env.MAYA_TTS_API_KEY, voice);
      return new Response(wav, { headers: { ...headers, 'Content-Type': 'audio/wav' } });
    }
    if (data?.action !== 'save' || !['story', 'reel', 'both'].includes(data.format)) return fail('Montagem inválida.');
    await ensureTeam(db);
    const { site, products } = await mayaVideoCatalog(db, url.origin);
    const product = products.find(p => p.id === data.productId);
    const plan = product && normalizeVideoPlan(data.plan, product.images);
    if (!plan) return fail('Use fotos do produto, um gancho de até 3 s e um total de 7 a 45 s.');
    if (data.id) {
      if (!idPattern.test(data.id) || !Number.isSafeInteger(data.version)) return fail('Versão inválida.');
      const previous = await db.prepare("SELECT product_id, reel_script_json FROM ai_creatives WHERE id=? AND updated_at=? AND status<>'archived'")
        .bind(data.id, data.version).first();
      if (!previous || previous.product_id !== product.id || !JSON.parse(previous.reel_script_json).videoPlan) {
        return fail('A montagem mudou. Reabra a versão atual.', 409);
      }
    }
    const label = product.offer ? money(product.offer.amount) : '';
    const cta = 'Confira no Link na Bio';
    const saved = await saveManualCreative(db, {
      id: data.id, version: data.version, productId: product.id, campaignId: product.campaignId || 'story-preview',
      format: data.format, title: 'Vídeo 9:16 · ' + product.name,
      storyHeadline: plan.hook, storyCta: cta, imageUrl: plan.scenes[0].image, priceLabel: label,
      accentColor: videoStyles[plan.style].accent, caption: [
        product.name, cta + ' para conferir as condições no anúncio.', 'Publicidade · link de afiliado.',
        ...(plan.narration ? ['Narração gerada por IA.'] : []),
      ].join('\n\n'),
    }, { site, videoPlan: {
      ...plan,
      priceDeadline: product.offer ? product.offer.checkedAt + (product.offer.source === 'official' ? 3600000 : 86400000) : 0,
    } });
    return json({ saved });
  } catch {
    return fail('Não foi possível concluir a operação. Recarregue a montagem antes de tentar novamente.', 503);
  }
}
