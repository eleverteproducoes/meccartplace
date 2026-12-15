import { classifyComment, draftForTopic, instagramAssistSettings, redactComment } from './instagram-assist.js';
import { readStoreAutopilot } from './store-autopilot.js';
import { readSite } from './site.js';
import { socialAccessToken } from './social-oauth.js';
import { ensureTeam, suggestInstagramReply } from './ai-team.js';

class InboxError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

const validId = value => typeof value === 'string' && /^\d{1,30}$/.test(value);
const nextCursor = page => page.paging?.next ? page.paging.cursors?.after || '' : '';

async function graph(path, token, params) {
  const url = new URL((String(token).startsWith('IG')?'https://graph.instagram.com/v22.0/':'https://graph.facebook.com/v27.0/') + path);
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

const publishingScope='instagram_content_publish';
const publishBrand='meccartplace';

export async function instagramPublishingAccess(token,{read=graph,list=accountsForToken}={}){
 if(typeof token!=='string'||!token)return 'disconnected';
 if(token.startsWith('IG'))return 'instagram-login';
 const {data}=await read('me/permissions',token,{});
 if(!Array.isArray(data))return 'unavailable';
 const permission=data.find(item=>item?.permission===publishingScope);
 if(permission?.status==='declined')return 'declined';
 if(permission?.status==='expired')return 'expired-scope';
 if(permission?.status!=='granted')return 'missing-scope';
 const accounts=await list(token);
 return [...accounts.values()].filter(account=>account.username.toLowerCase()===publishBrand).length===1?'approved':'missing-profile';
}

async function accounts(env) {
  let token;
  try {
    token = await socialAccessToken(env, 'instagram');
  } catch {
    throw new InboxError('Não foi possível ler a conexão protegida do Instagram.', 503);
  }
  if (!token) throw new InboxError('Conecte a Meta para carregar suas publicações.', 409);
  return accountsForToken(token);
}

async function accountsForToken(token){
  const result = new Map();
  if(String(token).startsWith('IG')){
    const me=await graph('me',token,{fields:'user_id,username,name'});
    const id=String(me.user_id||me.id||'');
    if(validId(id))result.set(id,{id,name:me.username?'@'+me.username:'Instagram',username:me.username||'',token});
    return result;
  }
  let after = '';
  for (let page = 0; page < 5; page++) {
    const data = await graph('me/accounts', token, {
      fields: 'id,name,access_token,instagram_business_account{id,username}',
      limit: '100',
      after,
    });
    for (const item of data.data || []) {
      const profile = item.instagram_business_account;
      if (validId(profile?.id) && item.access_token) {
        result.set(profile.id, { id: profile.id, name: profile.username ? '@' + profile.username : item.name, username:profile.username || '', token: item.access_token, pageId:String(item.id||''), pageName:item.name||'' });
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
  if (media.id !== id || media.owner?.id !== account.id) throw new InboxError('A publicação não pertence à conta selecionada.', 404);
  return media;
}

async function saveReply(db, { comment, reply, media, author, topic, automatic }) {
  const id = 'ig-reply-' + comment.id;
  const guard = automatic ? `WHERE EXISTS (SELECT 1 FROM instagram_inbox_settings
      WHERE id=1 AND enabled=1 AND account=? AND version=? AND next_run=?)
    AND EXISTS (SELECT 1 FROM store_autopilot_settings WHERE id=1 AND emergency_stop=0)
    AND EXISTS (SELECT 1 FROM ai_agents WHERE id='copywriter' AND enabled=1)` : '';
  const parameters = automatic ? [automatic.account, automatic.version, automatic.next] : [];
  const stored = await db.prepare(`INSERT INTO ai_proposals(id,created_at,author_id,kind,title,payload_json,status)
    SELECT ?,?,?,'social_reply',?,?,'awaiting_review' ${guard}
    ON CONFLICT(id) ${automatic ? 'DO NOTHING' : `DO UPDATE SET created_at=excluded.created_at,author_id=excluded.author_id,
      payload_json=excluded.payload_json,status='awaiting_review',detail=''
      WHERE ai_proposals.kind='social_reply' AND ai_proposals.status='rejected'`}`)
    .bind(id, Date.now(), author, 'Resposta para comentário no Instagram',
      JSON.stringify({ comment:redactComment(comment.text), reply, topic, url:instagramLink(media.permalink) }),
      ...parameters).run();
  return stored.meta.changes ? id : '';
}

function hasWhatsapp(site) {
  return /^(?:55)?[1-9]\d{9,10}$/.test(String(site.fields?.whatsapp || '').replace(/\D/g, ''));
}

export async function disableInstagramAssist(db) {
  await instagramAssistSettings(db);
  await db.prepare(`UPDATE instagram_inbox_settings SET enabled=0,version=version+1,next_run=0,last_status='Automação desligada.'
    WHERE id=1 AND enabled=1`).run();
}

async function configureAssist(env, input) {
  const db = env.TRAFFIC_DB;
  await instagramAssistSettings(db);
  if (input.enabled === false) {
    await disableInstagramAssist(db);
    return instagramAssistSettings(db);
  }
  if (input.enabled !== true || !validId(input.account) || !['bio','whatsapp'].includes(input.destination)
    || !Number.isSafeInteger(input.version)) throw new InboxError('Escolha a conta e o destino da resposta.', 400);
  if (!(await accounts(env)).has(input.account)) throw new InboxError('Conta profissional não autorizada.', 404);
  if (input.destination === 'whatsapp' && !hasWhatsapp(await readSite(db))) {
    throw new InboxError('Cadastre o WhatsApp comercial no editor antes de usar esse destino.', 409);
  }
  const result = await db.prepare(`UPDATE instagram_inbox_settings
    SET enabled=1,account=?,destination=?,version=version+1,next_run=CASE WHEN enabled=1 THEN next_run ELSE 0 END,
      last_status='Aguardando próxima consulta.'
    WHERE id=1 AND version=?`).bind(input.account,input.destination,input.version).run();
  if (!result.meta.changes) throw new InboxError('As configurações mudaram. Atualize a caixa de entrada.', 409);
  return instagramAssistSettings(db);
}

export async function runInstagramAssist(env, now = Date.now()) {
  const db = env.TRAFFIC_DB;
  const settings = await instagramAssistSettings(db);
  if (!settings.enabled) return { status:'disabled', drafted:0, note:'Rascunhos programados desligados na caixa de entrada.' };
  if (settings.next_run > now) return { status:'waiting', drafted:0, note:'Já existe uma consulta programada ou em andamento.' };
  await ensureTeam(db);
  const [pilot, maya] = await Promise.all([
    readStoreAutopilot(db), db.prepare("SELECT enabled FROM ai_agents WHERE id='copywriter'").first(),
  ]);
  if (pilot.emergency_stop || !maya?.enabled) return { status:'held', drafted:0, note:'Maya pausada ou freio acionado.' };
  const rule=await db.prepare("SELECT policy_value FROM company_policies WHERE policy_key='auto_reply_meta_enabled'").first().catch(()=>null);
  if(rule?.policy_value==='false')return {status:'held',drafted:0,note:'Rascunhos pausados no ERP.'};
  const next = now + 30 * 60000;
  const lease = await db.prepare(`UPDATE instagram_inbox_settings SET next_run=?
    WHERE id=1 AND enabled=1 AND version=? AND next_run<=?
    AND EXISTS (SELECT 1 FROM store_autopilot_settings WHERE id=1 AND emergency_stop=0)`).bind(next,settings.version,now).run();
  if (!lease.meta.changes) return { status:'waiting', drafted:0, note:'Já existe uma consulta em andamento.' };
  let drafted = 0;
  let summary = 'Consulta concluída.';
  let status = 'complete';
  try {
    const account = (await accounts(env)).get(settings.account);
    if (!account) throw new InboxError('Reconecte a conta selecionada no Instagram.', 409);
    const destination = settings.destination === 'whatsapp' && hasWhatsapp(await readSite(db)) ? 'whatsapp' : 'bio';
    const media = await graph(account.id + '/media', account.token, {
      fields:'id,permalink,comments_count',limit:'3',
    });
    for (const post of (media.data || []).slice(0,3)) {
      if (!validId(post.id) || !instagramLink(post.permalink) || post.comments_count === 0) continue;
      const comments = await graph(post.id + '/comments', account.token, {
        fields:'id,text,username,timestamp,hidden,replies.limit(1){id}',limit:'10',
      });
      for (const comment of (comments.data || []).slice(0,10)) {
        const timestamp = Date.parse(comment.timestamp);
        if (!validId(comment.id) || !comment.username || !comment.text?.trim() || comment.hidden
          || !account.username || comment.username.toLowerCase() === account.username.toLowerCase()
          || (comment.replies?.data?.length || comment.replies?.paging?.next)
          || !(timestamp >= now - 72 * 3600000 && timestamp <= now)) continue;
        const topic = classifyComment(comment.text);
        const reply = draftForTopic(topic, destination);
        if (!reply) continue;
        const id = await saveReply(db,{ comment, reply, media:post, author:'copywriter', topic,
          automatic:{ account:account.id, version:settings.version, next } });
        if(id){
          drafted++;
          await db.batch([
            db.prepare("INSERT INTO agent_tasks(id,issued_by,department,task_type,reference_id,payload_json,priority,status) VALUES(?,'copywriter','sales_meta','instagram_reply_draft',?,?,2,'done')").bind(crypto.randomUUID(),String(id),JSON.stringify({topic})),
            db.prepare("INSERT INTO decision_logs(id,agent_name,department,reference_id,input_summary,decision_json,confidence_score,outcome_status) VALUES(?,'copywriter','sales_meta',?,'Rascunho para revisão',?,0,'pending')").bind(crypto.randomUUID(),String(id),JSON.stringify({topic}))
          ]).catch(()=>console.warn('ERP_DRAFT_LOG_UNAVAILABLE'));
        }
        if (drafted >= 3) break;
      }
      if (drafted >= 3) break;
    }
    summary = drafted ? `${drafted} resposta(s) encaminhada(s) para revisão.` : 'Nenhum rascunho novo nesta consulta.';
  } catch (error) {
    status = 'attention';
    summary = error instanceof InboxError ? error.message : 'Não foi possível concluir a consulta da caixa de entrada.';
  }
  await db.prepare(`UPDATE instagram_inbox_settings SET last_run=?,last_count=?,last_status=?
    WHERE id=1 AND version=? AND next_run=?`).bind(now,drafted,summary,settings.version,next).run();
  return { status, drafted, note:summary };
}

export async function instagramInbox(env, action, input) {
  try {
    if (action === 'inbox_settings') return Response.json({ settings:await instagramAssistSettings(env.TRAFFIC_DB) });
    if (action === 'save_inbox') return Response.json({ settings:await configureAssist(env, input) });
    if (action === 'scan_inbox') return Response.json(await runInstagramAssist(env));
    const accountId = input.account;
    const mediaId = input.media;
    const commentId = input.comment;
    const after = input.after || '';
    let reply = typeof input.reply === 'string' ? input.reply.trim() : '';
    if ((action !== 'accounts' && !validId(accountId)) ||
        (['comments', 'draft', 'agent_draft'].includes(action) && !validId(mediaId)) ||
        (['draft', 'agent_draft'].includes(action) && !validId(commentId)) ||
        (action === 'draft' && (!reply || reply.length > 500)) ||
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
        topic: classifyComment(item.text),
      })), next: nextCursor(data) });
    }

    const comment = await graph(commentId, account.token, { fields: 'id,media{id},text,username' });
    if (comment.id !== commentId || comment.media?.id !== media.id) throw new InboxError('O comentário não pertence à publicação.', 404);
    const id = 'ig-reply-' + commentId;
    const author = action === 'agent_draft' ? 'copywriter' : 'admin';
    if (action === 'agent_draft') {
      const maya = await db.prepare("SELECT enabled FROM ai_agents WHERE id='copywriter'").first();
      if (!maya?.enabled) throw new InboxError('A Maya está pausada no Ecossistema de IA.', 409);
      if (!comment.text?.trim()) throw new InboxError('O comentário está sem texto.', 400);
      const stored = await db.prepare("SELECT status FROM ai_proposals WHERE id=? AND kind='social_reply'").bind(id).first();
      if (stored && stored.status !== 'rejected') throw new InboxError('Já existe uma resposta na fila de revisão para este comentário.', 409);
      try {
        const topic = classifyComment(comment.text);
        reply = env.GEMINI_API_KEY ? await suggestInstagramReply(env, comment.text) : draftForTopic(topic, 'bio');
      }
      catch { throw new InboxError('A Maya não conseguiu gerar um rascunho. Você pode escrever uma resposta manual.', 503); }
      if (!reply) throw new InboxError('A Maya não retornou um rascunho utilizável.', 422);
    }
    const saved = await saveReply(db, { comment, reply, media, author, topic:classifyComment(comment.text) });
    if (!saved) throw new InboxError('Já existe uma resposta na fila de revisão para este comentário.', 409);
    return Response.json({ status: 'awaiting_review', id:saved }, { status: 201 });
  } catch (error) {
    return Response.json({ error: error instanceof InboxError ? error.message : 'Não foi possível carregar ou salvar os dados do Instagram.' },
      { status: error instanceof InboxError ? error.status : 502 });
  }
}

// Read the brand paired through the existing OAuth connection only.
export async function brandSocialPosts(env,key){
 if(!['instagram','facebook'].includes(key))return {status:'missing'};
 const profiles=[...(await accounts(env)).values()].filter(a=>a.username.toLowerCase()===publishBrand);
 if(profiles.length!==1)return {status:'missing'};
 const brand=profiles[0];
 if(key==='facebook'&&!validId(brand.pageId))return {status:'missing'};
 const data=key==='instagram'?await graph(brand.id+'/media',brand.token,{
  fields:'id,caption,media_type,media_product_type,permalink,timestamp,media_url,thumbnail_url',limit:'9',
 }):await graph(brand.pageId+'/published_posts',brand.token,{
  fields:'id,message,created_time,permalink_url,full_picture',limit:'9',
 });
 const posts=(Array.isArray(data?.data)?data.data:[]).slice(0,9).map(item=>({
  caption:String((key==='instagram'?item.caption:item.message)||'').slice(0,4000),
  date:key==='instagram'?item.timestamp:item.created_time,
  type:item.media_product_type==='REELS'?'REELS':item.media_type||'',
  url:key==='instagram'?instagramLink(item.permalink):publicFacebookPost(item.permalink_url),
  photo:verifiedMetaMedia(key==='instagram'?(item.thumbnail_url||(item.media_type!=='VIDEO'?item.media_url:'')):item.full_picture),
  video:key==='instagram'&&item.media_type==='VIDEO'?verifiedMetaMedia(item.media_url):'',
 })).filter(x=>x.url);
 return {status:'ok',name:key==='instagram'?'@meccartplace':brand.pageName,
  profile:key==='instagram'?'https://www.instagram.com/meccartplace/':'https://www.facebook.com/profile.php?id='+brand.pageId,posts};
}
function verifiedMetaMedia(value){
 const u=URL.parse(typeof value==='string'?value:'');
 if(!u||u.protocol!=='https:'||u.port||u.username||u.password||!/(^|\.)(cdninstagram\.com|fbcdn\.net)$/.test(u.hostname))return '';
 if(u.searchParams.has('access_token'))return '';
 return u.href;
}
function publicFacebookPost(value){
 const u=URL.parse(typeof value==='string'?value:'');
 if(!u||!['https://www.facebook.com','https://facebook.com'].includes(u.origin)||u.username||u.password)return '';
 if(/\/(posts|reel|videos|photos)\/[a-zA-Z0-9_.-]+/.test(u.pathname))return u.origin+u.pathname;
 if(['/permalink.php','/story.php'].includes(u.pathname)&&/^[A-Za-z0-9]+$/.test(u.searchParams.get('story_fbid')||'')&&/^\d+$/.test(u.searchParams.get('id')||''))
  return u.origin+u.pathname+'?'+new URLSearchParams({story_fbid:u.searchParams.get('story_fbid'),id:u.searchParams.get('id')});
 return '';
}

// Recheck the consent and select only the verified MECCARTPLACE profile.
export async function instagramFeedPublisher(env){
 const token=await socialAccessToken(env,'instagram');
 if(!token||token.startsWith('IG'))return null;
 const permissions=await graph('me/permissions',token,{});
 const needed=['instagram_basic','pages_read_engagement','instagram_content_publish'];
 if(!needed.every(scope=>(permissions.data||[]).some(p=>p.permission===scope&&p.status==='granted')))return null;
 const matches=[...(await accountsForToken(token)).values()].filter(a=>a.username.toLowerCase()===publishBrand);
 if(matches.length!==1)return null;
 const {id,token:pageToken}=matches[0];
 const info=await graph(id,pageToken,{fields:'id,username,website'});
 if(String(info.id)!==id||String(info.username).toLowerCase()!==publishBrand)return null;
 return {
  website:typeof info.website==='string'?info.website:'',
  prepare:(image_url,caption)=>instagramPublishPost(id+'/media',pageToken,{image_url,caption,
   alt_text:'Cartão editorial da MECCARTPLACE. Publicidade, com aviso de link de afiliado.'}),
  send:(container)=>instagramPublishPost(id+'/media_publish',pageToken,{creation_id:container}),
  permalink:async id=>{
   if(!validId(id))return '';
   const data=await graph(id,pageToken,{fields:'permalink'});
   return instagramLink(data.permalink);
  },
 };
}
async function instagramPublishPost(path,token,body){
 const response=await fetch('https://graph.facebook.com/v27.0/'+path,{
  method:'POST',redirect:'error',signal:AbortSignal.timeout(12000),
  headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(body),
 });
 const result=await response.json().catch(()=>null);
 if(!response.ok||!validId(result?.id))throw new InboxError('A Meta não confirmou esta etapa de publicação.',502);
 return result.id;
}

const facebookScopes=['pages_show_list','pages_read_engagement','pages_manage_posts'];
export async function facebookPublishingPage(token,{read=graph}={}){
 if(!token||typeof token!=='string'||token.startsWith('IG'))return {state:'disconnected'};
 const {data}=await read('me/permissions',token,{});
 if(!Array.isArray(data))return {state:'unavailable'};
 if(!facebookScopes.every(scope=>data.some(row=>row?.permission===scope&&row.status==='granted')))return {state:'missing-scope'};
 const candidates=new Map();
 let after='';
 for(let page=0;page<5;page++){
  const result=await read('me/accounts',token,{fields:'id,name,tasks,access_token,instagram_business_account{id,username}',limit:'100',after});
  for(const row of result.data||[]){
   if(String(row.instagram_business_account?.username||'').toLowerCase()===publishBrand&&validId(row.id)&&row.access_token)candidates.set(row.id,row);
  }
  after=nextCursor(result);
  if(!after)break;
  if(page===4)return {state:'unavailable'};
 }
 if(candidates.size!==1)return {state:'missing-profile'};
 const row=[...candidates.values()][0];
 if(!Array.isArray(row.tasks)||!row.tasks.some(task=>['CREATE_CONTENT','MANAGE','PROFILE_PLUS_CREATE_CONTENT','PROFILE_PLUS_FULL_CONTROL'].includes(task)))return {state:'no-task'};
 return {state:'approved',id:row.id,name:String(row.name||'').slice(0,80),token:row.access_token};
}
export async function facebookPermission(env){
 const connection=await facebookPublishingPage(await socialAccessToken(env,'facebook'));
 return {state:connection.state,page:connection.name||''};
}
const facebookId=x=>typeof x==='string'&&/^\d{1,30}_\d{1,30}$/.test(x);
export async function facebookFeedPublisher(env){
 const c=await facebookPublishingPage(await socialAccessToken(env,'facebook'));
 if(c.state!=='approved')return null;
 return {
  page:c.id,name:c.name,
  send:async(message,link)=>{
   const response=await fetch('https://graph.facebook.com/v27.0/'+c.id+'/feed',{
    method:'POST',redirect:'error',signal:AbortSignal.timeout(12000),
    headers:{Authorization:'Bearer '+c.token,'Content-Type':'application/json'},
    body:JSON.stringify({message,link,published:true}),
   });
   const result=await response.json().catch(()=>null);
   if(!response.ok||!facebookId(result?.id)||!result.id.startsWith(c.id+'_'))throw Error('Meta não confirmou');
   return result.id;
  },
  permalink:async id=>{
   if(!facebookId(id)||!id.startsWith(c.id+'_'))return '';
   const data=await graph(id,c.token,{fields:'permalink_url'});
   return publicFacebookPost(data.permalink_url);
  },
 };
}
