import { drawDirectionFrame } from './maya-direction-render.js';
const panel=document.getElementById('direcao-maya');
if(panel){
 const body=document.getElementById('maya-direction-body'),status=document.getElementById('maya-direction-status');
 const reduced=matchMedia('(prefers-reduced-motion: reduce)');
 const e=(tag,value='',css='')=>{const n=document.createElement(tag);n.textContent=value;if(css)n.className=css;return n;};
 const button=(value,primary=false)=>Object.assign(e('button',value,'btn '+(primary?'btn-primary':'btn-outline-secondary')),{type:'button'});
 function details(label,text){const d=e('details');d.append(e('summary',label),e('p',text,'direction-caption'));return d;}
 let data,busy=false,playing=false,raf=0;
 async function request(payload){
  const r=await fetch('/admin/maya-direction',payload?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)}:{cache:'no-store'});
  const v=await r.json();if(!r.ok)throw Error(v.error||'Direção indisponível.');return v;
 }
 const stop=()=>{cancelAnimationFrame(raf);playing=false;};
 function player(d,pilot){
  const frame=e('canvas');frame.width=1080;frame.height=1920;
  frame.setAttribute('aria-label','Prévia de 15 segundos da direção '+d.title);
  const c=frame.getContext('2d'),play=button(reduced.matches?'Avançar cena':'Reproduzir prévia'),exporter=button('Baixar vídeo de teste',true);
  const buttons=e('div','','direction-actions');buttons.append(play,exporter);
  const hint=e('p','Prévia editorial de 15 s, sem áudio, imagem do produto ou oferta. Não publica na vitrine nem no Instagram.','hint');
  buttons.append(Object.assign(e('a','Ver Reel de teste nas redes','btn btn-outline-secondary'),{href:'/admin/previews-redes?piloto=maya'}));
  const area=e('div');area.append(e('h3','Prévia escolhida'),frame,buttons,hint);
  drawDirectionFrame(c,d,0,true);
  let step=0,recording=false;
  function animate(done){
   const start=performance.now();playing=true;
   function loop(now){
    const at=Math.min(15,(now-start)/1000);
    drawDirectionFrame(c,d,at,false);
    if(at<15)raf=requestAnimationFrame(loop);else{playing=false;done?.();}
   }
   raf=requestAnimationFrame(loop);
  }
  play.onclick=()=>{
   if(recording)return;
   if(reduced.matches){step=(step+1)%3;drawDirectionFrame(c,d,[0,3,9][step],true);return;}
   if(playing){stop();play.textContent='Reproduzir prévia';return;}
   play.textContent='Parar prévia';animate(()=>{play.textContent='Reproduzir prévia';});
  };
  const types=['video/mp4;codecs=avc1.42001f','video/webm;codecs=vp9','video/webm;codecs=vp8','video/webm'];
  const mime=globalThis.MediaRecorder&&types.find(type=>MediaRecorder.isTypeSupported(type));
  exporter.disabled=!mime||!frame.captureStream;
  if(exporter.disabled)hint.append(' A exportação não está disponível neste navegador.');
  exporter.onclick=()=>{
   if(recording || busy)return;
   stop();recording=true;busy=true;play.disabled=exporter.disabled=true;
   status.textContent='Gerando vídeo de teste. Mantenha esta aba visível por 15 segundos.';
   drawDirectionFrame(c,d,0,true);
   let stream,recorder,discard=false;
   const finish=()=>{
    stop();stream?.getTracks().forEach(t=>t.stop());document.removeEventListener('visibilitychange',visibility);
    recording=false;busy=false;play.disabled=exporter.disabled=false;
    play.textContent=reduced.matches?'Avançar cena':'Reproduzir prévia';
   };
   const visibility=()=>{if(document.hidden&&recorder?.state==='recording'){discard=true;recorder.stop();}};
   try{
    stream=frame.captureStream(30);const chunks=[];
    recorder=new MediaRecorder(stream,{mimeType:mime,videoBitsPerSecond:3500000});
    recorder.ondataavailable=ev=>{if(ev.data.size)chunks.push(ev.data);};
    recorder.onerror=()=>{discard=true;finish();status.textContent='Falha ao gerar o vídeo neste navegador.';};
    recorder.onstop=()=>{
     finish();
     if(discard||!chunks.length){status.textContent='A exportação não foi concluída. Tente novamente com a aba visível.';return;}
     const link=e('a'),type=recorder.mimeType.split(';')[0],url=URL.createObjectURL(new Blob(chunks,{type}));
     link.href=url;link.download='maya-'+pilot.version+'-'+d.id+(type==='video/mp4'?'.mp4':'.webm');link.click();
     setTimeout(()=>URL.revokeObjectURL(url),30000);
     status.textContent='Vídeo de teste gerado. Nada foi publicado.';
    };
    document.addEventListener('visibilitychange',visibility);
    recorder.start();animate(()=>recorder.stop());
   }catch{finish();status.textContent='Não foi possível exportar a montagem neste navegador.';}
  };
  return area;
 }
 function render(){
  stop();body.replaceChildren();
  const {pilot,reasons,reviews}=data,latest=reviews[0];
  const chosen=latest?.decision==='chosen'?latest.direction:null;
  status.textContent=chosen?'Direção escolhida para render de teste. Nada foi publicado.':latest?'Pedido de ajuste salvo. Escolha uma direção para liberar outra prévia.':'Duas propostas para revisão. Nenhuma foi renderizada.';
  const proof=Object.assign(e('a',pilot.evidence.title),{href:pilot.evidence.url,target:'_blank',rel:'noopener noreferrer'});
  body.append(e('p',pilot.goal),proof,e('p','ANC = cancelamento ativo de ruído.','hint'));
  const references=e('details');references.append(e('summary','Referências de direção: o que manter e evitar'));
  for(const ref of pilot.references)references.append(e('h4',ref.title),e('p',ref.lesson));
  body.append(references);
  const grid=e('div','','direction-grid');
  for(const d of pilot.directions){
   const card=e('article','','direction-card'+(chosen===d.id?' chosen':''));
   card.append(e('h3',d.title),e('p',d.thesis),e('p','Gancho: '+d.hook));
   const scenes=e('ol');for(const s of d.scenes){
    const item=e('li');item.append(e('strong',s.seconds+' s · '+s.text),e('div',s.action));scenes.append(item);
   }
   card.append(scenes,details('Ver legenda',d.caption));
   const form=e('div','','direction-actions'),label=e('label','Motivo da sua avaliação');
   const select=e('select','','form-select');select.append(new Option('Escolha o motivo',''));
   for(const [key,value] of Object.entries(reasons))select.append(new Option(value,key));
   const choose=button('Escolher para render',true),revise=button('Pedir ajuste');
   choose.disabled=revise.disabled=true;
   select.onchange=()=>{choose.disabled=revise.disabled=!select.value;};
   label.append(select);form.append(choose,revise);card.append(label,form);
   async function review(action){
    if(busy||!select.value)return;
    busy=true;choose.disabled=revise.disabled=true;
    try{data=await request({action,version:pilot.version,direction:d.id,reason:select.value,revision:latest?.revision||0});render();}
    catch(err){status.textContent=err.message;choose.disabled=revise.disabled=false;}
    finally{busy=false;}
   }
   choose.onclick=()=>review('choose');revise.onclick=()=>review('revise');
   grid.append(card);
  }
  body.append(grid);
  if(chosen)body.append(player(pilot.directions.find(d=>d.id===chosen),pilot));
  if(reviews.length){
   const log=e('details');log.append(e('summary','Histórico de direção'));
   const list=e('ol');for(const row of reviews){
    const title=pilot.directions.find(d=>d.id===row.direction)?.title||row.direction;
    list.append(e('li',title+' · '+(row.decision==='chosen'?'Escolhida':'Ajuste solicitado')+' · '+reasons[row.reason]));
   }log.append(list);body.append(log);
  }
  body.append(e('p','Estas revisões registram seu gosto editorial. Não são dados de alcance ou vendas. Resultados só entram no aprendizado quando vierem de divulgação real.','hint'));
 }
 async function load(){
  if(data||busy)return;
  busy=true;status.textContent='Carregando piloto…';
  try{data=await request();render();}
  catch(err){status.textContent=err.message;const retry=button('Tentar novamente');retry.onclick=load;body.replaceChildren(retry);}
  finally{busy=false;}
 }
 if(location.hash==='#direcao-maya')load();
 document.addEventListener('admin-workspace-change',event=>{if(event.detail==='direcao-maya')load();});
}
