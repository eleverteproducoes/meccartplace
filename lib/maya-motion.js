export const motionModel='bytedance/seedance-2.5/text-to-video';
export const motionRecipe='commute-ambient-v1';
export const motionSeconds=5;
export const motionOrigin='https://api.higgsfield.ai';
export const motionPrompt='Abstract cinematic background only. Dark cherry and warm amber light passing left to right over the rain-streaked window of an empty nighttime city bus. Subtle, steady lateral motion, dark negative space in center for graphics added later. No human figures, objects in foreground, products, electronics, logos, text, numbers, letters, interface, signage, packaging, or sound.';
const sizeLimit=12*1024*1024;
const requestId=/^[a-z0-9-]{12,80}$/i;
const hostname=/^(?:[a-z][a-z0-9-]{0,62}\.)+[a-z]{2,30}$/i;
const headers={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'};
const response=(data,status=200)=>Response.json(data,{status,headers});
const enabled=env=>env.MAYA_HIGGSFIELD_PREVIEW==='1'&&env.MAYA_HIGGSFIELD_APPROVED_ONE_RENDER==='1'&&
 typeof env.MAYA_HIGGSFIELD_API_KEY==='string'&&/^[!-~]{10,500}$/.test(env.MAYA_HIGGSFIELD_API_KEY);

async function ensure(db){
 await db.prepare(`CREATE TABLE IF NOT EXISTS maya_motion_pilot (
  recipe TEXT PRIMARY KEY, state TEXT NOT NULL, job TEXT, updated_at INTEGER NOT NULL
 )`).run();
}

async function api(env,path,{body,fetchImpl=fetch}={}){
 const reply=await fetchImpl(motionOrigin+path,{
  method:body?'POST':'GET',redirect:'error',signal:AbortSignal.timeout(12000),
  headers:{Authorization:'Key '+env.MAYA_HIGGSFIELD_API_KEY,Accept:'application/json',...(body?{'Content-Type':'application/json'}:{})},
  ...(body?{body:JSON.stringify(body)}:{})
 });
 if(!reply.ok)throw Error('Falha no provedor.');
 return reply.json();
}
function videoUrl(raw){
 const url=typeof raw==='string'&&raw.length<2200?URL.parse(raw):null;
 return url?.protocol==='https:'&&!url.username&&!url.password&&!url.port&&hostname.test(url.hostname)&&
   !url.hostname.endsWith('.local')&&!url.hostname.endsWith('.internal') ? url:null;
}
function mediaHost(env,url){
 const allow=new Set(String(env.MAYA_HIGGSFIELD_MEDIA_HOSTS||'').split(',').map(x=>x.trim().toLowerCase()).filter(x=>hostname.test(x)));
 return allow.has(url.hostname);
}
async function serveMedia(url,fetchImpl){
 const r=await fetchImpl(url.href,{redirect:'error',signal:AbortSignal.timeout(15000)});
 const type=r.headers.get('Content-Type')?.split(';')[0]?.trim().toLowerCase();
 const length=Number(r.headers.get('Content-Length'));
 if(!r.ok||!r.body||!['video/mp4','video/webm'].includes(type)||length>sizeLimit)return response({error:'Formato ou tamanho de vídeo não aceito.'},502);
 let bytes=0;
 const limit=new TransformStream({transform(chunk,controller){
  bytes+=chunk.byteLength;
  if(bytes>sizeLimit)controller.error(new Error('Vídeo acima do limite.'));
  else controller.enqueue(chunk);
 }});
 return new Response(r.body.pipeThrough(limit),{headers:{...headers,'Content-Type':type}});
}
export async function motionPilot(env,{start=false,media=false,fetchImpl=fetch,now=Date.now()}={}){
 if(!enabled(env))return media||start?response({error:'Geração desativada; use um fundo local sem consumir créditos.'},409):response({state:'disabled'});
 const db=env.TRAFFIC_DB;
 await ensure(db);
 const get=()=>db.prepare('SELECT state,job,updated_at FROM maya_motion_pilot WHERE recipe=?').bind(motionRecipe).first();
 if(start){
  const reservation=await db.prepare("INSERT OR IGNORE INTO maya_motion_pilot VALUES (?,'requested',NULL,?)").bind(motionRecipe,now).run();
  if(reservation.meta.changes){
   try{
    const {request_id:id}=await api(env,'/'+motionModel,{fetchImpl,body:{
     prompt:motionPrompt,duration:motionSeconds,resolution:'480p',aspect_ratio:'9:16',output_format:'mp4',generate_audio:false
    }});
    if(typeof id!=='string'||!requestId.test(id))throw Error('Identificador inválido.');
    await db.prepare("UPDATE maya_motion_pilot SET state='queued',job=?,updated_at=? WHERE recipe=? AND state='requested'").bind(id,now,motionRecipe).run();
   }catch{
    // The provider might have accepted before a timeout. Never resubmit automatically.
    await db.prepare("UPDATE maya_motion_pilot SET state='unknown',updated_at=? WHERE recipe=? AND state='requested'").bind(now,motionRecipe).run();
   }
  }
 }
 const row=await get();
 if(!row?.job){
  const state=row?.state==='requested'&&now-row.updated_at>60000?'unknown':(row?.state??'ready');
  return media?response({error:'Não há um vídeo para carregar.'},409):response({state});
 }
 if(['failed','unknown'].includes(row.state))return response({state:row.state},media?409:200);
 const result=await api(env,'/requests/'+row.job+'/status',{fetchImpl});
 if(['failed','nsfw','canceled','cancelled'].includes(result.status)){
  await db.prepare("UPDATE maya_motion_pilot SET state='failed',updated_at=? WHERE recipe=?").bind(now,motionRecipe).run();
  return response({state:'failed'},media?409:200);
 }
 if(result.status!=='completed')return response({state:'queued'},media?409:200);
 const url=videoUrl(result.video?.url);
 if(!url)return response({state:'unknown'},media?409:200);
 if(media)return mediaHost(env,url)?serveMedia(url,fetchImpl):response({error:'Origem do arquivo ainda não autorizada. Importe o arquivo localmente.'},409);
 // Never send provider credentials to storage; the URL is only shown to an authenticated admin.
 return response({state:'completed',download:url.href,autoImport:mediaHost(env,url)});
}
