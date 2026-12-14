import { LINK_GUARD_PREVIEW } from '../../lib/affiliate-link-guard.js';
import { socialAccessToken } from '../../lib/social-oauth.js';

const reply=message=>Response.json({message},{headers:{'Cache-Control':'no-store'}});

export async function onRequestGet({request,env}){
 if(new URL(request.url).origin!==LINK_GUARD_PREVIEW)return new Response(null,{status:404});
 try{
  const token=await socialAccessToken(env,'instagram');
  if(!token)return reply('O Preview não tem uma conta do Instagram conectada para publicar.');
  // This site uses Facebook Login. Do not guess scopes for a different token type.
  if(token.startsWith('IG'))return reply('A conexão usa Login do Instagram; a permissão de publicação ainda não foi validada.');
  const options={headers:{Authorization:'Bearer '+token,Accept:'application/json'},redirect:'error',signal:AbortSignal.timeout(6000)};
  const response=await fetch('https://graph.facebook.com/v27.0/me/permissions',options);
  if(!response.ok)return reply('A Meta não confirmou as permissões da conta atual. Confira a conexão em Redes e Mídias.');
  const {data}=await response.json();
  const allowed=Array.isArray(data)&&data.some(p=>p.permission==='instagram_content_publish'&&p.status==='granted');
  return reply(allowed?
   'Permissão de publicação concedida ao login. Ainda falta vincular a conta da marca e validar o formato antes de ativar envios.':
   'A conexão atual não tem a permissão de publicação do Instagram (instagram_content_publish).');
 }catch{return reply('Não foi possível verificar a permissão de publicação agora. Nenhuma postagem foi enviada.');}
}
