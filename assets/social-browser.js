import {channels,selectedChannel,profileLink,instagramPost} from './social-browser-model.js';
import {storyBlob} from './social-creative.js';
import {drawDirectionFrame} from './maya-direction-render.js';
import {reviewKey} from './editorial-paths.js';

const $=id=>document.getElementById('sb-'+id);
const root=document.getElementById('social-browser');
const tabs=root.querySelector('.sb-tabs');
const make=(tag,txt,cls)=>{const n=document.createElement(tag);n.textContent=txt;if(cls)n.className=cls;return n;};
const route=new URL(location.href);
const getChannel=()=>selectedChannel(new URL(location.href).searchParams.get('rede'));
const pageUrl=key=>{const url=new URL(route);url.searchParams.set('rede',key);return url.pathname+url.search;};
let active=getChannel();
const review=reviewKey(route.searchParams.get('revisao'));
const version=route.searchParams.get('versao')||'';
const pilot=!review&&route.searchParams.get('piloto')==='maya';
const fromPanel=Boolean(review||pilot);
let view=route.searchParams.get('visao')==='no-ar'?'live':'draft';
let rows=null,status='loading',history=[''+active],cursor=0,clip=null,blob='',material=null,storyUrl='',storyPending=false;
const live={};
function showView(next,write=true){
 view=next;
 if(write){
  if(next==='live')route.searchParams.set('visao','no-ar');else route.searchParams.delete('visao');
  window.history.replaceState({sb:cursor},'',pageUrl(active));
  for(const a of tabs.children)a.href=pageUrl(a.dataset.network);
 }
 $('draft').hidden=next==='live';$('published').hidden=next!=='live';
 $('draft-view').setAttribute('aria-pressed',String(next==='draft'));
 $('live-view').setAttribute('aria-pressed',String(next==='live'));
 render(active);
}
$('draft-view').onclick=()=>showView('draft');
$('live-view').onclick=()=>showView('live');
const formatByChannel=pilot?{instagram:'reel'}:{};
for(const [key,network] of Object.entries(channels)){
 const a=make('a','', 'sb-tab');
 a.href=pageUrl(key);a.dataset.network=key;
 const mark=make('span',network.mark,'sb-mark');mark.setAttribute('aria-hidden','true');
 a.append(mark,make('span',network.name));
 a.addEventListener('click',e=>{
  if(e.ctrlKey||e.metaKey||e.shiftKey||e.altKey||e.button!==0)return;
  e.preventDefault();
  if(key===active)return;
  history.splice(cursor+1,Infinity,key);cursor=history.length-1;
  window.history.pushState({sb:cursor},'',a.href);render(key);
 });
 tabs.append(a);
}
window.history.replaceState({sb:cursor},'',pageUrl(active));
window.addEventListener('popstate',e=>{
 if(Number.isInteger(e.state?.sb))cursor=e.state.sb;
 const url=new URL(location.href);
 if(url.searchParams.get('visao')==='no-ar')route.searchParams.set('visao','no-ar');else route.searchParams.delete('visao');
 active=getChannel();showView(url.searchParams.get('visao')==='no-ar'?'live':'draft',false);
 for(const a of tabs.children)a.href=pageUrl(a.dataset.network);
});
$('back').onclick=()=>{if(cursor>0)window.history.back();};
$('next').onclick=()=>{if(cursor<history.length-1)window.history.forward();};
$('caption').addEventListener('input',renderCaption);
$('device').onchange=()=>{$('device-view').dataset.device=$('device').value;};
$('format').onchange=()=>{formatByChannel[active]=$('format').value;renderFormat();};
$('file').onchange=()=>{
 const f=$('file').files[0];
 if(!f)return;
 const types=/^(image\/(jpeg|png|webp|gif)|video\/(mp4|webm|quicktime))$/;
 if(!types.test(f.type)||f.size>60*1024*1024){$('file-status').textContent='Escolha uma imagem ou um vídeo de até 60 MB.';return;}
 if(blob)URL.revokeObjectURL(blob);
 blob=URL.createObjectURL(f);clip={url:blob,video:f.type.startsWith('video/')};
 $('file-status').textContent='Arquivo local: '+f.name;
 renderMedia();
};
$('example').onclick=()=>{
 if(blob)URL.revokeObjectURL(blob);
 blob='';$('file').value='';clip={url:'/assets/instagram-card-v1.jpg',video:false};
 $('file-status').textContent='Exemplo visual da marca, sem oferta vinculada.';
 $('caption').value='Exemplo de legenda · Compare o que muda de verdade antes de escolher. Em peças com link de afiliado, mostramos o aviso de comissão.';
 renderCaption();renderMedia();
};
$('clear').onclick=()=>{
 if(blob)URL.revokeObjectURL(blob);
 blob='';clip=null;$('caption').value='';$('file').value='';$('file-status').textContent='';
 renderCaption();renderMedia();
};
$('refresh').onclick=()=>loadLive(active);
function renderCaption(){
 $('preview-caption').textContent=$('caption').value.trim()||'A legenda de teste aparece aqui.';
 $('clear').hidden=!clip&&!$('caption').value;
}
function renderMedia(){
 const holder=$('media');holder.replaceChildren();
 $('placeholder').hidden=Boolean(clip);
 if(clip){
  const n=document.createElement(clip.video?'video':'img');
  n.src=clip.url;
  if(clip.video){n.controls=true;n.playsInline=true;n.preload='metadata';}
  else n.alt='Mídia adicionada à prévia';
  n.onerror=()=>{$('file-status').textContent='O navegador não conseguiu abrir este arquivo. Tente outro formato.';};
  holder.append(n);
 }
 $('clear').hidden=!clip&&!$('caption').value;
}
function renderFormat(){
 const n=channels[active],f=n.formats.find(x=>x[0]===$('format').value)||n.formats[0];
 $('card').dataset.shape=f[2];$('footprint').textContent=n.foot;
 if(fromPanel)renderReview(f[0]);
 $('overlay').textContent=f[0]==='story'||f[0]==='status'?'▰  ▰  ▰':'';
}
function render(key){
 active=key;
 const n=channels[key],row=rows?.find(x=>x.id===key);
 root.dataset.network=key;
 const saved=profileLink(key,row?.url);
 const linked=profileLink(key,live[key]?.profile)||saved;
 $('external').hidden=!linked;
 if(linked)$('external').href=linked;else $('external').removeAttribute('href');
 $('address').textContent=linked?linked.replace(/^https:\/\//,''):n.host+' / '+(status==='loading'?'consultando canal':'sem perfil confirmado no painel');
 for(const a of tabs.children){
  if(a.dataset.network===key)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current');
 }
 $('back').disabled=cursor<=0;$('next').disabled=cursor>=history.length-1;
 $('network').textContent=n.name+' · Prévia';$('profile').textContent=row?.handle?.trim()||'MECCARTPLACE';
 const fmt=$('format');fmt.replaceChildren(...n.formats.map(([id,label])=>new Option(label,id)));
 fmt.value=formatByChannel[key]||n.formats[0][0];renderFormat();
 if(!fromPanel)$('mode').textContent=linked?'Perfil disponível em nova aba · A peça abaixo é uma simulação.':'Moldura de simulação · Nenhum perfil foi confirmado aqui.';
 $('campaign').hidden=key!=='instagram';
 renderLive();
 if(view==='live'&&status==='ok'&&!live[key]&&['instagram','facebook','youtube','whatsapp'].includes(key))loadLive(key);
}
async function get(path){
 const r=await fetch(path,{cache:'no-store',headers:{Accept:'application/json'}});
 if(!r.ok)throw Error('Dados sociais indisponíveis');
 return r.json();
}
async function loadLive(key){
 if(live[key]?.status==='loading')return;
 live[key]={...live[key],status:'loading'};renderLive();
 try{live[key]=await get('/admin/redes-ao-vivo?rede='+key);}
 catch{live[key]={status:'unavailable'};}
 render(active);
}
function renderLive(){
 const message=$('live'),list=$('live-items'),embed=$('live-embed');
 if(view!=='live'){embed.replaceChildren();delete embed.dataset.key;list.replaceChildren();return;}
 const key=active,row=rows?.find(x=>x.id===key),profile=profileLink(key,row?.url),info=live[key]||{};
 list.replaceChildren();
 $('refresh').hidden=!['instagram','facebook','youtube','whatsapp'].includes(key);
 $('refresh').disabled=info.status==='loading';
 let frame='',description='';
 if(key==='tiktok'&&profile){frame='/admin/social-profile-embed';description='Cartão oficial do perfil público. Se não carregar, abra o perfil na rede.';}
 if(key==='youtube'&&/^https:\/\/www\.youtube-nocookie\.com\/embed\/videoseries\?list=UU[a-zA-Z0-9_-]{22}$/.test(info.player||'')){
  frame=info.player;description='Player oficial de vídeos publicados no canal.';
 }
 if(frame){
  if(embed.dataset.key!==frame){
   const f=document.createElement('iframe');f.src=frame;f.title='Perfil público · '+channels[key].name;
   f.loading='lazy';
   if(key==='tiktok')f.setAttribute('sandbox','allow-scripts allow-popups allow-popups-to-escape-sandbox');
   else{f.allowFullscreen=true;f.referrerPolicy='strict-origin-when-cross-origin';}
   embed.replaceChildren(f);embed.dataset.key=frame;
  }
  message.textContent=description;return;
 }
 embed.replaceChildren();delete embed.dataset.key;
 if(key==='whatsapp'){
  message.textContent=profile?'As atualizações do canal abrem no WhatsApp. Use “Abrir perfil”.':status==='loading'?'Consultando canais salvos…':'Cadastre o link oficial do canal de WhatsApp em Redes e conexões.';
  if(info.status==='ok'&&info.name){
   const card=make('li','');card.append(make('strong',info.name),make('small','Perfil público do canal'),make('p',info.description||''));list.append(card);
  }
  return;
 }
 if(key==='tiktok'){message.textContent=status==='loading'?'Consultando o perfil salvo…':'Cadastre o perfil público do TikTok em Redes e conexões.';return;}
 if(key==='youtube'){
  message.textContent=info.status==='loading'?'Consultando o canal do YouTube…':info.status==='missing'?'Cadastre o canal do YouTube em Redes e conexões.':'Não foi possível carregar o player. Confira o perfil salvo ou use o endereço do canal com ID UC.';
  return;
 }
 message.textContent=info.status==='loading'?'Consultando a conta autorizada…':info.status==='ok'?
  (info.posts?.length?'Publicações da conta autorizada: '+info.name+'.':'A conta não retornou publicações para exibir.'):
  info.status==='missing'?'Nenhuma conta da marca foi encontrada nesta conexão Meta.':'Não foi possível consultar a Meta agora. Confira as permissões em Redes e conexões.';
 if(info.status!=='ok')return;
 for(const item of info.posts||[]){
  const li=make('li','');
  const title=make('strong',({REELS:'Reel',VIDEO:'Vídeo',IMAGE:'Foto',CAROUSEL_ALBUM:'Carrossel'})[item.type]||'Publicação');
  const parsed=new Date(item.date),date=Number.isFinite(parsed.getTime())?new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Sao_Paulo'}).format(parsed):'';
  const url=key==='instagram'?instagramPost(item.url):item.url;
  if(!url)continue;
  if(item.video){const v=document.createElement('video');v.src=item.video;if(item.photo)v.poster=item.photo;v.controls=true;v.playsInline=true;v.preload='none';li.append(v);}
  else if(item.photo){const img=document.createElement('img');img.src=item.photo;img.alt='Mídia da publicação';img.loading='lazy';img.referrerPolicy='no-referrer';li.append(img);}
  const a=make('a','Abrir publicação na rede ↗');a.href=url;a.target='_blank';a.rel='noopener noreferrer';
  li.append(title,make('small',date),make('p',String(item.caption||'Sem legenda').slice(0,4000)),a);list.append(li);
 }
}
function renderReview(format){
 const holder=$('media'),status=$('review-status'),details=$('checks'),affiliate=$('affiliate');
 const token=active+'|'+format+'|'+(material?.version||material?.state||'loading');
 holder.replaceChildren();$('placeholder').hidden=false;affiliate.hidden=true;details.textContent='';
 $('mode').textContent='Prévia da versão solicitada · nada é publicado por aqui.';
 $('preview-caption').textContent='';
 $('review-title').textContent=material?.title||'Material da Sala de Publicação';
 const placeholder=$('placeholder').querySelector('small');
 const variant=material?.formats?.[active]?.[format];
 status.textContent=({changed:'A versão mudou. Abra o material atual na Sala de Publicação.',
   closed:'Esta versão foi encerrada e não pode ser divulgada.',
   pilot_waiting:'Escolha uma direção no Estúdio para abrir o Reel de teste.',
   missing:'Material não localizado. Nenhuma outra versão foi aberta.',
   unavailable:'Não foi possível conferir a versão agora.', current:variant?'Versão vinculada à sua revisão.':'Versão ainda não preparada para este formato.'})[material?.state]||'Carregando a versão exata…';
 placeholder.textContent=status.textContent;
 if(!variant)return;
 $('preview-caption').textContent=variant.caption;
 if(material.affiliate){affiliate.hidden=false;$('affiliate-text').textContent=material.affiliate;}
 const checks=[];
 if(variant.kind==='pilot')checks.push('Reel de teste, sem áudio ou link de oferta. Não é a versão liberada para publicação.');
 else if(!material.affiliate)checks.push('Link afiliado ainda não confirmado para esta versão.');
 if(material.photoPending)checks.push('Foto precisa de nova conferência e não foi exibida.');
 if(variant.caption.length>2200)checks.push('A legenda ultrapassa 2.200 caracteres.');
 else if(variant.caption.length>125&&format==='feed')checks.push('Confira o gancho no início: a legenda pode aparecer recolhida no Feed.');
 if(variant.kind==='script')checks.push('Roteiro do Reel. Não há vídeo final salvo para este material.');
 if(format==='story')checks.push('Na publicação, o adesivo de link precisa ser adicionado no Instagram.');
 details.textContent=checks.join(' ');
 $('placeholder').hidden=true;
 function addPicture(url){
  const img=document.createElement('img');img.src=url;img.alt='Arte vinculada ao material';
  img.onerror=()=>{holder.replaceChildren();placeholder.textContent='A mídia não carregou. Confira na Sala de Publicação.';$('placeholder').hidden=false;};
  holder.append(img);
 }
 if(variant.kind==='pilot'){
  const canvas=document.createElement('canvas');canvas.width=1080;canvas.height=1920;
  canvas.setAttribute('aria-label','Prévia animada da direção escolhida pela Maya');
  const ctx=canvas.getContext('2d');drawDirectionFrame(ctx,variant.direction,0,true);
  const play=make('button','Reproduzir Reel de teste','btn btn-outline-light');play.type='button';
  const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
  let step=0,playing=false; if(reduced)play.textContent='Avançar cena';
  play.onclick=()=>{
   if(reduced){step=(step+1)%3;drawDirectionFrame(ctx,variant.direction,[0,3,9][step],true);return;}
   if(playing){playing=false;play.textContent='Reproduzir Reel de teste';return;}
   playing=true;play.textContent='Pausar prévia';
   const start=performance.now();
   function frame(now){
    if(!playing||!canvas.isConnected||view!=='draft')return;
    const at=Math.min(15,(now-start)/1000);drawDirectionFrame(ctx,variant.direction,at,false);
    if(at<15)requestAnimationFrame(frame);else{playing=false;play.textContent='Reproduzir Reel de teste';}
   }
   requestAnimationFrame(frame);
  };
  const art=make('div','','sb-pilot');art.append(canvas,play);holder.append(art);
 }else if(variant.kind==='story'){
  if(storyUrl){addPicture(storyUrl);return;}
  $('placeholder').hidden=false;placeholder.textContent='Montando o Story da versão…';
  if(!storyPending){
   storyPending=true;
   storyBlob({...variant,imagePath:variant.photo}).then(blob=>{
    storyUrl=URL.createObjectURL(blob);
    if((active+'|'+$('format').value+'|'+material?.version)===token)renderReview(format);
   }).catch(()=>{if($('format').value===format)placeholder.textContent='A arte do Story não carregou nesta aba.';})
    .finally(()=>{storyPending=false;});
  }
 }else{
  const art=make('div','','sb-material-art');
  art.append(make('small','MECCARTPLACE · '+(variant.kind==='script'?'ROTEIRO':'ARTE EDITORIAL')));
  if(variant.kind==='script'){
   const list=make('ol','');
   for(const scene of variant.scenes){const li=make('li','');li.append(make('strong',scene.time+' · '+scene.text),make('p',scene.visual));list.append(li);}
   art.append(list);
  }else if(variant.photo){
   const img=document.createElement('img');img.src=variant.photo;img.alt=variant.name;art.append(img,make('strong',variant.name));
  }else art.append(make('strong',variant.name),make('small','Publicidade · Podemos receber comissão'));
  holder.append(art);
 }
}

$('review-card').hidden=!fromPanel;$('local-card').hidden=fromPanel;
showView(view,false);
get('/admin/social-data').then(data=>{rows=Array.isArray(data.connections)?data.connections:[];status='ok';render(active);})
 .catch(()=>{status='error';render(active);});
if(review){
 const query=new URLSearchParams({revisao:review,...(version?{versao:version}:{})});
 fetch('/admin/social-review-preview?'+query,{cache:'no-store',headers:{Accept:'application/json'}})
  .then(r=>r.json()).then(data=>{material=data;render(active);})
  .catch(()=>{material={state:'unavailable'};render(active);});
}

if(pilot)get('/admin/maya-direction').then(data=>{
 const latest=data.reviews?.[0],direction=latest?.decision==='chosen'&&data.pilot?.directions?.find(d=>d.id===latest.direction);
 material=direction?{state:'current',title:data.pilot.name+' · '+direction.title,formats:{instagram:{reel:{kind:'pilot',caption:direction.caption,direction}}}}:{state:'pilot_waiting'};
 render(active);
}).catch(()=>{material={state:'unavailable'};render(active);});
