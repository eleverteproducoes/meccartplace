import {channels,selectedChannel,profileLink,instagramPost} from './social-browser-model.js';

const $=id=>document.getElementById('sb-'+id);
const root=document.getElementById('social-browser');
const tabs=root.querySelector('.sb-tabs');
const make=(tag,txt,cls)=>{const n=document.createElement(tag);n.textContent=txt;if(cls)n.className=cls;return n;};
const route=new URL(location.href);
const getChannel=()=>selectedChannel(new URL(location.href).searchParams.get('rede'));
const pageUrl=key=>{const url=new URL(route);url.searchParams.set('rede',key);return url.pathname+url.search;};
let active=getChannel();
let rows=null,status='loading',live={phase:'idle'},history=[''+active],cursor=0,clip=null,blob='';
const formatByChannel={};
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
window.addEventListener('popstate',e=>{if(Number.isInteger(e.state?.sb))cursor=e.state.sb;render(getChannel());});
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
$('refresh').onclick=()=>loadLive(true);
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
 $('overlay').textContent=f[0]==='story'||f[0]==='status'?'▰  ▰  ▰':'';
}
function render(key){
 active=key;
 const n=channels[key],row=rows?.find(x=>x.id===key);
 root.dataset.network=key;
 const saved=profileLink(key,row?.url);
 const linked=saved||(key==='instagram'&&live.phase==='complete'?'https://www.instagram.com/meccartplace/':'');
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
 $('mode').textContent=linked?'Perfil disponível em nova aba · A peça abaixo é uma simulação.':'Moldura de simulação · Nenhum perfil foi confirmado aqui.';
 $('campaign').hidden=key!=='instagram';
 renderLive();
 if(key==='instagram'&&status==='ok'&&row?.has_token&&live.phase==='idle')loadLive();
}
async function get(action=''){
 const r=await fetch('/admin/social-data'+(action?'?'+action:''),{cache:'no-store',headers:{Accept:'application/json'}});
 if(!r.ok)throw Error('Social data unavailable');
 return r.json();
}
async function loadLive(){
 if(live.phase==='loading')return;
 live={phase:'loading'};renderLive();
 try{
  const a=await get('action=accounts');
  const account=a.accounts?.find(x=>String(x.name).trim().toLowerCase()==='@meccartplace');
  if(!account||!/^\d{5,32}$/.test(String(account.id))){live={phase:'missing'};render(active);return;}
  const p=await get(new URLSearchParams({action:'media',account:account.id}).toString());
  live={phase:'complete',items:Array.isArray(p.items)?p.items.filter(x=>instagramPost(x.url)).slice(0,6):[]};
 }catch{live={phase:'error'};}
 render(active);
}
function renderLive(){
 const message=$('live'),list=$('live-items'),ig=active==='instagram';
 list.replaceChildren();
 $('refresh').hidden=!ig||!rows?.find(x=>x.id==='instagram')?.has_token;
 $('refresh').disabled=live.phase==='loading';
 if(!ig){message.textContent='O painel ainda não lê as publicações deste canal. Use “Abrir perfil” para ver a rede oficial, se o link estiver cadastrado.';return;}
 const statuses={
  idle:status==='loading'?'Consultando conexão…':status==='error'?'Não foi possível consultar as conexões agora.':'Conecte o Instagram para listar as publicações reais.',
  loading:'Consultando publicações autorizadas do Instagram…',
  missing:'A conexão não retornou o perfil @meccartplace. Nenhuma outra conta foi exibida.',
  complete:live.items?.length?'Últimas publicações retornadas pela conta @meccartplace.':'A conta não retornou publicações com link válido.',
  error:'Não foi possível ler as publicações agora. Nenhum resultado foi inventado.',
 };
 message.textContent=statuses[live.phase];
 if(live.phase!=='complete')return;
 for(const item of live.items){
  const li=make('li','');
  const title=make('strong',({REELS:'Reel',VIDEO:'Vídeo',IMAGE:'Foto',CAROUSEL_ALBUM:'Carrossel'})[item.type]||'Publicação');
  const parsed=new Date(item.date);
  const date=Number.isFinite(parsed.getTime())?new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Sao_Paulo'}).format(parsed):'';
  const a=make('a','Ver no Instagram ↗');a.href=instagramPost(item.url);a.target='_blank';a.rel='noopener noreferrer';
  li.append(title,make('small',date),make('p',String(item.caption||'Sem legenda').slice(0,220)),a);list.append(li);
 }
}
render(active);
get().then(data=>{rows=Array.isArray(data.connections)?data.connections:[];status='ok';render(active);})
 .catch(()=>{status='error';render(active);});
