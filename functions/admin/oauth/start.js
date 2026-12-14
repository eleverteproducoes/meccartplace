import { oauthRedirect, configured, initOAuth, random, b64, oauthSessionState, requestedScopes } from '../../../lib/meli-oauth.js';
export async function onRequestGet({request,env}) {
  const redirect = oauthRedirect(request, env);
  if(!redirect) return new Response('OAuth não habilitado neste endereço.',{status:400});
  const site=request.headers.get('Sec-Fetch-Site');
  if(site && !['same-origin','none'].includes(site))return new Response('Abra a conexão pelo painel.',{status:403});
  if(!configured(env))return new Response('Configure as credenciais OAuth e a chave de criptografia no Pages.',{status:503});
  try {
    await initOAuth(env.TRAFFIC_DB);
    const state=random(), verifier=random();
    const boundState=await oauthSessionState(request,state);
    if (!boundState) return new Response('Entre no painel pelo navegador antes de conectar.', {status:403});
    const challenge=b64(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(verifier))));
    await env.TRAFFIC_DB.batch([
      env.TRAFFIC_DB.prepare('DELETE FROM meli_oauth_pending WHERE expires<?').bind(Date.now()),
      env.TRAFFIC_DB.prepare('INSERT INTO meli_oauth_pending(state,verifier,expires) VALUES(?,?,?)').bind(boundState,verifier,Date.now()+600000)
    ]);
    const url=new URL('https://auth.mercadolivre.com.br/authorization');
    url.search=new URLSearchParams({response_type:'code',client_id:env.MELI_CLIENT_ID,redirect_uri:redirect,state,scope:requestedScopes,code_challenge:challenge,code_challenge_method:'S256'});
    return new Response(null,{status:302,headers:{Location:url.href,'Set-Cookie':'__Host-meli_oauth='+state+'; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=600','Cache-Control':'no-store'}});
  } catch { return new Response('Não foi possível iniciar a autorização.',{status:503}); }
}
