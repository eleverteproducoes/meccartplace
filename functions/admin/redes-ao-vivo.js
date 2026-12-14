import { LINK_GUARD_PREVIEW } from '../../lib/affiliate-link-guard.js';
import { brandSocialPosts } from '../../lib/instagram-inbox.js';
import { profileLink } from '../../assets/social-browser-model.js';
import { listSocial } from '../../lib/social-oauth.js';

const json=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store'}});
export function uploadsPlayer(id){
 return /^UC[A-Za-z0-9_-]{22}$/.test(id)?'https://www.youtube-nocookie.com/embed/videoseries?list=UU'+id.slice(2):'';
}
async function youtubePlayer(profile){
 const url=new URL(profile);
 const direct=url.pathname.match(/^\/channel\/(UC[A-Za-z0-9_-]{22})$/)?.[1];
 if(direct)return uploadsPlayer(direct);
 // Public channel identity only; no private APIs or account session.
 const r=await fetch('https://www.youtube.com'+url.pathname,{redirect:'manual',signal:AbortSignal.timeout(4000)});
 if(!r.ok||!r.headers.get('Content-Type')?.includes('text/html'))return '';
 let id='';
 const rewriter=new HTMLRewriter().on('meta[itemprop="channelId"]',{element(e){const v=e.getAttribute('content');if(/^UC[A-Za-z0-9_-]{22}$/.test(v||''))id=v;}});
 const transformed=rewriter.transform(r);
 const reader=transformed.body.getReader();
 let bytes=0;
 while(!id&&bytes<1400000){
  const {value,done}=await reader.read();if(done)break;bytes+=value.byteLength;
 }
 await reader.cancel().catch(()=>{});
 return uploadsPlayer(id);
}

async function whatsappProfile(profile){
 const channel=new URL(profile).pathname;
 const r=await fetch('https://www.whatsapp.com'+channel,{redirect:'manual',signal:AbortSignal.timeout(4000)});
 if(!r.ok||!r.headers.get('Content-Type')?.includes('text/html'))return null;
 const data={};
 const transformer=new HTMLRewriter()
  .on('meta[property="og:title"]',{element(e){data.name=(e.getAttribute('content')||'').slice(0,150);}})
  .on('meta[property="og:description"]',{element(e){data.description=(e.getAttribute('content')||'').slice(0,550);}});
 const reader=transformer.transform(r).body.getReader();
 let bytes=0;
 while((!data.name||!data.description)&&bytes<700000){
  const {value,done}=await reader.read();if(done)break;bytes+=value.byteLength;
 }
 await reader.cancel().catch(()=>{});
 return data.name?data:null;
}

export async function onRequestGet({request,env}){
 const u=new URL(request.url),key=u.searchParams.get('rede');
 if(u.origin!==LINK_GUARD_PREVIEW||!['instagram','facebook','youtube','whatsapp'].includes(key))return json({status:'missing'},404);
 try{
  if(key==='instagram'||key==='facebook')return json(await brandSocialPosts(env,key));
  const saved=(await listSocial(env.TRAFFIC_DB)).find(r=>r.id===key);
  const profile=profileLink(key,saved?.url);
  if(!profile)return json({status:'missing'});
  if(key==='whatsapp'){
   const details=await whatsappProfile(profile).catch(()=>null);
   return json({status:details?'ok':'unavailable',profile,...details});
  }
  const player=await youtubePlayer(profile).catch(()=>'');
  return json({status:player?'ok':'unavailable',player,profile});
 }catch(e){
  return json({status:e?.status===409?'missing':'unavailable'});
 }
}
