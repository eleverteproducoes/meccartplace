import { cleanSite } from './security.js';
import { hydrateSite, validSite } from './site.js';
import { initialSite } from './defaults.js';
const encoder=new TextEncoder();
const digest=async value=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',encoder.encode(JSON.stringify(value)))),b=>b.toString(16).padStart(2,'0')).join('');
export const isFingerprint=value=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value);

// A Preview edit is based on the currently published snapshot. Keep the raw
// storage value, not only the revision number, for the ledger's atomic CAS.
export async function readEditorReleaseBase(db){
 const row=await db.prepare('SELECT revision, content FROM site_versions ORDER BY revision DESC LIMIT 1').first();
 if(row&&(!Number.isSafeInteger(row.revision)||row.revision<1||typeof row.content!=='string'||row.content.length>400000))throw Error('Invalid published snapshot');
 const content=row?.content??null;
 const parsed=row?JSON.parse(content):null;
 if(row&&(!parsed||typeof parsed.fields!=='object'||!parsed.fields||Array.isArray(parsed.fields)||!Array.isArray(parsed.products)))throw Error('Invalid published snapshot');
 const site=row?hydrateSite(row.revision,parsed):{revision:0,...initialSite};
 if(!validSite(site))throw Error('Invalid published snapshot');
 const snapshot=cleanSite(site);
 return {site,content,releaseFingerprint:await digest(['site-editor-base-v1',site.revision,content,snapshot])};
}

// A PATCH must not silently strip extra fields from unrelated legacy entries.
// A full draft can explicitly review normalization or removal of those fields.
const productKeys=new Set(['id','name','category','description','image','images','link','visible']);
const fieldKeys=new Set(Object.keys(initialSite.fields));
export function patchPreservesSiteShape(site){
 return Object.keys(site.fields).every(k=>fieldKeys.has(k))&&site.products.every(p=>Object.keys(p).every(k=>productKeys.has(k)));
}

export async function editorProductFingerprint(revision,product){
 return digest(['site-editor-item-v1',revision,product]);
}

export async function editorPublishedResponse(db){
 const base=await readEditorReleaseBase(db),{site}=base;
 const fingerprints=await Promise.all(site.products.map(async product=>[product.id,await editorProductFingerprint(site.revision,product)]));
 return {...site,releaseFingerprint:base.releaseFingerprint,productFingerprints:Object.fromEntries(fingerprints)};
}

// Streaming bound: do not rely on a Content-Length supplied by the client.
export async function editorJson(request,maxBytes){
 const len=request.headers.get('Content-Length');
 if(len!==null&&(!/^\d+$/.test(len)||Number(len)>maxBytes))return {status:413};
 if(!request.body)return {status:413};
 const reader=request.body.getReader(),decoder=new TextDecoder('utf-8',{fatal:true});
 try{
  let text='',size=0;
  while(true){
   const {done,value}=await reader.read();
   if(done)break;
   size+=value.byteLength;
   if(size>maxBytes){await reader.cancel();return {status:413};}
   text+=decoder.decode(value,{stream:true});
  }
  if(!size)return {status:413};
  text+=decoder.decode();
  try{return {body:JSON.parse(text)}}catch{return {status:400};}
 }catch{return {status:400};}
 finally{reader.releaseLock();}
}
