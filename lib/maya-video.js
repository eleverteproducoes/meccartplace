import { readSite } from './site.js';
import { state } from './automation.js';
import { verifiedOffers } from './agent-policy.js';
import { MEDIA_PATH, ensureMedia } from './media.js';
import { campaignLink } from '../assets/marketing-model.js';
import { ensureMarketing } from './marketing.js';

export async function mayaVideoCatalog(db, origin) {
  const [site, monitor] = await Promise.all([readSite(db), state(db), ensureMedia(db), ensureMarketing(db)]);
  const products = site.products.filter(product => product.visible);
  const paths = [...new Set(products.flatMap(product => [product.image, ...(product.images || [])]).filter(path => MEDIA_PATH.test(path)))];
  const [[{ results: photos }, { results: campaigns }], verified] = await Promise.all([
    db.batch([
      db.prepare('SELECT id FROM media_library WHERE id IN (SELECT value FROM json_each(?))').bind(JSON.stringify(paths.map(path => path.slice(7, -5)))),
      db.prepare("SELECT * FROM marketing_campaigns WHERE status IN ('active','planned') ORDER BY (status='active') DESC,updated DESC"),
    ]),
    verifiedOffers(db, site, Date.now(), monitor),
  ]);
  const available = new Set(photos.map(row => '/media/' + row.id + '.webp'));
  const prices = new Map(verified.map(offer => [offer.product.id, offer]));
  return { site, products: products.map(product => {
    const campaign = campaigns.find(row => row.target === product.id && row.channel === 'instagram');
    const check = prices.get(product.id);
    return {
      id: product.id, name: product.name, category: product.category, description: product.description,
      images: [...new Set([product.image, ...(product.images || [])])].filter(path => available.has(path)),
      offer: check ? { amount: check.amount, checkedAt: check.checkedAt, source: check.source } : null,
      campaignId: campaign?.id || '',
      bioUrl: campaign?.status === 'active' ? campaignLink(origin, campaign) : origin + '/#' + encodeURIComponent(product.id),
    };
  }) };
}

export async function synthesizeMayaAudio(key, input) {
  const response = await fetch('https://generativelanguage.googleapis.com/v1beta/interactions', {
    method: 'POST',
    redirect: 'error',
    signal: AbortSignal.timeout(25000),
    headers: { 'x-goog-api-key': key, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: 'gemini-3.8-flash-tts',
      input: [{ type: 'user_input', content: [{ type: 'text', text: input, annotations: [{
        type: 'speech_metadata', style: 'Narração clara e natural em português brasileiro. Leia o texto recebido sem acrescentar frases.',
      }] }] }],
      response_format: { type: 'audio', mime_type: 'audio/l16', sample_rate: 24000 },
      generation_config: { speech_config: [{ voice: 'Kore' }] },
    }),
  });
  if (!response.ok) throw Error('A narração está indisponível no provedor.');
  const data = await response.json();
  const wave = data.steps?.flatMap(step => step.content || []).findLast(part => part.type === 'audio');
  if (typeof wave?.data !== 'string' || wave.data.length > 5000000) throw Error('O provedor não retornou áudio válido.');
  const pcm = Uint8Array.from(atob(wave.data), c => c.charCodeAt(0));
  if (!pcm.length || pcm.length % 2) throw Error('O provedor não retornou áudio válido.');
  const wav = new Uint8Array(44 + pcm.length);
  const view = new DataView(wav.buffer);
  const tag = (offset, label) => wav.set(new TextEncoder().encode(label), offset);
  tag(0, 'RIFF'); view.setUint32(4, wav.length - 8, true);
  tag(8, 'WAVE'); tag(12, 'fmt '); view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); view.setUint16(22, 1, true);
  view.setUint32(24, 24000, true); view.setUint32(28, 48000, true);
  view.setUint16(32, 2, true); view.setUint16(34, 16, true);
  tag(36, 'data'); view.setUint32(40, pcm.length, true);
  wav.set(pcm, 44);
  return wav;
}
