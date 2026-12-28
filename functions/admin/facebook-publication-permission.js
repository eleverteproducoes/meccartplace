import { LINK_GUARD_PREVIEW } from '../../lib/affiliate-link-guard.js';
import { facebookPermission } from '../../lib/instagram-inbox.js';
export async function onRequestGet({request}){
 if(new URL(request.url).origin!==LINK_GUARD_PREVIEW)return new Response(null,{status:404});
 const {state}=await facebookPermission();
 return Response.json({state,message:'Publicação direta pelo app desativada. Use a Meta Business Suite manualmente.'},{headers:{'Cache-Control':'no-store'}});
}
