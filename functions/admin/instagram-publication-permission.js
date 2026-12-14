import { instagramBrandCanPublish } from '../../lib/instagram-inbox.js';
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
  const allowed=await instagramBrandCanPublish(token);
  return reply(allowed?
   'A Meta confirmou a permissão e a conta @meccartplace. Ainda falta validar um formato com link clicável antes de habilitar o envio.':
   'A conexão atual não confirmou a permissão instagram_content_publish para @meccartplace.');
 }catch(error){return reply(error.message?.startsWith('A sessão da Meta')?error.message:'A Meta não confirmou a permissão de publicação agora. Nenhuma postagem foi enviada.');}
}
