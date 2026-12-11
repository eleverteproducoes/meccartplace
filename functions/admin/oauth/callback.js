import { oauthRedirect, configured, exchange, saveOAuth } from '../../../lib/meli-oauth.js';
const clear='__Host-meli_oauth=; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=0';
function reply(text,status) { return new Response(text,{status,headers:{'Content-Type':'text/plain; charset=utf-8','Set-Cookie':clear,'Cache-Control':'no-store','Referrer-Policy':'no-referrer'}}); }
export async function onRequestGet({request,env}) {
  const url=new URL(request.url);
  const redirect = oauthRedirect(request, env);
  if(!redirect||!configured(env))return reply('Configuração OAuth indisponível.',503);
  const state=url.searchParams.get('state')||'', code=url.searchParams.get('code')||'';
  const cookie=(request.headers.get('Cookie')||'').match(/(?:^|;\s*)__Host-meli_oauth=([A-Za-z0-9_-]{43})(?:;|$)/)?.[1];
  if(!cookie||state!==cookie||!code||code.length>2048)return reply('Autorização inválida ou cancelada. Reinicie pelo painel.',400);
  try {
    const pending=await env.TRAFFIC_DB.prepare('DELETE FROM meli_oauth_pending WHERE state=? AND expires>? RETURNING verifier').bind(state,Date.now()).first();
    if(!pending)return reply('Autorização expirada ou já utilizada.',400);
    const tokens=await exchange(env,{grant_type:'authorization_code',code,redirect_uri:redirect,code_verifier:pending.verifier});
    await saveOAuth(env,tokens);
    return new Response(null,{status:303,headers:{Location:'/admin/infraestrutura','Set-Cookie':clear,'Cache-Control':'no-store','Referrer-Policy':'no-referrer'}});
  } catch {return reply('Falha na troca de autorização. Verifique as credenciais e permissões e reinicie pelo painel.',502);}
}
