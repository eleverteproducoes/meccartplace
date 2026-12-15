export const SOCIAL_PROVIDERS = [
  { id: 'instagram', name: 'Instagram / Meta', kind: 'OAuth + Mídia', placeholder: 'https://instagram.com/meccartplace' },
  { id: 'facebook', name: 'Facebook', kind: 'Página da marca', placeholder: 'https://facebook.com/meccartplace' },
  { id: 'tiktok', name: 'TikTok', kind: 'Vídeos e ofertas', placeholder: 'https://tiktok.com/@meccartplace' },
  { id: 'youtube', name: 'YouTube', kind: 'Reviews e Shorts', placeholder: 'https://youtube.com/@meccartplace' },
  { id: 'whatsapp', name: 'WhatsApp / Canal', kind: 'Comunidade de ofertas', placeholder: 'https://whatsapp.com/channel/...' },
];

const encoder = new TextEncoder();
const decoder = new TextDecoder();
const TOKEN_PREFIX = 'v1.';

function decodeKey(value) {
  if (typeof value !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(value)) {
    throw Error('SOCIAL_TOKEN_KEY_UNAVAILABLE');
  }
  const binary = atob(value.replaceAll('-', '+').replaceAll('_', '/') + '=');
  const bytes = Uint8Array.from(binary, char => char.charCodeAt(0));
  if (bytes.length !== 32) throw Error('SOCIAL_TOKEN_KEY_UNAVAILABLE');
  return bytes;
}

async function tokenKey(env) {
  const master = await crypto.subtle.importKey('raw', decodeKey(env?.MELI_TOKEN_KEY), 'HKDF', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'HKDF', hash: 'SHA-256', salt: encoder.encode('meccartplace:v1'), info: encoder.encode('social-oauth-token') },
    master,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

const toBase64Url = bytes => btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
function fromBase64Url(value) {
  if (typeof value !== 'string' || !/^[A-Za-z0-9_-]+$/.test(value)) throw Error('SOCIAL_TOKEN_INVALID');
  return Uint8Array.from(atob(value.replaceAll('-', '+').replaceAll('_', '/') + '='.repeat((4 - value.length % 4) % 4)), char => char.charCodeAt(0));
}

async function sealToken(env, id, token) {
  if (!SOCIAL_PROVIDERS.some(provider => provider.id === id) || typeof token !== 'string' || !token) {
    throw Error('SOCIAL_TOKEN_INVALID');
  }
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encrypted = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: encoder.encode('meccartplace:social:' + id) },
    await tokenKey(env),
    encoder.encode(token),
  );
  return TOKEN_PREFIX + toBase64Url(iv) + '.' + toBase64Url(new Uint8Array(encrypted));
}

async function openToken(env, id, value) {
  const [prefix, encodedIv, encodedCiphertext, extra] = String(value).split('.');
  if (prefix !== 'v1' || !encodedIv || !encodedCiphertext || extra !== undefined) throw Error('SOCIAL_TOKEN_INVALID');
  const iv = fromBase64Url(encodedIv);
  if (iv.length !== 12) throw Error('SOCIAL_TOKEN_INVALID');
  const plaintext = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv, additionalData: encoder.encode('meccartplace:social:' + id) },
    await tokenKey(env),
    fromBase64Url(encodedCiphertext),
  );
  return decoder.decode(plaintext);
}

export async function ensureSocial(db) {
  if (!db) throw Error('Banco indisponível');
  await db.batch([
    db.prepare(
      "CREATE TABLE IF NOT EXISTS social_connections (id TEXT PRIMARY KEY, name TEXT NOT NULL, kind TEXT NOT NULL, handle TEXT NOT NULL DEFAULT '', url TEXT NOT NULL DEFAULT '', access_token TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT 'disconnected', updated_at INTEGER NOT NULL DEFAULT 0)"
    ),
    ...SOCIAL_PROVIDERS.map((p) =>
      db
        .prepare("INSERT OR IGNORE INTO social_connections(id, name, kind, status, updated_at) VALUES(?, ?, ?, 'disconnected', 0)")
        .bind(p.id, p.name, p.kind)
    ),
  ]);
}

export async function listSocial(db) {
  await ensureSocial(db);
  const { results } = await db.prepare('SELECT id, name, kind, handle, url, status, updated_at, (access_token != \'\') AS has_token FROM social_connections ORDER BY rowid').all();
  return results.map((r) => ({ ...r, has_token: Boolean(r.has_token) }));
}

export async function saveSocialLink(db, id, handle, url) {
  if (!SOCIAL_PROVIDERS.some((p) => p.id === id)) return false;
  const cleanUrl = String(url || '').trim();
  if (cleanUrl && !/^https:\/\/[^\s]+$/i.test(cleanUrl)) return false;
  const cleanHandle = String(handle || '').trim().slice(0, 80);
  await ensureSocial(db);
  const current = await db.prepare('SELECT access_token FROM social_connections WHERE id = ?').bind(id).first();
  const status = current?.access_token ? 'connected' : cleanUrl ? 'linked' : 'disconnected';
  await db
    .prepare('UPDATE social_connections SET handle = ?, url = ?, status = ?, updated_at = ? WHERE id = ?')
    .bind(cleanHandle, cleanUrl.slice(0, 300), status, Date.now(), id)
    .run();
  return true;
}

export async function saveOAuthToken(db, id, handle, accessToken, env) {
  const encrypted = await sealToken(env, id, accessToken);
  await ensureSocial(db);
  await db
    .prepare("UPDATE social_connections SET handle = ?, access_token = ?, status = 'connected', updated_at = ? WHERE id = ?")
    .bind(String(handle || '').slice(0, 80), encrypted, Date.now(), id)
    .run();
}

export async function socialAccessToken(env, id) {
  if (!env?.TRAFFIC_DB || !SOCIAL_PROVIDERS.some(provider => provider.id === id)) throw Error('SOCIAL_TOKEN_UNAVAILABLE');
  const db = env.TRAFFIC_DB;
  await ensureSocial(db);
  const row = await db.prepare('SELECT access_token FROM social_connections WHERE id = ?').bind(id).first();
  const stored = row?.access_token || '';
  if (!stored) return '';
  if (stored.startsWith(TOKEN_PREFIX)) return openToken(env, id, stored);

  // Migrate legacy plaintext tokens in place on first use, with compare-and-swap
  // so a concurrent reconnect cannot be overwritten by an older token.
  const encrypted = await sealToken(env, id, stored);
  const result = await db.prepare('UPDATE social_connections SET access_token = ? WHERE id = ? AND access_token = ?')
    .bind(encrypted, id, stored).run();
  if (result.meta.changes) return stored;
  const latest = await db.prepare('SELECT access_token FROM social_connections WHERE id = ?').bind(id).first();
  if (!latest?.access_token) return '';
  return openToken(env, id, latest.access_token);
}

export async function disconnectSocial(db, id) {
  if (!SOCIAL_PROVIDERS.some((p) => p.id === id)) return false;
  await ensureSocial(db);
  await db
    .prepare("UPDATE social_connections SET access_token = '', status = CASE WHEN url != '' THEN 'linked' ELSE 'disconnected' END, updated_at = ? WHERE id = ?")
    .bind(Date.now(), id)
    .run();
  return true;
}
