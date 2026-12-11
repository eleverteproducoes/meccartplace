export const SOCIAL_PROVIDERS = [
  { id: 'instagram', name: 'Instagram / Meta', kind: 'OAuth + Mídia', placeholder: 'https://instagram.com/meccartplace' },
  { id: 'tiktok', name: 'TikTok', kind: 'Vídeos e ofertas', placeholder: 'https://tiktok.com/@meccartplace' },
  { id: 'youtube', name: 'YouTube', kind: 'Reviews e Shorts', placeholder: 'https://youtube.com/@meccartplace' },
  { id: 'whatsapp', name: 'WhatsApp / Canal', kind: 'Comunidade de ofertas', placeholder: 'https://whatsapp.com/channel/...' },
];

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

export async function saveOAuthToken(db, id, handle, accessToken) {
  await ensureSocial(db);
  await db
    .prepare("UPDATE social_connections SET handle = ?, access_token = ?, status = 'connected', updated_at = ? WHERE id = ?")
    .bind(String(handle || '').slice(0, 80), String(accessToken || ''), Date.now(), id)
    .run();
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
