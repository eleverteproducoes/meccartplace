import { LINK_GUARD_PREVIEW } from '../../lib/affiliate-link-guard.js';
import { facebookPermission } from '../../lib/instagram-inbox.js';
const messages={
 disconnected:'O Facebook ainda não tem autorização de publicação no Preview.',
 approved:'A Meta verificou a permissão de publicar na Página da marca.',
 'missing-scope':'A Meta não retornou pages_manage_posts ou uma permissão necessária para localizar a Página.',
 'missing-profile':'A Meta não retornou uma única Página vinculada a @meccartplace.',
 'no-task':'Esta conta não tem tarefa de criar conteúdo na Página vinculada.',
 unavailable:'A Meta não confirmou o acesso. Confira a conexão e tente novamente.',
};
export async function onRequestGet({request,env}){
 if(new URL(request.url).origin!==LINK_GUARD_PREVIEW)return new Response(null,{status:404});
 const {state,page}=await facebookPermission(env).catch(()=>({state:'unavailable'}));
 return Response.json({state,message:messages[state]+(page?' Página: '+page+'.':'')},{headers:{'Cache-Control':'no-store'}});
}
