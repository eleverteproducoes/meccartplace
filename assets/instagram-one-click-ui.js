import {facebookPost,instagramPost} from './social-browser-model.js';
async function request(params,body){
 const response=await fetch('/admin/instagram-one-click'+(params?'?'+params:''),body?{
  method:'POST',headers:{'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify(body),
 }:{cache:'no-store',headers:{Accept:'application/json'}});
 return response.json();
}
for(const card of document.querySelectorAll('.ig-one-click')){
 const {id,version,channel}=card.dataset,log=card.querySelector('.ig-one-click-status'),btn=card.querySelector('.ig-send'),
   caption=card.querySelector('.ig-final-caption'),link=card.querySelector('.ig-permalink'),connect=card.querySelector('.ig-connect');
 let seen='';
 function render(r){
  log.textContent=r.message||'Não foi possível verificar. Nenhum envio está habilitado.';
  seen=r.status==='ready'&&/^[a-f0-9]{64}$/.test(r.fingerprint||'')?r.fingerprint:'';
  btn.hidden=!seen;caption.hidden=!seen;caption.querySelector('p').textContent=seen?[r.caption,r.affiliate].filter(Boolean).join('\n\n'):'';
  connect.hidden=r.status!=='connection';
  const url=r.status==='published'?(channel==='facebook'?facebookPost:instagramPost)(r.permalink):'';
  if(url){link.href=url;link.hidden=false;}
  if(r.status==='published'&&/^\d+(?:_\d+)?$/.test(r.media||''))log.textContent+=' ID: '+r.media+'.';
 }
 btn.onclick=async()=>{
  if(!seen||btn.disabled)return;
  if(!window.confirm('Publicar exatamente a legenda e a arte exibidas no Feed do Instagram?'))return;
  const fingerprint=seen;seen='';btn.disabled=true;
  log.textContent='Enviando esta versão… Não clique de novo.';
  try{render(await request('',{action:'publish',id,version,channel,seen:fingerprint,confirmed:true}));}
  catch{render({message:'O app não recebeu a confirmação. Confira a rede antes de tentar de novo.'});}
  finally{btn.disabled=false;}
 };
 request(new URLSearchParams({id,versao:version,canal:channel})).then(render)
  .catch(()=>render({message:'Não foi possível verificar a prontidão. Nenhum envio está habilitado.'}));
}
