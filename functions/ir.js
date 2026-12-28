import { validTrafficRedirectOrigin, validRedirectInput, resolveWhatsappRedirect } from '../lib/traffic-redirect.js';
import { writeTraffic } from '../lib/traffic-source.js';
const headers={'Cache-Control':'no-store','X-Robots-Tag':'noindex, nofollow','Referrer-Policy':'no-referrer','Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'"};
const reply=(body,status=200,extra={})=>new Response(body,{status,headers:{...headers,...extra}});
const validKeys=['kind','id','version','src','proof'];
function input(url){
 const q=url.searchParams;
 if([...q.keys()].some(k=>!validKeys.includes(k))||validKeys.some(k=>q.getAll(k).length!==1)||q.get('src')!=='whatsapp')return null;
 const values=Object.fromEntries(q);
 return validRedirectInput(values.kind,values.id,values.version)&&/^[a-f0-9]{64}$/.test(values.proof)?values:null;
}
const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('"','&quot;').replaceAll('<','&lt;').replaceAll('>','&gt;');
function landing(url){
 return reply('<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Conferir oferta | MECCARTPLACE</title><style>body{font:16px system-ui;max-width:480px;margin:12vh auto;padding:24px;background:#10131a;color:#fff}button{font:inherit;padding:14px 22px;border:0;border-radius:10px;background:#e2c278;color:#111;font-weight:700}</style><h1>Conferir oferta</h1><p>Você será encaminhado para o anúncio conferido. Preço e disponibilidade podem mudar. Podemos receber comissão.</p><form method="post" action="'+esc(url.pathname+url.search)+'"><button type="submit">Ver oferta ↗</button></form></html>',200,{'Content-Type':'text/html; charset=utf-8'});
}
function userNavigation(request){
 const h=request.headers;
 return h.get('Sec-Fetch-Mode')==='navigate'&&h.get('Sec-Fetch-Dest')==='document'&&h.get('Sec-Fetch-User')==='?1'&&!/prefetch|prerender/i.test((h.get('Purpose')||'')+' '+(h.get('Sec-Purpose')||''));
}
export async function handleRedirect({request,env},{resolve=resolveWhatsappRedirect,write=writeTraffic}={}){
 const url=new URL(request.url);
 if(!validTrafficRedirectOrigin(url.origin))return reply('Indisponível.',404);
 if(request.method==='HEAD')return reply(null,200);
 const id=input(url);
 if(!id)return reply('Link inválido.',400);
 if(request.method==='GET'&&!userNavigation(request))return landing(url); // link previews never record a click
 if(request.method==='POST'){
  if(request.headers.get('Origin')!==url.origin||
    !/^application\/x-www-form-urlencoded(?:\s*;|$)/i.test(request.headers.get('Content-Type')||''))return reply('Origem inválida.',403);
 }else if(request.method!=='GET')return reply('Método inválido.',405);
 if(!env.TRAFFIC_DB)return reply('Oferta temporariamente indisponível.',503);
 let packet;
 try{packet=await resolve(env.TRAFFIC_DB,id,{origin:url.origin});}catch{return reply('Oferta temporariamente indisponível.',503);}
 if(!packet)return reply('A oferta ou a versão mudou. Confira a vitrine antes de comprar.',409);
 // If attribution storage is unavailable, a still-verified sale link must continue to work.
 try{await write(env.TRAFFIC_DB,packet.productId,{src:'whatsapp',campaign:packet.campaignId});}catch{}
 return reply(null,303,{Location:packet.url});
}
export const onRequestGet=handleRedirect;
export const onRequestPost=handleRedirect;
export const onRequestHead=handleRedirect;
