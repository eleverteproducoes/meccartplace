import { oauthRedirect, configured, exchange, saveOAuth, verifySeller, oauthSessionState, auditOAuth, oauthErrorCode } from '../../../lib/meli-oauth.js';
const clear='__Host-meli_oauth=; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=0';
function reply(text,status) { return new Response(text,{status,headers:{'Content-Type':'text/plain; charset=utf-8','Set-Cookie':clear,'Cache-Control':'no-store','Referrer-Policy':'no-referrer'}}); }
export async function onRequestGet({request,env}) {
  const url=new URL(request.url);
  const redirect = oauthRedirect(request, env);
  if(!redirect||!configured(env))return reply('Configuração OAuth indisponível.',503);
  const state=url.searchParams.get('state')||'', code=url.searchParams.get('code')||'';
  const cookie=(request.headers.get('Cookie')||'').match(/(?:^|;\s*)__Host-meli_oauth=([A-Za-z0-9_-]{43})(?:;|$)/)?.[1];
  if(!cookie||state!==cookie)return reply('Autorização inválida ou cancelada. Reinicie pelo painel.',400);
  const db=env.TRAFFIC_DB;
  try {
    const boundState=await oauthSessionState(request,state);
    if(!boundState)return reply('A sessão do painel mudou. Reinicie a conexão.',400);
    const pending=await db.prepare('DELETE FROM meli_oauth_pending WHERE state=? AND expires>? RETURNING verifier').bind(boundState,Date.now()).first();
    if(!pending)return reply('Autorização expirada ou já utilizada.',400);
    if (!code || code.length>2048 || url.searchParams.has('error')) {
      await auditOAuth(db,'authorize','cancelled').catch(()=>{});
      return reply('Autorização cancelada ou recusada. Reinicie pelo painel.',400);
    }
    const tokens=await exchange(env,{grant_type:'authorization_code',code,redirect_uri:redirect,code_verifier:pending.verifier});
    await verifySeller(env,tokens);
    await saveOAuth(env,tokens);
    await auditOAuth(db,'authorize','ok').catch(()=>{});
    return new Response(null,{status:303,headers:{Location:'/admin/infraestrutura','Set-Cookie':clear,'Cache-Control':'no-store','Referrer-Policy':'no-referrer'}});
  } catch (error) {
    const reason=oauthErrorCode(error);
    await auditOAuth(db,'authorize',reason).catch(()=>{});
    const messages={
      OAUTH_ACCOUNT_MISMATCH:'A conta autorizada difere da conta de teste configurada.',
      OAUTH_SCOPE_MISMATCH:'Revise as permissões read e offline_access da aplicação de teste.',
      OAUTH_INVALID_SCOPE:'Os escopos solicitados não estão habilitados na aplicação.',
      OAUTH_INVALID_GRANT:'A autorização expirou ou já foi utilizada. Confira também o Redirect URI.',
      OAUTH_INVALID_OPERATOR_USER_ID:'Autorize com a conta titular, que tem acesso administrativo.',
    };
    return reply(messages[reason] || 'Falha na autorização. Verifique a configuração e reinicie pelo painel.', messages[reason] ? 403 : 502);
  }
}
