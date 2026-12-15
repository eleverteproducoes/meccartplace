import { drawDirectionFrame } from './maya-direction-render.js';
import { pilotReel } from './maya-pilot-kit.js';

export function pilotPlayer(layers={},beforeExport=null){
 const make=(tag,text='')=>Object.assign(document.createElement(tag),{textContent:text});
 const btn=label=>Object.assign(make('button',label),{type:'button',className:'btn btn-outline-secondary'});
 const box=make('div'),canvas=make('canvas'),control=make('div'),status=make('p');
 canvas.width=1080;canvas.height=1920;
 canvas.style.cssText='display:block;width:min(100%,260px);height:auto;aspect-ratio:9/16;border-radius:.7rem;margin-block:.75rem';
 canvas.setAttribute('aria-label','Reel editorial do Redmi Buds 6 Play, em 3 cenas');
 control.className='quick-actions';
 status.setAttribute('role','status');
 const ctx=canvas.getContext('2d'), reduced=matchMedia('(prefers-reduced-motion: reduce)');
 if(!ctx){box.textContent='O navegador não consegue renderizar o vídeo.';return box;}
 const play=btn(reduced.matches?'Avançar cena':'Reproduzir prévia'),cover=btn('Baixar capa PNG'),exporter=btn('Baixar vídeo');
 const mime=globalThis.MediaRecorder&&['video/mp4','video/webm;codecs=vp9','video/webm'].find(t=>MediaRecorder.isTypeSupported(t));
 exporter.disabled=!mime||!canvas.captureStream;
 control.append(play,cover,exporter);
 box.append(canvas,control,status);
 if(exporter.disabled)status.textContent='Exportação de vídeo indisponível neste navegador.';
 let raf=0,step=0;
 const idle=()=>{layers.background?.pause();cancelAnimationFrame(raf);raf=0;play.textContent=reduced.matches?'Avançar cena':'Reproduzir prévia';};
 const frame=(n,still=false)=>drawDirectionFrame(ctx,pilotReel,n,still,layers);
 function animate(done){
  layers.background?.play().catch(()=>{});
  const start=performance.now();
  const loop=now=>{
   if(!box.isConnected||!box.getClientRects().length){idle();done?.(false);return;}
   const at=Math.min(pilotReel.duration,(now-start)/1000);frame(at);
   if(at<pilotReel.duration)raf=requestAnimationFrame(loop);
   else{idle();done?.(true);}
  };
  raf=requestAnimationFrame(loop);
 }
 function download(blob,name){
  if(!blob)return;
  const url=URL.createObjectURL(blob),a=make('a');a.href=url;a.download='maya-'+pilotReel.version+name;
  a.click();setTimeout(()=>URL.revokeObjectURL(url),15000);
 }
 frame(0,true);
 play.onclick=()=>{
  if(raf){idle();return;}
  if(reduced.matches){step=(step+1)%3;frame([0,3,9][step],true);return;}
  play.textContent='Pausar prévia';animate();
 };
 cover.onclick=async()=>{
  try{
   if(beforeExport)await beforeExport();
   idle();frame(layers.photo?4:0,true);canvas.toBlob(blob=>download(blob,'-capa.png'),'image/png');
  }catch(err){status.textContent=err.message;}
 };
 exporter.onclick=async()=>{
  idle();frame(0,true);play.disabled=cover.disabled=exporter.disabled=true;
  try{if(beforeExport)await beforeExport();}
  catch(err){status.textContent=err.message;play.disabled=cover.disabled=exporter.disabled=false;return;}
  let stream,recorder,aborted=false;
  const chunks=[];
  function interrupt(){if(document.hidden){aborted=true;if(recorder.state==='recording')recorder.stop();}}
  function finish(){
   idle();stream?.getTracks().forEach(t=>t.stop());document.removeEventListener('visibilitychange',interrupt);
   play.disabled=cover.disabled=exporter.disabled=false;
   status.textContent=aborted||!chunks.length?'Render interrompido. Mantenha esta aba aberta e tente novamente.':'Vídeo gerado no navegador. Nada foi enviado.';
  }
  try{
   stream=canvas.captureStream(30);recorder=new MediaRecorder(stream,{mimeType:mime,videoBitsPerSecond:3500000});
   recorder.ondataavailable=ev=>{if(ev.data.size)chunks.push(ev.data);};
   recorder.onerror=()=>{aborted=true;finish();};
   recorder.onstop=()=>{
    finish();
    if(!aborted&&chunks.length){
     const type=recorder.mimeType.split(';')[0];download(new Blob(chunks,{type}),type==='video/mp4'?'.mp4':'.webm');
    }
   };
   document.addEventListener('visibilitychange',interrupt);
   status.textContent='Renderizando 15 segundos. Mantenha esta aba visível.';
   recorder.start();animate(ok=>{if(recorder.state==='recording'){aborted=!ok;recorder.stop();}});
  }catch{aborted=true;finish();}
 };
 return box;
}
