import { cleanSite, ensureAudit } from '../../lib/security.js';
import { mediaExists } from '../../lib/media.js';
import { initialSite } from '../../lib/defaults.js';
import { readSite, validSite, hydrateSite } from '../../lib/site.js';

export async function onRequestGet({ request, env }) {
  if (!env.TRAFFIC_DB) return Response.json({ error: 'Banco indisponível.' }, { status: 503 });
  const revision = new URL(request.url).searchParams.get('revision');
  if (revision === 'list') {
    const current = await readSite(env.TRAFFIC_DB);
    const rows = await env.TRAFFIC_DB.prepare('SELECT revision FROM site_versions ORDER BY revision DESC LIMIT 30').all();
    return Response.json({ current: current.revision, revisions: [...rows.results.map(row => row.revision), 0] });
  }
  if (revision === null) return Response.json(await readSite(env.TRAFFIC_DB));
  if (revision === '0') return Response.json({ revision: 0, ...initialSite });
  const row = await env.TRAFFIC_DB.prepare('SELECT revision, content FROM site_versions WHERE revision = ?').bind(revision).first();
  if (!row) return Response.json({ error: 'Versão indisponível.' }, { status: 404 });
  return Response.json(hydrateSite(row.revision, JSON.parse(row.content)));
}

export async function onRequestPut({ request, env }) {
  if (request.headers.get('Origin') !== new URL(request.url).origin ||
      request.headers.get('Content-Type') !== 'application/json') {
    return Response.json({ error: 'Origem ou formato inválido.' }, { status: 403 });
  }
  const length = Number(request.headers.get('Content-Length'));
  if (!length || length > 400000) return Response.json({ error: 'Conteúdo muito grande ou vazio.' }, { status: 413 });
  const site = await request.json().catch(() => null);
  if (!validSite(site) || !Number.isSafeInteger(site.revision) || site.revision < 0) {
    return Response.json({ error: 'Confira os campos, os links e os endereços das imagens.' }, { status: 400 });
  }
  const db = env.TRAFFIC_DB;
  if (!db) return Response.json({ error: 'Banco indisponível.' }, { status: 503 });
  if (!(await mediaExists(db,site))) return Response.json({error:'Uma imagem selecionada não existe na biblioteca.'},{status:400});
  if (site.revision === 0) await readSite(db);
  await ensureAudit(db);
  const {fields,products}=cleanSite(site);
  const content = JSON.stringify({ fields, products });
  const result = await db.prepare(
    'INSERT OR IGNORE INTO site_versions (revision, content) SELECT ?, ? WHERE COALESCE((SELECT MAX(revision) FROM site_versions), 0) = ?'
  ).bind(site.revision + 1, content, site.revision).run();
  if (!result.meta.changes) return Response.json({ error: 'Outra versão já foi salva. Recarregue antes de editar novamente.' }, { status: 409 });
  return Response.json({ revision: site.revision + 1 });
}
