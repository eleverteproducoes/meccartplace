import { socialAccessToken } from './social-oauth.js';
import { ensureTeam } from './ai-team.js';

class InboxError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

const validId = value => typeof value === 'string' && /^\d{1,30}$/.test(value);
const nextCursor = page => page.paging?.next ? page.paging.cursors?.after || '' : '';

async function graph(path, token, params) {
  const url = new URL('https://graph.facebook.com/v27.0/' + path);
  for (const [key, value] of Object.entries(params)) if (value) url.searchParams.set(key, value);
  url.searchParams.set('access_token', token);
  let response;
  try {
    response = await fetch(url.href, {
      redirect: 'manual',
      signal: AbortSignal.timeout(10000),
    });
  } catch {
    throw new InboxError('O Preview não recebeu resposta da Meta a tempo. Tente atualizar novamente.', 502);
  }
  const data = await response.json().catch(() => null);
  if (!data) throw new InboxError(`A Meta retornou uma resposta inesperada (HTTP ${response.status}).`, 502);
  const code = data.error?.code;
  if (code === 190) throw new InboxError('A sessão da Meta expirou ou foi revogada. Reconecte a conta.', 409);
  if ([10, 200, 294].includes(code)) {
    throw new InboxError('A Meta recusou o acesso. Confira as permissões da conta e da Página vinculada.', 403);
  }
  if (!response.ok || data.error) {
    const reference = Number.isInteger(code) ? `Meta ${code}` : `HTTP ${response.status}`;
    throw new InboxError(`A Meta não conseguiu concluir a consulta (${reference}).`, 502);
  }
  return data;
}

async function accounts(env) {
  let token;
  try {
    token = await socialAccessToken(env, 'instagram');
  } catch {
    throw new InboxError('Não foi possível ler a conexão protegida do Instagram.', 503);
  }
  if (!token) throw new InboxError('Conecte a Meta para carregar suas publicações.', 409);
  const result = new Map();
  let after = '';
  for (let page = 0; page < 5; page++) {
    const data = await graph('me/accounts', token, {
      fields: 'name,access_token,instagram_business_account{id,username}',
      limit: '100',
      after,
    });
    for (const item of data.data || []) {
      const profile = item.instagram_business_account;
      if (validId(profile?.id) && item.access_token) {
        result.set(profile.id, { id: profile.id, name: profile.username ? '@' + profile.username : item.name, token: item.access_token });
      }
    }
    after = nextCursor(data);
    if (!after) break;
    if (page === 4) throw new InboxError('A Meta retornou mais Páginas do que o painel pode carregar.', 502);
  }
  return result;
}

function instagramLink(value) {
  try {
    const url = new URL(value);
    return url.origin === 'https://www.instagram.com' || url.origin === 'https://instagram.com'
      ? url.origin + url.pathname
      : '';
  } catch {
    return '';
  }
}

async function ownedMedia(account, id) {
  const media = await graph(id, account.token, { fields: 'id,owner{id},permalink' });
  if (media.owner?.id !== account.id) throw new InboxError('A publicação não pertence à conta selecionada.', 404);
  return media;
}

export async function instagramInbox(env, action, input) {
  try {
    const accountId = input.account;
    const mediaId = input.media;
    const commentId = input.comment;
    const after = input.after || '';
    const reply = typeof input.reply === 'string' ? input.reply.trim() : '';
    if ((action !== 'accounts' && !validId(accountId)) ||
        (['comments', 'draft'].includes(action) && !validId(mediaId)) ||
        (action === 'draft' && (!validId(commentId) || !reply || reply.length > 500)) ||
        typeof after !== 'string' || after.length > 2048) {
      throw new InboxError('Confira os campos da solicitação. A resposta pode ter até 500 caracteres.', 400);
    }
    const available = await accounts(env);
    if (action === 'accounts') {
      return Response.json({ accounts: [...available.values()].map(({ id, name }) => ({ id, name })) });
    }
    const account = available.get(accountId);
    if (!account) throw new InboxError('Conta profissional não encontrada entre as Páginas autorizadas.', 404);

    if (action === 'media') {
      const data = await graph(account.id + '/media', account.token, {
        fields: 'id,caption,media_type,media_product_type,permalink,timestamp,comments_count',
        limit: '20',
        after,
      });
      return Response.json({ items: (data.data || []).map(item => ({
        id: item.id,
        caption: item.caption || '',
        type: item.media_product_type === 'REELS' ? 'REELS' : item.media_type,
        url: instagramLink(item.permalink),
        date: item.timestamp,
        count: item.comments_count,
      })), next: nextCursor(data) });
    }

    const media = await ownedMedia(account, mediaId);
    const db = env.TRAFFIC_DB;
    await ensureTeam(db);
    if (action === 'comments') {
      const data = await graph(media.id + '/comments', account.token, {
        fields: 'id,text,username,timestamp',
        limit: '25',
        after,
      });
      const items = (data.data || []).filter(item => validId(item.id));
      const ids = items.map(item => 'ig-reply-' + item.id);
      const { results } = ids.length ? await db.prepare(
        `SELECT id,status FROM ai_proposals WHERE kind='social_reply' AND id IN (${ids.map(() => '?').join(',')})`
      ).bind(...ids).all() : { results: [] };
      const statuses = new Map(results.map(row => [row.id, row.status]));
      return Response.json({ items: items.map(item => ({
        id: item.id,
        text: item.text || '',
        username: item.username || '',
        date: item.timestamp,
        status: statuses.get('ig-reply-' + item.id) || '',
      })), next: nextCursor(data) });
    }

    const comment = await graph(commentId, account.token, { fields: 'id,media{id},text,username' });
    if (comment.media?.id !== media.id) throw new InboxError('O comentário não pertence à publicação.', 404);
    const result = await db.prepare(`INSERT INTO ai_proposals(id,created_at,author_id,kind,title,payload_json,status)
      VALUES(?,?,'admin','social_reply',?,?,'awaiting_review')
      ON CONFLICT(id) DO UPDATE SET created_at=excluded.created_at,author_id=excluded.author_id,
        payload_json=excluded.payload_json,status='awaiting_review',detail=''
      WHERE ai_proposals.kind='social_reply' AND ai_proposals.status='rejected'`)
      .bind('ig-reply-' + commentId, Date.now(), 'Resposta para comentário no Instagram',
        JSON.stringify({
          comment: String(comment.text || '').slice(0, 500),
          reply,
          url: instagramLink(media.permalink),
        })).run();
    if (!result.meta.changes) throw new InboxError('Já existe uma resposta na fila de revisão para este comentário.', 409);
    return Response.json({ status: 'awaiting_review' }, { status: 201 });
  } catch (error) {
    return Response.json({ error: error instanceof InboxError ? error.message : 'Não foi possível carregar ou salvar os dados do Instagram.' },
      { status: error instanceof InboxError ? error.status : 502 });
  }
}
