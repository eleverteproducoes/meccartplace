import { evidencePanel, publicationEvidence } from './routine-evidence.js';
import { profileLink } from './social-browser-model.js';
const $=id=>document.getElementById(id), desk=$('canais-publicacao');
if(desk){
 const routes={
  feed:{name:'Feed do Instagram',detail:'Foto com legenda. Exige a conta @meccartplace e o anúncio aprovado acessível pela bio.'},
  facebook:{name:'post do Facebook',detail:'Legenda com o link de afiliado conferido. A Página precisa ter permissão de publicação da Meta.'},
  story:{platform:'Instagram',url:'https://www.instagram.com/meccartplace/',detail:'O Story ainda não tem envio direto. Use o arquivo final revisado e adicione o link conferido no aplicativo.'},
  reel:{platform:'Instagram',url:'https://www.instagram.com/meccartplace/',detail:'O Reel ainda não tem envio direto. Use o vídeo final revisado; não publique só o roteiro.'},
  tiktok:{platform:'TikTok',url:'https://www.tiktok.com/upload',detail:'O envio público pelo painel ainda não está habilitado. Use seu perfil da marca e carregue o vídeo final.'},
  youtube:{platform:'YouTube Studio',url:'https://studio.youtube.com/',detail:'O painel ainda não tem autorização de upload. Use seu canal da marca no YouTube Studio.'},
  whatsapp:{platform:'canal do WhatsApp',detail:'A postagem no canal é manual. Abra o canal da marca e use apenas a peça revisada.'},
 };
 const selector=$('channel-choice'),direct=$('channel-direct'),native=$('channel-native'),id=desk.dataset.review;
 const mobile=matchMedia('(max-width: 760px)');
 const copy=$('channel-copy'),record=$('channel-record'),status=$('channel-manual-status'),fallback=$('channel-text');
 const manual=$('channel-manual');
 let evidence=evidencePanel();
 $('channel-destination').after(evidence);
 let channelProfile='', lookupDone=false, row, busy=false, ticket=0;
 function display(){
  const r=routes[selector.value],epoch=++ticket;
  if(copy)copy.textContent=mobile.matches&&selector.value==='whatsapp'?'Copiar disparo WhatsApp':'Copiar legenda e link aprovados';
  if(mobile.matches&&selector.value==='whatsapp'&&manual)manual.open=true;
  $('channel-mode').textContent=r.name?'Requer conferência':'Envio manual';
  $('channel-mode').dataset.cleanTone=r.name?'pending':'waiting';
  $('channel-destination').textContent=selector.selectedOptions[0].textContent;
  $('channel-detail').textContent=r.detail;
  direct.hidden=!r.name;native.hidden=true;
  if(r.name){
   const params=new URLSearchParams();
   if(id)params.set('revisao',id);
   if(selector.value==='facebook')params.set('canal','facebook');
   direct.href='/admin/instagram-feed-preview'+(params.size?'?'+params:'');
   direct.textContent='Conferir '+r.name;
   return;
  }
  const showNative=()=>{
   if(epoch!==ticket)return;
   if(r.url||channelProfile){
    native.href=r.url||channelProfile;
    native.textContent='Abrir '+r.platform+' ↗';native.hidden=false;
   }else $('channel-detail').textContent=r.detail+' Cadastre o endereço do canal em Configurações › Redes e conexões.';
  };
  if(selector.value!=='whatsapp'||lookupDone){showNative();return;}
  fetch('/admin/social-data',{cache:'no-store'}).then(r=>r.ok?r.json():{}).then(data=>{
   lookupDone=true;channelProfile=profileLink('whatsapp',data.connections?.find(c=>c.id==='whatsapp')?.url)||'';showNative();
  }).catch(showNative);
 }
 selector.onchange=display;mobile.addEventListener('change',display);display();
 if(id&&copy){
  const enable=()=>{copy.disabled=record.disabled=busy||!row;};
  fetch('/admin/review-publication',{cache:'no-store'}).then(r=>r.ok?r.json():{}).then(data=>{
   row=data.items?.find(x=>x.id===id&&x.state==='ready');
   if(row){const next=evidencePanel(publicationEvidence(row));evidence.replaceWith(next);evidence=next;}
   if(!row)status.textContent='Não há uma versão liberada para envio manual, ou o envio já foi registrado.';
   enable();
  }).catch(()=>{status.textContent='Não foi possível conferir esta versão.';});
  async function run(action){
   if(!row||busy)return;
   const choice=selector.selectedOptions[0].textContent;
   const channel=['feed','story','reel'].includes(selector.value)?'instagram':selector.value;
   if(action==='record'&&!window.confirm('Você já publicou esta versão em '+choice+'?'))return;
   busy=true;enable();fallback.hidden=true;
   try{
    const response=await fetch('/admin/review-publication',{method:'POST',headers:{'Content-Type':'application/json'},
     body:JSON.stringify({action,id,version:row.version,channel,...(action==='record'?{confirmed:true}:{})})});
    const data=await response.json();
    if(!response.ok)throw Error(data.error||'Peça indisponível.');
    if(action==='record'){
     status.textContent='Envio manual registrado no painel; não confirma publicação na rede.';row=null;
    }else{
     const content=[data.caption,data.caption?.includes(data.url)?'':data.url].filter(Boolean).join('\n\n');
     try{await navigator.clipboard.writeText(content);status.textContent='Legenda e link conferido copiados.';}
     catch{fallback.value=content;fallback.hidden=false;fallback.select();status.textContent='Selecione e copie a legenda com o link.';}
    }
   }catch(error){status.textContent=error.message;}
   finally{busy=false;enable();}
  }
  copy.onclick=()=>run('prepare');record.onclick=()=>run('record');
 }
}
