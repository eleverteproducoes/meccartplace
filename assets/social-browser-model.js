export const channels={
 instagram:{name:'Instagram',mark:'IG',host:'instagram.com',color:'#a1295b',formats:[['feed','Feed','square'],['reel','Reel','vertical'],['story','Story','vertical']],foot:'♡   Comentar   Compartilhar'},
 facebook:{name:'Facebook',mark:'f',host:'facebook.com',color:'#1461ae',formats:[['post','Publicação','square'],['reel','Reel','vertical']],foot:'Curtir   ·   Comentar   ·   Compartilhar'},
 tiktok:{name:'TikTok',mark:'♪',host:'tiktok.com',color:'#192335',formats:[['short','Vídeo vertical','vertical']],foot:'Para você   ·   Seguindo'},
 youtube:{name:'YouTube',mark:'▶',host:'youtube.com',color:'#b62932',formats:[['short','Short','vertical'],['video','Vídeo','horizontal']],foot:'Curtir   ·   Compartilhar'},
 whatsapp:{name:'WhatsApp',mark:'WA',host:'whatsapp.com',color:'#167353',formats:[['channel','Canal','square'],['status','Status','vertical']],foot:'Atualizações   ·   Canal'},
};
export function selectedChannel(key){return Object.hasOwn(channels,key)?key:'instagram';}
export function profileLink(key,raw){
 const network=channels[selectedChannel(key)];
 if(!raw)return '';
 try{
  const u=new URL(raw);
  if(u.protocol!=='https:'||u.port||u.username||u.password||![network.host,'www.'+network.host].includes(u.hostname))return '';
  const p=u.pathname.replace(/\/$/,'');
  const handle='[A-Za-z0-9_.-]+';
  const ok={
   instagram:new RegExp('^/'+handle+'$').test(p)&&!/^\/(p|reel|accounts|explore|direct|stories)$/i.test(p),
   facebook:(new RegExp('^/'+handle+'$').test(p)&&!/^\/(login|help|reel|watch|share|l.php)$/i.test(p))||(p==='/profile.php'&&/^\d+$/.test(u.searchParams.get('id')||'')),
   tiktok:new RegExp('^/@'+handle+'$').test(p),
   youtube:new RegExp('^/(?:@'+handle+'|(?:c|channel|user)/'+handle+')$').test(p),
   whatsapp:/^\/channel\/[A-Za-z0-9]+$/.test(p),
  };
  if(!ok[key])return '';
  return u.origin+p+(p==='/profile.php'?'?id='+u.searchParams.get('id'):'');
 }catch{return '';}
}
export function instagramPost(raw){
 try{
  const u=new URL(raw);
  return ['https://www.instagram.com','https://instagram.com'].includes(u.origin)&&!u.username&&!u.password&&/^\/(p|reel|tv)\/[a-z0-9_-]+\/?$/i.test(u.pathname)?u.origin+u.pathname:'';
 }catch{return '';}
}

export function facebookPost(raw){
 const u=URL.parse(typeof raw==='string'?raw:'');
 if(!u||!['https://www.facebook.com','https://facebook.com'].includes(u.origin)||u.username||u.password)return '';
 if(/\/(posts|reel|videos|photos)\/[a-zA-Z0-9_.-]+/.test(u.pathname))return u.origin+u.pathname;
 if(['/permalink.php','/story.php'].includes(u.pathname)&&/^[A-Za-z0-9]+$/.test(u.searchParams.get('story_fbid')||'')&&/^\d+$/.test(u.searchParams.get('id')||''))
  return u.origin+u.pathname+'?'+new URLSearchParams({story_fbid:u.searchParams.get('story_fbid'),id:u.searchParams.get('id')});
 return '';
}
