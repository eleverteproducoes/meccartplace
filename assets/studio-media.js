(() => {
 const $=id=>document.getElementById(id), dialog=$('media-dialog'), status=$('media-status');
 let selection=null, busy=false;
 const create=(tag,cls,text)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text!==undefined)e.textContent=text;return e};
 async function api(options){const r=await fetch('/admin/media',{...options,cache:'no-store'});const d=await r.json().catch(()=>({}));if(!r.ok)throw Error(d.error||'Biblioteca indisponível.');return d}
 async function removeItem(item,btn){
  if(busy||!window.confirm('Excluir a imagem "'+item.name+'" da biblioteca?'))return;
  busy=true;btn.disabled=true;btn.textContent='Excluindo…';
  try{
   await api({method:'DELETE',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:item.id})});
   status.textContent='Imagem excluída.';
   await refresh();
  }catch(e){status.textContent=e.message;btn.disabled=false;btn.textContent='Excluir';}
  finally{busy=false;}
 }
 function render(target,items,pick){
  target.replaceChildren();
  for(const item of items){
   if(pick){
    const card=create('button','media-card');card.type='button';
    const img=create('img');img.src=item.url;img.alt=item.name;img.loading='lazy';
    card.append(img,create('strong','',item.name),create('small','',Math.ceil(item.size/1024)+' KB'));
    card.onclick=()=>{if(busy)return;const cb=selection;dialog.close();cb?.(item.url)};
    target.append(card);
   }else{
    const card=create('div','media-card');
    const img=create('img');img.src=item.url;img.alt=item.name;img.loading='lazy';
    const del=create('button','btn btn-outline-danger btn-sm','Excluir');del.type='button';del.style.marginTop='6px';
    del.onclick=()=>removeItem(item,del);
    card.append(img,create('strong','',item.name),create('small','',Math.ceil(item.size/1024)+' KB'),del);
    target.append(card);
   }
  }if(!items.length)target.append(create('p','hint','Ainda não há imagens. Envie a primeira.'));
 }
 async function refresh(){try{const d=await api();$('media-summary').textContent=d.items.length+' de '+d.limit+' imagens';render($('media-library'),d.items,false);if(dialog.open){render($('media-picker'),d.items,Boolean(selection));if(!busy)status.textContent=d.items.length+' de '+d.limit+' imagens'}}catch(e){$('media-summary').textContent=e.message;status.textContent=e.message}}
 function open(cb){selection=cb||null;status.textContent='Carregando biblioteca…';$('media-picker').replaceChildren();dialog.showModal();refresh()}
 function blob(canvas,q){return new Promise(resolve=>canvas.toBlob(resolve,'image/webp',q))}
 async function optimize(file){
   if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>15000000)throw Error('Escolha JPG, PNG ou WebP de até 15 MB.');
   const bitmap=await createImageBitmap(file);
   try{if(bitmap.width*bitmap.height>40000000)throw Error('Imagem muito grande. Reduza a resolução original.');
   const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');let scale=Math.min(1,1600/Math.max(bitmap.width,bitmap.height));
   for(let i=0;i<5;i++){canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);for(const q of [.86,.72,.58]){const out=await blob(canvas,q);if(out?.type==='image/webp'&&out.size<=300000)return out}scale*=.72}
   throw Error('Não foi possível reduzir a imagem. Escolha outro arquivo.')}finally{bitmap.close()}
 }
 $('media-upload').onchange=async e=>{const file=e.target.files[0];if(!file||busy)return;busy=true;e.target.disabled=true;$('media-close').disabled=true;status.textContent='Otimizando e enviando…';try{const out=await optimize(file);const name=file.name.normalize('NFD').replace(/\p{M}/gu,'').replace(/[^a-zA-Z0-9._ -]/g,'_').slice(0,100)||'Imagem';const item=await api({method:'POST',headers:{'Content-Type':'image/webp','X-Media-Name':name},body:out});const cb=selection;status.textContent='Imagem enviada com sucesso.';if(cb){dialog.close();cb(item.url)}await refresh()}catch(err){status.textContent=err.message}finally{busy=false;e.target.value='';e.target.disabled=false;$('media-close').disabled=false}};
 dialog.addEventListener('cancel',e=>{if(busy)e.preventDefault()});
 $('media-close').onclick=()=>{if(!busy)dialog.close()};
 $('media-open').onclick=()=>open(null);
 window.StudioMedia={open,refresh};
})();
