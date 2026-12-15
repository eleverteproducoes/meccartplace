import { pilotPlayer } from './maya-pilot-player.js';
import { pilotProductId } from './maya-pilot-kit.js';

const photoPath=/^\/media\/[a-f0-9]{64}\.webp$/;
const ceiling=12*1024*1024;
const fileTypes=['video/mp4','video/webm'];
const path='/admin/maya-motion';
const e=(tag,text='')=>Object.assign(document.createElement(tag),{textContent:text});
const button=text=>Object.assign(e('button',text),{type:'button',className:'btn btn-outline-secondary'});

export function motionStudio(art){
 const panel=e('details'),info=e('p'),render=e('div'),controls=e('div'),status=e('p'),external=e('div');
 panel.className='maya-motion';
 const generate=button('Gerar um fundo com a IA'),file=Object.assign(e('input'),{type:'file',accept:'video/mp4,video/webm'});
 const photo=art?.kind==='photo'&&photoPath.test(art.image||'')?new Image():null;
 if(photo)photo.src=art.image;
 generate.disabled=true;
 const field=e('label','Importar fundo MP4/WebM (até 12 MB)');field.append(file);
 status.setAttribute('role','status');
 panel.append(e('summary','Cenário de IA + acabamento da Maya'),info,controls,status,external,render);
 controls.append(e('p','Sem cobrança: gere o cenário no Wan 2.2 com ComfyUI local e importe o MP4 neste campo.'),field,generate);
 info.textContent=photo?'A IA não recebe a foto. O editor sobrepõe a imagem autorizada da variante, a marca, o texto e o aviso.':
  'Sem foto autorizada nesta ficha. O editor usa só ilustração, marca, texto e aviso. A IA não recebe dados de produto.';
 let loaded=false,busy=false,timer=0,attempts=0,background=null,url=null;
 const livePhoto=async()=>{
  if(!photo)return;
  const r=await fetch('/admin/maya-organic?produto='+pilotProductId,{cache:'no-store'});
  if(!r.ok)throw Error('Não foi possível reconferir a autorização da foto. Não exporte.');
  const {art:current}=await r.json();
  if(!current||current.kind!=='photo'||current.image!==art.image||current.listing!==art.listing||current.version!==art.version)
   throw Error('A autorização ou a variante mudou. Recarregue a ficha antes de exportar.');
  try{await photo.decode();}catch{throw Error('A foto autorizada não carregou. Não foi exportada.');}
 };
 async function showBackground(blob,fromProvider=false){
  if(!blob.size||blob.size>ceiling||!fileTypes.includes(blob.type))throw Error('Use MP4 ou WebM de até 12 MB.');
  const next=URL.createObjectURL(blob),v=e('video');
  v.muted=true;v.playsInline=true;v.loop=true;v.preload='auto';
  try{
   await new Promise((resolve,reject)=>{
    const timeout=setTimeout(()=>reject(Error('O vídeo não carregou. Confira o formato.')),10000);
    v.onloadeddata=()=>{clearTimeout(timeout);resolve();};
    v.onerror=()=>{clearTimeout(timeout);reject(Error('Este navegador não aceita a codificação deste vídeo.'));};
    v.src=next;
   });
   if(!Number.isFinite(v.duration)||v.duration<1||v.duration>45||!v.videoWidth)throw Error('O fundo precisa ter entre 1 e 45 segundos.');
  }catch(err){URL.revokeObjectURL(next);throw err;}
  if(background){background.pause();URL.revokeObjectURL(url);}
  if(!panel.isConnected){URL.revokeObjectURL(next);return;}
  background=v;url=next;
  render.replaceChildren(e('p',fromProvider?'Fundo de IA importado. Confira se não há marcas, textos ou itens inventados.':'Fundo local carregado. Confira as bordas e a legibilidade.'),
   pilotPlayer({background,photo},livePhoto),e('p','Prévia de composição: exportar não vincula esta mídia a uma aprovação anterior nem publica.'));
 }
 file.onchange=async()=>{
  const next=file.files?.[0];if(!next)return;
  try{await showBackground(next);status.textContent='Composição pronta para conferir.';}
  catch(error){status.textContent=error.message;}
 };
 async function check(start=false){
  if(busy||!panel.isConnected)return;busy=true;generate.disabled=true;clearTimeout(timer);
  try{
   const reply=await fetch(path,start?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'generate',confirmed:true})}:{cache:'no-store'});
   const result=await reply.json();if(!reply.ok)throw Error(result.error||'Provedor indisponível.');
   if(result.state==='disabled')status.textContent='API não ativada. A importação local funciona sem créditos.';
   else if(result.state==='ready'){status.textContent='Um fundo genérico de 5 segundos. Nenhum dado do produto sai do painel.';generate.disabled=false;}
   else if(result.state==='failed'||result.state==='unknown')status.textContent='Não foi possível confirmar o render. Nenhuma nova tentativa será cobrada automaticamente.';
   else if(result.state==='queued'||result.state==='requested'){
    status.textContent='Fundo na fila. Nenhum segundo render será solicitado.';
    if(++attempts<=36)timer=setTimeout(()=>{if(panel.open)check();},5000);
    else status.textContent='O fundo continua na fila. Feche e reabra esta seção para consultar de novo.';
   }else if(result.state==='completed'){
    const href=URL.parse(result.download||'');
    if(href?.protocol!=='https:'||href.username||href.password)throw Error('Link de mídia não confirmado.');
    const download=Object.assign(e('a','Abrir o fundo gerado'),{href:href.href,target:'_blank',rel:'noopener noreferrer'});
    external.replaceChildren(download);
    status.textContent='Fundo gerado. Quando necessário, baixe e importe o arquivo.';
    if(result.autoImport&&!background){
     const response=await fetch(path+'?media=1',{cache:'no-store'});
     if(!response.ok)throw Error('Não foi possível importar automaticamente. Use o arquivo baixado.');
     await showBackground(await response.blob(),true);
     status.textContent='Composição pronta para conferir.';
    }
   }
  }catch(error){status.textContent=error.message;}
  finally{busy=false;}
 }
 generate.onclick=()=>{
  if(window.confirm('Gerar o fundo único de 5 segundos pela API? O provedor pode cobrar por este render.'))check(true);
 };
 panel.ontoggle=()=>{
  if(panel.open&&!loaded){loaded=true;render.replaceChildren(pilotPlayer({photo},livePhoto));}
  if(panel.open){attempts=0;check();}
  else{clearTimeout(timer);background?.pause();}
 };
 return panel;
}
