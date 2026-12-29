const $=(tag,text,cls)=>{const n=document.createElement(tag);if(text)n.textContent=text;if(cls)n.className=cls;return n;};

function textLines(ctx,text,limit) {
 const lines=[];
 let line='';
 for(const word of text.trim().split(/\s+/)){
  const next=line?line+' '+word:word;
  if(line&&ctx.measureText(next).width>limit){lines.push(line);line=word;}
  else line=next;
 }
 return line?[...lines,line]:lines;
}

export async function storyBlob(material) {
 const canvas=document.createElement('canvas');
 canvas.width=1080;canvas.height=1920;
 const ctx=canvas.getContext('2d');
 if(!ctx)throw Error('O navegador não conseguiu gerar o Story.');
 const bg=ctx.createLinearGradient(0,0,1080,1920);
 bg.addColorStop(0,'#302114');bg.addColorStop(1,'#141315');
 ctx.fillStyle=bg;ctx.fillRect(0,0,1080,1920);
 ctx.strokeStyle='#d6ba82';ctx.lineWidth=3;ctx.strokeRect(68,160,944,1585);
 ctx.textAlign='center';ctx.fillStyle='#e1c995';ctx.font='bold 40px sans-serif';
 ctx.fillText('MECCARTPLACE',540,294);
 ctx.fillStyle='#fff8e9';ctx.font='bold 70px sans-serif';
 const lines=textLines(ctx,material.name,810).slice(0,5);
 lines.forEach((text,i)=>ctx.fillText(text,540,465+i*78,810));
 if(/^\/media\/[a-f0-9]{64}\.webp$/.test(material.imagePath||'')){
  const photo=new Image();
  photo.src=material.imagePath;
  try{
   await photo.decode();
   const ratio=Math.min(740/photo.width,480/photo.height);
   const w=photo.width*ratio,h=photo.height*ratio;
   ctx.drawImage(photo,540-w/2,1040-h/2,w,h);
  }catch{throw Error('A foto aprovada não carregou. Confirme a mídia no Studio.');}
 }else{
  ctx.font='44px sans-serif';ctx.fillStyle='#e1c995';
  ctx.fillText('Conheça a oferta na nossa vitrine',540,1035,820);
 }
 ctx.fillStyle='#e1c995';ctx.fillRect(141,1340,798,106);
 ctx.fillStyle='#21180d';ctx.font='bold 40px sans-serif';
 ctx.fillText('Confira pelo link deste Story',540,1409,730);
 ctx.fillStyle='#fff8e9';ctx.font='34px sans-serif';
 ctx.fillText('Veja preço, frete e disponibilidade no Mercado Livre.',540,1532,830);
 ctx.font='30px sans-serif';
 for(const [i,line] of textLines(ctx,material.disclosure,790).entries())
  ctx.fillText(line,540,1632+i*38,790);
 const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
 if(!blob)throw Error('Não foi possível gerar o PNG.');
 return blob;
}

function download(blob,filename){
 const url=URL.createObjectURL(blob);
 const link=$('a');link.href=url;link.download=filename;
 document.body.append(link);link.click();link.remove();
 setTimeout(()=>URL.revokeObjectURL(url),1500);
}

export function creativeReview(item){
 const material=item.payload;
 const panel=$('div',null,'creative-layout');
 const preview=$('div',null,'creative-story');
 preview.append($('small','MECCARTPLACE'),$('strong',material.name));
 if(/^\/media\/[a-f0-9]{64}\.webp$/.test(material.imagePath||'')){
  const image=$('img');image.src=material.imagePath;image.alt=material.name;image.loading='lazy';preview.append(image);
 }
 preview.append($('span','Confira pelo link deste Story','creative-cta'),$('small',material.disclosure));
 const body=$('div');
 body.append($('p',material.source,'hint'),$('h4','Legenda'),$('p',material.caption,'creative-caption'),$('h4','Roteiro de Reel · 15 s'));
 const scenes=$('ol',null,'creative-scenes');
 for(const scene of material.scenes){
  const row=$('li');
  row.append($('strong',scene.time+' · '+scene.text),$('p',scene.visual));
  scenes.append(row);
 }
 body.append(scenes,$('p','Adicione o adesivo de link no Instagram. Confira o anúncio antes de usar o material.','hint'));
 if(item.status==='reviewed'&&(location.origin!=='https://feature-control-theme.meccartplace.pages.dev'||item.humanReceipt===true)){
  const status=$('p');status.setAttribute('role','status');
  const controls=$('div',null,'actions');
  let busy=false;
  const add=(label,action)=>{
   const button=$('button',label,'btn btn-outline-secondary');button.type='button';
   button.addEventListener('click',async()=>{
    if(busy)return;
    busy=true;button.disabled=true;status.textContent='Conferindo aprovação e destino…';
    try{
     const response=await fetch('/admin/creative-data?id='+encodeURIComponent(item.id),{cache:'no-store',headers:{Accept:'application/json'}});
     const result=await response.json();
     if(!response.ok)throw Error(result.error||'Material indisponível.');
     await action(result.material);
     status.textContent='Material pronto.';
    }catch(error){status.textContent=error.message;}
    finally{busy=false;button.disabled=false;}
   });
   controls.append(button);
  };
  add('Baixar Story PNG',async data=>download(await storyBlob(data),'meccartplace-story-'+data.productId+'.png'));
  add('Baixar roteiro e legenda',data=>{
   const content=[data.name,data.caption,...data.scenes.map(scene=>scene.time+' — '+scene.text+'\n'+scene.visual),'Link da campanha: '+data.shareUrl].join('\n\n');
   download(new Blob([content],{type:'text/plain;charset=utf-8'}),'meccartplace-reel-'+data.productId+'.txt');
  });
  add('Copiar link da campanha',async data=>{await navigator.clipboard.writeText(data.shareUrl);});
  body.append(controls,status);
 }
 panel.append(preview,body);
 return panel;
}
