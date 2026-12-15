import { LINK_GUARD_PREVIEW } from '../../lib/affiliate-link-guard.js';
import { profileLink } from '../../assets/social-browser-model.js';
import { listSocial } from '../../lib/social-oauth.js';

export async function onRequestGet({request,env}){
 if(new URL(request.url).origin!==LINK_GUARD_PREVIEW)return new Response(null,{status:404});
 const data=await listSocial(env.TRAFFIC_DB);
 const url=profileLink('tiktok',data.find(r=>r.id==='tiktok')?.url);
 if(!url)return new Response(null,{status:404});
 const id=new URL(url).pathname.slice(2);
 if(!/^[a-z0-9_.-]{1,40}$/i.test(id))return new Response(null,{status:404});
 const profile='https://www.tiktok.com/@'+id;
 return new Response(`<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Perfil público TikTok</title><style>body{margin:0;padding:5px;font:14px system-ui}blockquote{margin:0;max-width:720px;min-width:288px}</style><blockquote class="tiktok-embed" cite="${profile}" data-unique-id="${id}" data-embed-type="creator" data-embed-from="oembed"><section><a href="${profile}" target="_blank" rel="noopener noreferrer">@${id} no TikTok</a></section></blockquote><script async src="https://www.tiktok.com/embed.js"></script></html>`,{headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'}});
}
