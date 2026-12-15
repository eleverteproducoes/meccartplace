const paper='#fff2e8',gold='#ecc782',coral='#ff7e85',muted='#e7bcad',dark='#19141e';
const W=540,H=960, TAU=Math.PI*2;
const clamp=(v)=>Math.max(0,Math.min(1,v));
const ease=v=>1-(1-clamp(v))**3;
function rounded(c,x,y,w,h,r,color,stroke){
 c.beginPath();c.roundRect(x,y,w,h,r);
 if(color){c.fillStyle=color;c.fill();}
 if(stroke){c.lineWidth=2;c.strokeStyle=stroke;c.stroke();}
}
function type(c,s,x,y,size,color=paper,weight=700,align='left'){
 c.textAlign=align;c.textBaseline='alphabetic';c.fillStyle=color;c.font=weight+' '+size+'px system-ui,sans-serif';
 c.fillText(s,x,y);
}
function wrap(c,s,x,y,size,width,color=paper){
 const rows=[''];c.font='800 '+size+'px system-ui,sans-serif';
 for(const word of s.split(' ')){
  const last=rows.length-1,next=rows[last]?rows[last]+' '+word:word;
  if(rows[last]&&c.measureText(next).width>width)rows.push(word);else rows[last]=next;
 }
 rows.forEach((line,i)=>type(c,line,x,y+i*size*1.12,size,color,800));
}
function wave(c,x,y,w,t,amp,color,roughness){
 c.beginPath();c.strokeStyle=color;c.lineWidth=3;
 for(let i=0;i<=w;i+=3){
  const f=i/w,env=Math.sin(Math.PI*f)**.55;
  const dy=(Math.sin(f*TAU*3-t*7)*amp+Math.sin(f*TAU*11+t*9)*amp*roughness)*env;
  if(i===0)c.moveTo(x,y);else c.lineTo(x+i,y+dy);
 } c.stroke();
}
function icon(c,name,x,y,ink){
 c.save();c.translate(x,y);c.strokeStyle=ink;c.lineWidth=3;c.lineCap='round';c.beginPath();
 if(name==='mic'){
  c.roundRect(-9,-22,18,29,9);c.moveTo(-17,-3);c.arc(0,-3,17,Math.PI,0,true);
  c.moveTo(0,14);c.lineTo(0,23);c.moveTo(-9,23);c.lineTo(9,23);
 }else if(name==='phone'){
  c.arc(0,2,19,Math.PI,TAU);c.roundRect(-22,1,9,19,4);c.roundRect(13,1,9,19,4);
 }else if(name==='search'){
  c.arc(-3,-3,13,0,TAU);c.moveTo(7,7);c.lineTo(20,20);
 }
 c.stroke();c.restore();
}
function visual(c,index,t){
 const lanes=[['mic','CHAMADAS',gold,426],['phone','MÚSICA',coral,545]];
 for(const [i,[shape,label,ink,y]] of lanes.entries()){
  const active=index===0||index===i+1;
  c.save();c.globalAlpha=active?1:.42;
  rounded(c,46,y-50,448,98,20,'#261d2b',active?ink:'#6b566d');
  icon(c,shape,88,y-4,ink);type(c,label,125,y-20,13,ink,750);
  if(index===1&&i===0){
   wave(c,126,y+17,142,t,12,coral,.58);
   type(c,'›',283,y+25,26,gold,850);
   wave(c,311,y+17,146,t,8,gold,0);
  } else wave(c,126,y+17,329,t,15,ink,.58);
  c.restore();
 }
}
function purchase(c,index,t){
 if(index===0){
  rounded(c,56,373,428,244,28,'#2b2030',coral);
  rounded(c,76,404,388,140,15,'#181520','#76555f');
  c.save();c.beginPath();c.roundRect(77,405,386,138,15);c.clip();
  for(let i=0;i<7;i++){
   const x=78+(i*68-t*138%68+68)%476,h=30+(i%3)*30;
   rounded(c,x,539-h,50,h,3,i%2?'#624358':'#493547');
  }
  c.restore();wave(c,80,484,378,t,23,coral,.7);
  type(c,'RUÍDO AO REDOR',270,585,19,muted,650,'center');
  return;
 }
 rounded(c,65,375,410,248,28,'#2b222d','#876968');
 type(c,index===1?'NA FICHA DA XIAOMI':'O QUE CONFERIR',90,417,16,gold,760);
 type(c,'Redmi Buds 6 Play',90,450,24,paper,750);
 const y=index===1?469:539;
 const glow=7+3*Math.sin(t*3);
 c.save();c.shadowColor=index===1?gold:coral;c.shadowBlur=glow;
 rounded(c,88,y,364,53,11,'#342733',index===1?gold:coral);c.restore();
 type(c,'Chamadas',105,502,20,index===1?gold:muted,720);
 type(c,'ANC para música?',105,572,20,index===2?coral:muted,720);
 icon(c,'search',418,y+25,index===1?gold:coral);
}
export function drawDirectionFrame(c,d,seconds,reduce=false,layers={}){
 const t=clamp(seconds/15)*15;
 const index=t<3?0:t<9?1:2;
 const phase=reduce?0:t;
 const local=t-[0,3,9][index];
 const width=c.canvas.width,height=c.canvas.height;
 c.save();c.scale(width/W,height/H);
 const bg=c.createLinearGradient(0,0,W,H);
 bg.addColorStop(0,dark);bg.addColorStop(.65,'#241b29');bg.addColorStop(1,'#130f19');
 c.fillStyle=bg;c.fillRect(0,0,W,H);
 const v=layers.background;
 if(v?.readyState>=2&&v.videoWidth&&v.videoHeight){
  const z=Math.max(W/v.videoWidth,H/v.videoHeight),w=v.videoWidth*z,h=v.videoHeight*z;
  c.save();c.globalAlpha=.60;c.drawImage(v,(W-w)/2,(H-h)/2,w,h);c.restore();
  c.fillStyle='#130f1977';c.fillRect(0,0,W,H);
 }
 const glow=c.createRadialGradient(d.id==='visual'?420:140,500,0,275,480,365);
 glow.addColorStop(0,'#66425166');glow.addColorStop(1,'#22151b00');c.fillStyle=glow;c.fillRect(0,0,W,H);
 c.strokeStyle='#efc68b33';c.lineWidth=1;
 for(let i=51;i<500;i+=24){for(let j=375;j<647;j+=24){c.beginPath();c.arc(i,j,.75,0,TAU);c.stroke();}}
 for(const x of [51,62]){c.strokeStyle=gold;c.lineWidth=2;c.beginPath();c.arc(x,126,9,Math.PI*.28,Math.PI*1.72);c.stroke();}
 type(c,'MECCARTPLACE',82,132,18,gold,780);
 type(c,'CURADORIA  /  0'+(index+1),493,132,14,muted,620,'right');
 rounded(c,46,167,448,2,1,'#634a60');
 type(c,'REDMI BUDS 6 PLAY',46,214,19,muted,740);
 c.save();if(!reduce)c.translate(0,10*(1-ease(local*4)));
 wrap(c,d.scenes[index].text,46,271,43,446,index===2?gold:paper);c.restore();
 const photo=layers.photo;
 if(photo?.complete&&photo.naturalWidth&&index!==0){
  rounded(c,65,375,410,246,25,'#190f1de8','#876968');
  const scale=Math.min(330/photo.naturalWidth,178/photo.naturalHeight);
  const w=photo.naturalWidth*scale,h=photo.naturalHeight*scale;
  c.drawImage(photo,270-w/2,478-h/2,w,h);
  type(c,'Foto autorizada da variante',270,595,16,muted,650,'center');
 }else if(d.id==='visual')visual(c,index,phase);else purchase(c,index,phase);
 const expl=d.id==='visual'
  ?['O que muda quando você fala ou escuta?','A ficha descreve redução de ruído para ligações.','Chamadas e música são usos diferentes.']
  :['Qual problema você quer resolver?','Não é uma promessa para ouvir música.','Procure essa função na ficha da versão exata.'];
 wrap(c,expl[index],46,687,25,442,muted);
 for(let i=0;i<3;i++){
  rounded(c,46+i*151,782,144,5,2,'#745972');
  const start=[0,3,9][i],length=[3,6,6][i];
  const pct=reduce?(i<=index?1:0):clamp((t-start)/length);
  if(pct)rounded(c,46+i*151,782,144*pct,5,2,i===index?gold:'#ac8d77');
 }
 type(c,'Ilustração · não é um teste do produto',46,815,16,muted,550);
 type(c,'Publicidade · podemos receber comissão',46,840,16,muted,550);
 c.restore();
}
