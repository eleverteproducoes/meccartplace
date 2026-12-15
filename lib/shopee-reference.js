import { SHOPEE_PREVIEW, shopeeProductUrl } from './shopee-links.js';
import { MEDIA_PATH } from './media.js';
export const feedEnabled=env=>env?.SHOPEE_REFERENCE_MANUAL===SHOPEE_PREVIEW||
 (env?.SHOPEE_REFERENCE_PREVIEW==='1'&&env.MELI_OAUTH_ORIGIN===SHOPEE_PREVIEW);
const clean=(v,size)=>typeof v==='string'?v.trim().replace(/[\p{Cc}\p{Cf}]+/gu,' ').slice(0,size):'';
const fingerprint=p=>JSON.stringify([p.id,p.name,p.category,p.description,p.link]);
export function feedImage(value){
 if(typeof value!=='string'||value.length>350)return '';
 const u=URL.parse(value);
 return u&&u.origin==='https://cf.shopee.com.br'&&!u.username&&!u.password&&!u.search&&!u.hash&&
  /^\/file\/[a-zA-Z0-9_-]+(?:\.(?:jpg|jpeg|png|webp))?$/i.test(u.pathname)?u.href:'';
}
export function sanitizeFeedReference(input,product){
 const listing=shopeeProductUrl(input?.listing), actual=shopeeProductUrl(input?.source);
 if(!product||!listing||actual!==listing||input.itemId!==listing.split('/').at(-1))return null;
 const title=clean(input.title,220),seller=clean(input.seller,100);
 const images=Array.isArray(input.images)?[...new Set(input.images.slice(0,2).map(feedImage).filter(Boolean))]:[];
 return title&&seller&&images.length?{listing,title,seller,images,models:clean(input.models,240),signature:fingerprint(product)}:null;
}
export async function ensureShopeeReference(db){
 await db.prepare(`CREATE TABLE IF NOT EXISTS shopee_photo_reference (
  product_id TEXT PRIMARY KEY, signature TEXT NOT NULL, listing TEXT NOT NULL, seller TEXT NOT NULL, title TEXT NOT NULL,
  models TEXT NOT NULL, images_json TEXT NOT NULL, collected_at INTEGER NOT NULL, version INTEGER NOT NULL DEFAULT 1,
  approved_image TEXT NOT NULL DEFAULT '', rights TEXT NOT NULL DEFAULT '', media TEXT NOT NULL DEFAULT '',
  proposed_at INTEGER NOT NULL DEFAULT 0)`).run();
}
export async function saveFeedReference(db,product,ref,now=Date.now()){
 await ensureShopeeReference(db);
 await db.prepare(`INSERT INTO shopee_photo_reference(product_id,signature,listing,seller,title,models,images_json,collected_at)
 VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(product_id) DO UPDATE SET signature=excluded.signature,listing=excluded.listing,
 seller=excluded.seller,title=excluded.title,models=excluded.models,images_json=excluded.images_json,collected_at=excluded.collected_at,
 version=version+1,approved_image='',rights='',media='',proposed_at=0 WHERE signature<>excluded.signature OR listing<>excluded.listing
 OR seller<>excluded.seller OR title<>excluded.title OR models<>excluded.models OR images_json<>excluded.images_json
 OR approved_image=''`).bind(product.id,ref.signature,ref.listing,ref.seller,ref.title,ref.models,JSON.stringify(ref.images),now).run();
}
export async function activeFeedRef(db,product){
 if(!product)return null;
 return (await db.prepare('SELECT * FROM shopee_photo_reference WHERE product_id=? AND signature=?')
  .bind(product.id,fingerprint(product)).first())||null;
}
export function permittedImage(row,body){
 const rights=clean(body?.rights,300),image=feedImage(body?.image);
 if(!row||row.approved_image||body?.version!==row.version||body.variantConfirmed!==true||!image||
  !JSON.parse(row.images_json).includes(image)||rights.length<20)return null;
 return {image,rights};
}
export async function recordFeedMedia(db,product,row,ok,mediaId){
 if(!/^[a-f0-9]{64}$/.test(mediaId))return false;
 const result=await db.prepare(`UPDATE shopee_photo_reference SET approved_image=?,rights=?,media=?,version=version+1,proposed_at=0
 WHERE product_id=? AND version=? AND signature=? AND approved_image=''
 AND EXISTS(SELECT 1 FROM media_library WHERE id=?)`)
 .bind(ok.image,ok.rights,'/media/'+mediaId+'.webp',product.id,row.version,row.signature,mediaId).run();
 return Boolean(result.meta.changes);
}
export async function referencePhotoValid(db,product,payload){
 const row=await activeFeedRef(db,product).catch(()=>null);
 return Boolean(row&&row.rights&&row.approved_image&&row.version===payload.feedVersion&&row.listing===payload.feedListing&&
  row.media===payload.imageUrl&&payload.imageUrls?.length===1&&payload.imageUrls[0]===row.media&&MEDIA_PATH.test(row.media));
}
export async function stageFeedPhoto(db,products,now=Date.now()){
 await ensureShopeeReference(db);
 const {results}=await db.prepare("SELECT * FROM shopee_photo_reference WHERE approved_image<>'' AND rights<>'' AND media<>'' AND proposed_at=0 ORDER BY collected_at,product_id").all();
 for(const row of results){
  const p=products.find(x=>x.visible&&x.id===row.product_id&&fingerprint(x)===row.signature);
  if(!p||(p.images||[]).length>=6||!MEDIA_PATH.test(row.media)||[p.image,...(p.images||[])].includes(row.media))continue;
  const id='feed-photo-'+crypto.randomUUID();
  const payload=JSON.stringify({productId:p.id,sourceLink:p.link,imageUrl:row.media,imageUrls:[row.media],feedVersion:row.version,feedListing:row.listing});
  const [write]=await db.batch([
   db.prepare(`INSERT INTO ai_proposals(id,created_at,author_id,kind,title,payload_json,status,detail)
    SELECT ?,?,'producthunter','add_gallery_images',?,?,'voting','Foto do feed Shopee com direito registrado; exige 5 votos e liberação manual.'
    WHERE EXISTS(SELECT 1 FROM shopee_photo_reference WHERE product_id=? AND version=? AND media=? AND proposed_at=0)
    AND NOT EXISTS(SELECT 1 FROM ai_proposals WHERE kind IN ('update_image','add_gallery_images') AND status IN ('voting','executive_review','awaiting_review','reviewed'))`)
    .bind(id,now,('Foto de referência · '+p.name).slice(0,120),payload,p.id,row.version,row.media),
   db.prepare('UPDATE shopee_photo_reference SET proposed_at=? WHERE product_id=? AND version=? AND changes()=1')
    .bind(now,p.id,row.version)
  ]);
  if(write.meta.changes)return p.name;
 }
 return '';
}
