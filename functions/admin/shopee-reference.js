import { SHOPEE_PREVIEW } from '../../lib/shopee-links.js';
import { ensureTeam } from '../../lib/ai-team.js';
import { ensureBrandSelection,selectionHolds } from '../../lib/brand-selection.js';
import { readSite } from '../../lib/site.js';
import { ensureMedia,isWebp,MAX_BYTES,MEDIA_LIMIT } from '../../lib/media.js';
import { activeFeedRef,ensureShopeeReference,permittedImage,recordFeedMedia,sanitizeFeedReference,saveFeedReference,stageFeedPhoto } from '../../lib/shopee-reference.js';
import { readLimit } from './affiliate-reconciliation.js';
const json=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store'}});
const bad=(message,status=400)=>json({error:message},status);
const preview=req=>new URL(req.url).origin===SHOPEE_PREVIEW;
const bytesFrom=async(res,limit)=>{
 const reader=res.body?.getReader(); if(!reader)return null;
 const pieces=[];let length=0;
 try{for(;;){
  const {value,done}=await reader.read(); if(done)break;
  length+=value.length;if(length>limit)return null;pieces.push(value);
 }}finally{await reader.cancel().catch(()=>{});}
 const bytes=new Uint8Array(length);let offset=0;
 for(const part of pieces){bytes.set(part,offset);offset+=part.length;}
 return bytes;
};
export async function onRequestGet({request,env}){
 if(!preview(request))return bad('Disponível apenas no Preview.',404);
 try{
  const db=env.TRAFFIC_DB; await ensureShopeeReference(db);
  const site=await readSite(db), id=new URL(request.url).searchParams.get('product');
  if(id){
   const row=await activeFeedRef(db,site.products.find(p=>p.id===id));
   if(!row)return json({reference:null});
   const {listing,seller,title,models,version,approved_image,rights,collected_at,proposed_at}=row;
   return json({reference:{listing,seller,title,models,version,approved_image,rights,collected_at,proposed_at,images:JSON.parse(row.images_json)}});
  }
  const saved=new Map((await db.prepare('SELECT product_id,signature,listing FROM shopee_photo_reference').all()).results.map(r=>[r.product_id,r]));
  return json({products:site.products.map(({id,name,link,category,description})=>{
   const row=saved.get(id);
   return {id,name,link,reference:row?.signature===JSON.stringify([id,name,category,description,link])?row.listing:''};
  })});
 }catch{return bad('Referências indisponíveis.',503);}
}
export async function onRequestPost({request,env}){
 if(!preview(request))return bad('Disponível apenas no Preview.',404);
 if(request.headers.get('Origin')!==SHOPEE_PREVIEW||!/^application\/json(?:;|$)/i.test(request.headers.get('Content-Type')||''))
  return bad('Origem ou formato inválido.',403);
 const data=await readLimit(request,405000);
 if(!data)return bad('Dados inválidos.');
 try{
  const db=env.TRAFFIC_DB,site=await readSite(db);
  const product=site.products.find(p=>p.id===data.productId);
  if(!product)return bad('Produto não encontrado.',404);
  if(data.action==='import'){
   const input=sanitizeFeedReference(data,product);
   if(!input)return bad('Confira o mesmo anúncio, o vendedor e as imagens do Feed 2.');
   await saveFeedReference(db,product,input);
   return json({ok:true});
  }
  await ensureShopeeReference(db);
  const ref=await activeFeedRef(db,product);
  if(data.action==='revoke'){
   if(!ref||ref.version!==data.version)return bad('A referência mudou. Atualize.',409);
   const result=await db.prepare(`UPDATE shopee_photo_reference SET approved_image='',media='',rights='',version=version+1,proposed_at=0
    WHERE product_id=? AND version=?`).bind(product.id,ref.version).run();
   return result.meta.changes?json({ok:true}):bad('A referência mudou. Atualize.',409);
  }
  const selection=permittedImage(ref,data);
  if(!selection)return bad('Confirme a variante exata e informe a autorização para usar esta foto.',409);
  if(data.action==='download'){
   const response=await fetch(selection.image,{redirect:'error',signal:AbortSignal.timeout(12000)});
   const kind=response.headers.get('content-type')?.split(';')[0];
   if(!response.ok||!['image/jpeg','image/png','image/webp'].includes(kind))return bad('Imagem indisponível no CDN da Shopee.',422);
   const bytes=await bytesFrom(response,4000000);
   const ascii=(i,j)=>String.fromCharCode(...bytes.slice(i,j));
   if(!bytes||bytes.length<20||
    !(kind==='image/jpeg'&&bytes[0]===255&&bytes[1]===216&&bytes[2]===255||
      kind==='image/png'&&bytes[0]===137&&ascii(1,4)==='PNG'||
      kind==='image/webp'&&ascii(0,4)==='RIFF'&&ascii(8,12)==='WEBP'))return bad('Imagem incompatível.',422);
   return new Response(bytes,{headers:{'Content-Type':kind,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
  }
  if(data.action!=='prepare'||typeof data.webp!=='string')return bad('Ação inválida.');
  const buffer=Uint8Array.from(atob(data.webp),c=>c.charCodeAt(0));
  if(buffer.length>MAX_BYTES||!isWebp(buffer))return bad('A referência não gerou um WebP válido.');
  const hash=[...new Uint8Array(await crypto.subtle.digest('SHA-256',buffer))].map(b=>b.toString(16).padStart(2,'0')).join('');
  await ensureMedia(db);
  await db.prepare(`INSERT OR IGNORE INTO media_library(id,name,size,created,bytes)
   SELECT ?,?,?,?,? WHERE (SELECT COUNT(*) FROM media_library)<?`)
   .bind(hash,('Referência Shopee · '+product.name).slice(0,120),buffer.length,Date.now(),buffer.buffer,MEDIA_LIMIT).run();
  if(!await recordFeedMedia(db,product,ref,selection,hash))return bad('A referência mudou ou sua biblioteca está cheia.',409);
  const staged=await (async()=>{
   await ensureTeam(db);
   await ensureBrandSelection(db);
   if((await selectionHolds(db,[product])).has(product.id))return '';
   return stageFeedPhoto(db,[product]);
  })().catch(()=>null);
  return json({ok:true,queued:Boolean(staged)});
 }catch{return bad('Não foi possível concluir esta ação.',503);}
}
