import { LINK_GUARD_PREVIEW } from '../../lib/affiliate-link-guard.js';
import { disableInstagramAssist, instagramInbox, instagramPublishingAccess } from '../../lib/instagram-inbox.js';
import { disconnectSocial, listSocial, saveOAuthToken, saveSocialLink, socialAccessToken } from '../../lib/social-oauth.js';

function readCookie(request, name) {
  const raw = request.headers.get('Cookie') || '';
  for (const part of raw.split(';')) {
    const idx = part.indexOf('=');
    if (idx !== -1 && part.slice(0, idx).trim() === name) return part.slice(idx + 1).trim();
  }
  return '';
}

export async function onRequestGet({ request, env }) {
  if (!env.TRAFFIC_DB) return Response.json({ error: 'Banco indisponível.' }, { status: 503 });
  const url = new URL(request.url);
  const action = url.searchParams.get('action');
  const callbackUrl = new URL('/admin/social-data?action=callback', url.origin).href;
  const metaConfigured = Boolean(env.META_APP_ID && env.META_APP_SECRET);

  if (['accounts', 'media', 'comments', 'inbox_settings'].includes(action)) {
    return instagramInbox(env, action, Object.fromEntries(url.searchParams));
  }

  const resultUrl=result=>'/admin/conexoes?meta='+encodeURIComponent(result)+'#canais';
  const facebookDisabled=()=>new Response(null,{status:303,headers:{
    Location:new URL('/admin/conexoes?facebook=disabled#canais',url.origin).href,
    'Cache-Control':'no-store',
  }});

  if (action === 'start') {
    const mode=url.searchParams.get('publishing');
    if(mode==='facebook')return url.origin===LINK_GUARD_PREVIEW?facebookDisabled():new Response(null,{status:404});
    const publishing=mode==='1';
    if(publishing&&url.origin!==LINK_GUARD_PREVIEW)return new Response(null,{status:404});
    if (!metaConfigured) {
      return Response.redirect(new URL(publishing?resultUrl('app'):'/admin/conexoes?error=meta_unconfigured', url.origin).href, 302);
    }
    const state = (publishing?'pub-':'')+crypto.randomUUID();
    const authUrl = new URL('https://www.facebook.com/v27.0/dialog/oauth');
    authUrl.searchParams.set('client_id', env.META_APP_ID);
    authUrl.searchParams.set('redirect_uri', callbackUrl);
    authUrl.searchParams.set('state', state);
    if(publishing||url.searchParams.get('rerequest')==='1')authUrl.searchParams.set('auth_type','rerequest');
    authUrl.searchParams.set('scope', 'pages_show_list,pages_read_engagement,instagram_basic,instagram_manage_comments'+(publishing?',instagram_content_publish':''));
    return new Response(null, {
      status: 302,
      headers: {
        Location: authUrl.href,
        'Set-Cookie': `mc_social_state=${state}; Path=/admin; HttpOnly; SameSite=Lax${url.protocol === 'https:' ? '; Secure' : ''}; Max-Age=600`,
      },
    });
  }

  if (action === 'callback') {
    const code = url.searchParams.get('code');
    const state = url.searchParams.get('state');
    const expected = readCookie(request, 'mc_social_state');
    // Reject legacy Facebook callbacks before token exchange, even with a valid old cookie.
    if(state?.startsWith('fbpub-'))return url.origin===LINK_GUARD_PREVIEW?facebookDisabled():new Response(null,{status:404});
    const publishing=Boolean(state?.startsWith('pub-'));
    if (publishing&&state===expected&&!code&&url.origin===LINK_GUARD_PREVIEW)
      return Response.redirect(new URL(resultUrl('not-granted'),url.origin).href,302);
    if (!code || !state || state !== expected || !metaConfigured) {
      return Response.redirect(new URL('/admin/conexoes?error=oauth_failed', url.origin).href, 302);
    }
    if(publishing&&url.origin!==LINK_GUARD_PREVIEW)return new Response(null,{status:404});
    try {
      const tokenUrl = new URL('https://graph.facebook.com/v27.0/oauth/access_token');
      tokenUrl.searchParams.set('client_id', env.META_APP_ID);
      tokenUrl.searchParams.set('redirect_uri', callbackUrl);
      tokenUrl.searchParams.set('client_secret', env.META_APP_SECRET);
      tokenUrl.searchParams.set('code', code);
      const tokenRes = await fetch(tokenUrl.href, { signal: AbortSignal.timeout(15000) });
      const tokenData = await tokenRes.json();
      if (!tokenRes.ok || !tokenData.access_token) throw Error('token');
      if(publishing){
        const result=await instagramPublishingAccess(tokenData.access_token).catch(()=> 'unavailable');
        if(result!=='approved')return new Response(null,{status:302,headers:{
          Location:new URL(resultUrl(result),url.origin).href,
          'Set-Cookie':'mc_social_state=; Path=/admin; HttpOnly; SameSite=Lax; Secure; Max-Age=0',
        }});
      }
      if(!publishing&&url.origin===LINK_GUARD_PREVIEW){
        const prior=await socialAccessToken(env,'instagram').then(t=>instagramPublishingAccess(t)).catch(()=> '');
        if(prior==='approved'&&await instagramPublishingAccess(tokenData.access_token).catch(()=> '')!=='approved')
          return Response.redirect(new URL(resultUrl('kept'),url.origin).href,302);
      }
      const meRes = await fetch(`https://graph.facebook.com/v27.0/me?fields=name&access_token=${encodeURIComponent(tokenData.access_token)}`, { signal: AbortSignal.timeout(10000) });
      const meData = await meRes.json().catch(() => ({}));
      await saveOAuthToken(env.TRAFFIC_DB, 'instagram', meData.name || 'Conta Meta conectada', tokenData.access_token, env);
      return new Response(null, {
        status: 302,
        headers: {
          Location: new URL(publishing?resultUrl('granted'):'/admin/conexoes?connected=instagram', url.origin).href,
          'Set-Cookie': 'mc_social_state=; Path=/admin; HttpOnly; Max-Age=0',
        },
      });
    } catch {
      return Response.redirect(new URL(publishing?resultUrl('not-granted'):'/admin/conexoes?error=oauth_exchange', url.origin).href, 302);
    }
  }

  return Response.json({
    metaConfigured,
    callbackUrl,
    connections: await listSocial(env.TRAFFIC_DB),
  });
}

export async function onRequestPost({ request, env }) {
  if (request.headers.get('Origin') !== new URL(request.url).origin ||
      request.headers.get('Content-Type') !== 'application/json') {
    return Response.json({ error: 'Origem ou formato inválido.' }, { status: 403 });
  }
  if (!env.TRAFFIC_DB) return Response.json({ error: 'Banco indisponível.' }, { status: 503 });
  const body = await request.json().catch(() => null);
  if (!body || typeof body.action !== 'string') return Response.json({ error: 'Ação inválida.' }, { status: 400 });

  if (['draft','agent_draft','save_inbox','scan_inbox'].includes(body.action)) return instagramInbox(env, body.action, body);

  if (body.action === 'save') {
    const ok = await saveSocialLink(env.TRAFFIC_DB, body.id, body.handle, body.url);
    if (!ok) return Response.json({ error: 'Confira o endereço (https://...).' }, { status: 400 });
  } else if (body.action === 'disconnect') {
    if (body.id === 'instagram') await disableInstagramAssist(env.TRAFFIC_DB);
    await disconnectSocial(env.TRAFFIC_DB, body.id);
  } else {
    return Response.json({ error: 'Ação desconhecida.' }, { status: 400 });
  }

  const url = new URL(request.url);
  return Response.json({
    metaConfigured: Boolean(env.META_APP_ID && env.META_APP_SECRET),
    callbackUrl: new URL('/admin/social-data?action=callback', url.origin).href,
    connections: await listSocial(env.TRAFFIC_DB),
  });
}
