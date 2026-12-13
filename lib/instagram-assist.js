export const commentTopics = {
  price: 'Preço', link: 'Link', delivery: 'Entrega', other: 'Outros',
};

export function classifyComment(value) {
  const text = String(value || '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  if (/\bquanto tempo\b/.test(text)) return 'delivery';
  if (/\b(?:preco|valores?|custa|custando|promocao|cupom|desconto)\b/.test(text)) return 'price';
  if (/\b(?:entrega|entregar|frete|prazo|cep|envio|chega|enviam)\b/.test(text)) return 'delivery';
  if (/\bquanto\b/.test(text)) return 'price';
  if (/\b(?:link|comprar|anuncio|encontro|onde acha)\b/.test(text)) return 'link';
  return 'other';
}

export function redactComment(value) {
  return String(value || '').slice(0, 500)
    .replace(/https?:\/\/\S+|[\w.+-]+@[\w.-]+\.[a-z]{2,}|@[\w.]+|(?:\+?\d[\s().-]*){5,}/gi, '[omitido]');
}

export function draftForTopic(topic, destination) {
  const cta = destination === 'whatsapp' ? 'Pode chamar pelo WhatsApp da loja no link da bio.' : 'Confira pelo link na bio.';
  if (topic === 'price') return 'O preço atualizado aparece no anúncio do parceiro. ' + cta;
  if (topic === 'delivery') return 'O parceiro calcula frete e prazo pela sua região. ' + cta;
  if (topic === 'link') return destination === 'whatsapp'
    ? 'Pode chamar pelo WhatsApp da loja no link da bio para pedir o anúncio.'
    : 'O link na bio leva à seleção de ofertas. Abra o produto para ver o anúncio.';
  return '';
}

const defaults = { account:'', enabled:0, destination:'bio', version:1, next_run:0, last_run:0, last_count:0, last_status:'' };

export async function ensureInstagramAssist(db) {
  await db.batch([
    db.prepare(`CREATE TABLE IF NOT EXISTS instagram_inbox_settings (
      id INTEGER PRIMARY KEY CHECK(id=1), account TEXT NOT NULL DEFAULT '', enabled INTEGER NOT NULL DEFAULT 0,
      destination TEXT NOT NULL DEFAULT 'bio', version INTEGER NOT NULL DEFAULT 1, next_run INTEGER NOT NULL DEFAULT 0,
      last_run INTEGER NOT NULL DEFAULT 0, last_count INTEGER NOT NULL DEFAULT 0, last_status TEXT NOT NULL DEFAULT '')`),
    db.prepare('INSERT OR IGNORE INTO instagram_inbox_settings(id) VALUES(1)'),
  ]);
}

export async function instagramAssistSettings(db) {
  const select = () => db.prepare('SELECT account,enabled,destination,version,next_run,last_run,last_count,last_status FROM instagram_inbox_settings WHERE id=1').first();
  const existing = await select().catch(() => null);
  if (existing) return existing;
  await ensureInstagramAssist(db);
  return await select() || defaults;
}
