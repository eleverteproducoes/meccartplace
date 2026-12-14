import { ensureMedia, isWebp, MEDIA_LIMIT, MAX_BYTES } from '../../lib/media.js';
const fail=(error,status)=>Response.json({error},{status});
export async function onRequestGet({env}) {
 const db=env.TRAFFIC_DB;if(!db)return fail('Banco indisponível.',503);
 await ensureMedia(db);
 const {results}=await db.prepare('SELECT id,name,size,created FROM media_library ORDER BY created DESC').all();
 return Response.json({items:results.map(r=>({...r,url:'/media/'+r.id+'.webp'})),limit:MEDIA_LIMIT,maxBytes:MAX_BYTES});
}
export async function onRequestPost({env,request}) {
 if(request.headers.get('Origin')!==new URL(request.url).origin || request.headers.get('Content-Type')!=='image/webp')return fail('Origem ou formato inválido.',403);
 const length=Number(request.headers.get('Content-Length'));if(!Number.isInteger(length)||length<20||length>MAX_BYTES)return fail('Imagem acima do limite de 300 KB.',413);
 const db=env.TRAFFIC_DB;if(!db)return fail('Banco indisponível.',503);
 const buffer=await request.arrayBuffer(), bytes=new Uint8Array(buffer);
 if(bytes.length!==length||!isWebp(bytes))return fail('Imagem WebP inválida.',400);
 const id=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',buffer)),b=>b.toString(16).padStart(2,'0')).join('');
 const name=(request.headers.get('X-Media-Name')||'Imagem').slice(0,120);
 await ensureMedia(db);
 await db.prepare('INSERT OR IGNORE INTO media_library(id,name,size,created,bytes) SELECT ?,?,?,?,? WHERE (SELECT COUNT(*) FROM media_library) < ?').bind(id,name,bytes.length,Date.now(),buffer,MEDIA_LIMIT).run();
 const row=await db.prepare('SELECT id,name,size,created FROM media_library WHERE id=?').bind(id).first();
 if(!row)return fail('Biblioteca cheia. Limite inicial de 100 imagens.',409);
 return Response.json({...row,url:'/media/'+id+'.webp'},{status:201});
}

export async function onRequestDelete({env,request}) {
 if(request.headers.get('Origin')!==new URL(request.url).origin)return fail('Origem inválida.',403);
 const db=env.TRAFFIC_DB;if(!db)return fail('Banco indisponível.',503);
 const body=await request.json().catch(()=>null);
 const id=typeof body?.id==='string'?body.id:new URL(request.url).searchParams.get('id')||'';
 if(!/^[a-f0-9]{64}$/.test(id))return fail('Mídia inválida.',400);
 await ensureMedia(db);
 const res=await db.prepare('DELETE FROM media_library WHERE id=?').bind(id).run();
 if(!res.meta?.changes)return fail('Mídia não encontrada.',404);
 return Response.json({ok:true,id});
}
