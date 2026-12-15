import { packageMedia } from '../../../../lib/campaign-packages.js';
import { packageAdmin } from '../../../../lib/campaign-package-http.js';
export const onRequestGet=context=>packageAdmin(context,async(env,id,_body,deps)=>{
 const url=new URL(context.request.url),release=url.searchParams.get('download')==='1';
 const {response,kind,type}=await packageMedia(env,id,url.searchParams.get('kind'),{...deps,
  range:context.request.headers.get('Range')||'',release});
 if(!release||!response.ok)return response;
 const headers=new Headers(response.headers);
 headers.set('Content-Disposition','attachment; filename="'+id+'-'+kind+(type==='image/png'?'.png':type==='image/jpeg'?'.jpg':'.mp4')+'"');
 return new Response(response.body,{status:response.status,headers});
},{raw:true,storage:true});
