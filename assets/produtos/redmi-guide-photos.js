import { enabledEditorialPhotos } from './enabled-editorial-photos.js';
const base='/assets/produtos/redmi-buds-6-play/';
export const redmiPhotos=Object.freeze([
 Object.freeze({slot:'hero',file:'01-hero-estojo-aberto.webp',alt:'Estojo aberto e fones Redmi Buds 6 Play pretos'}),
 Object.freeze({slot:'details',file:'02-fones-detalhe-sem-haste.webp',alt:'Detalhe dos fones Redmi Buds 6 Play pretos, intra-auriculares e sem haste'}),
 Object.freeze({slot:'details',file:'03-estojo-fechado-preto.webp',alt:'Estojo de carregamento Redmi Buds 6 Play preto, fechado'}),
 Object.freeze({slot:'details',file:'04-entrada-usb-c.webp',alt:'Entrada USB-C do estojo de carregamento Redmi Buds 6 Play'}),
 Object.freeze({slot:'fit',file:'05-uso-encaixe-orelha.webp',alt:'Encaixe do fone Redmi Buds 6 Play preto na orelha'}),
]);
export const photoCredit='Imagem: divulgação/Xiaomi';

// Only the fixed, local paths are queried. Failed assets never enter the DOM,
// and the guide has no image-dependent content or layout when all are absent.
export async function loadRedmiPhotos({doc=globalThis.document,createImage=()=>new Image(),enabledPhotos=enabledEditorialPhotos}={}){
 if(!doc)return;
 await Promise.all(['hero','details','fit'].map(async slot=>{
  const host=doc.querySelector('[data-redmi-photos="'+slot+'"]');
  if(!host)return;
  const figures=await Promise.all(redmiPhotos.filter(p=>p.slot===slot&&enabledPhotos.includes(base+p.file)).map(async photo=>{
   try{
    const img=createImage();img.alt=photo.alt;img.decoding='async';img.src=base+photo.file;
    await img.decode();
    if(!img.naturalWidth||!img.naturalHeight)return null;
    const fig=doc.createElement('figure'),caption=doc.createElement('figcaption');
    caption.textContent=photoCredit;fig.append(img,caption);return fig;
   }catch{return null;}
  }));
  const available=figures.filter(Boolean);if(!available.length)return;
  host.replaceChildren(...available);host.hidden=false;
 }));
}

if(typeof document!=='undefined')loadRedmiPhotos();