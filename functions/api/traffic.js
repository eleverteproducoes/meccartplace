import { parseTraffic, previewQA } from '../../assets/traffic-source.js';
import { trafficProduct, writeTraffic } from '../../lib/traffic-source.js';
export async function onRequestPost({ request, env }) {
  if (!env.TRAFFIC_DB) return new Response(null, { status: 204 });
  const url = new URL(request.url);
  const length = Number(request.headers.get('Content-Length'));
  if (request.headers.get('Origin') !== url.origin
    || request.headers.get('Sec-Fetch-Site') !== 'same-origin'
    || !Number.isInteger(length) || length < 1 || length > 160) {
    return new Response(null, { status: 400 });
  }
  const raw = await request.text();
  if(new TextEncoder().encode(raw).length!==length)return new Response(null,{status:400});
  const data=parseTraffic(raw);
  if(!data)return new Response(null,{status:400});
  if(url.origin==='https://feature-control-theme.meccartplace.pages.dev'&&previewQA(data.utm))
    return new Response(null,{status:204});
  try{
   const event=data.event==='view'?'view':await trafficProduct(env.TRAFFIC_DB,data.event);
   if(!event)return new Response(null,{status:400});
   await writeTraffic(env.TRAFFIC_DB,event,data);
   return new Response(null,{status:204});
  }catch{return new Response(null,{status:503});}
}
