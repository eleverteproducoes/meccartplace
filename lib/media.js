export const MEDIA_LIMIT = 100;
export const MAX_BYTES = 300000;
export const MEDIA_PATH = /^\/media\/[a-f0-9]{64}\.webp$/;
export async function ensureMedia(db) {
  await db.prepare('CREATE TABLE IF NOT EXISTS media_library (id TEXT PRIMARY KEY, name TEXT NOT NULL, size INTEGER NOT NULL, created INTEGER NOT NULL, bytes BLOB NOT NULL)').run();
}
export function isWebp(bytes) {
  if(bytes.length<20 || bytes.length>MAX_BYTES) return false;
  const ascii=(i,n)=>String.fromCharCode(...bytes.slice(i,i+n));
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  return ascii(0,4)==='RIFF' && ascii(8,4)==='WEBP' && ['VP8 ','VP8L','VP8X'].includes(ascii(12,4)) && view.getUint32(4,true)+8===bytes.length;
}
export async function mediaExists(db,site,{readOnly=false}={}) {
  const paths=[site.fields.banner,site.fields.featuredImage,site.fields.brandLogo,site.fields.brandFavicon,...site.products.flatMap(p=>[p.image,...(Array.isArray(p.images)?p.images:[])])].filter(v=>MEDIA_PATH.test(v));
  const ids=[...new Set(paths.map(v=>v.slice(7,-5)))];
  if(!ids.length)return true;
  if(!readOnly)await ensureMedia(db);
  const row=await db.prepare('SELECT COUNT(*) AS total FROM media_library WHERE id IN (SELECT value FROM json_each(?))').bind(JSON.stringify(ids)).first();
  return row.total===ids.length;
}