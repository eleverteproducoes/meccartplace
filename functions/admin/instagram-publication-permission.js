import { instagramPublishingAccess } from '../../lib/instagram-inbox.js';
import { LINK_GUARD_PREVIEW } from '../../lib/affiliate-link-guard.js';
import { socialAccessToken } from '../../lib/social-oauth.js';

export const instagramAccessMessages=Object.freeze({
 'approved':'A Meta confirmou a permissão e a conta @meccartplace. O Feed exige seu clique explícito na prévia final e um destino conferido.',
 'missing-scope':'A Meta não incluiu a permissão de publicar (instagram_content_publish) na conexão atual. Confira o acesso do aplicativo MECCARTPLACE Social no painel da Meta.',
 'declined':'A Meta registrou a permissão de publicar como recusada. O acesso de leitura continua separado.',
 'expired-scope':'A permissão de publicar expirou. Reconecte @meccartplace no Preview.',
 'missing-profile':'A Meta concedeu a permissão de publicar, mas não retornou @meccartplace entre as Páginas autorizadas. Selecione a Página vinculada ao perfil da marca.',
 'disconnected':'O Preview não tem uma conta do Instagram conectada.',
 'instagram-login':'A conta usa Login do Instagram. Esta verificação está configurada para Login do Facebook.',
 'unavailable':'A Meta não retornou uma lista de permissões que o painel pudesse verificar.',
 'session-expired':'A sessão da Meta expirou ou foi revogada. Reconecte a conta.',
 'access-error':'A Meta recusou a consulta de permissões para esta conexão.',
});
const reply=state=>Response.json({state,message:instagramAccessMessages[state]},{headers:{'Cache-Control':'no-store'}});

export async function onRequestGet({request,env}){
 if(new URL(request.url).origin!==LINK_GUARD_PREVIEW)return new Response(null,{status:404});
 try{return reply(await instagramPublishingAccess(await socialAccessToken(env,'instagram')));}
 catch(error){return reply(error.status===409?'session-expired':error.status===403?'access-error':'unavailable');}
}
