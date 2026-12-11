import { readSite, validSite } from '../../lib/site.js';
import { backupOf, parseBackup } from '../../lib/security.js';
import { mediaExists } from '../../lib/media.js';
export async function onRequestGet({env}){
 if(!env.TRAFFIC_DB)return Response.json({error:'Banco indisponível.'},{status:503});
 const site=await readSite(env.TRAFFIC_DB);
 if(!validSite(site))return Response.json({error:'A versão atual precisa de revisão.'},{status:409});
 return new Response(JSON.stringify(backupOf(site),null,2),{headers:{'Content-Type':'application/json; charset=utf-8','Content-Disposition':'attachment; filename="meccartplace-site-'+site.revision+'.json"','Cache-Control':'no-store'}});
}
export async function onRequestPost({env,request}){
 if(request.headers.get('Origin')!==new URL(request.url).origin||request.headers.get('Content-Type')!=='application/json')return Response.json({error:'Origem ou formato inválido.'},{status:403});
 const length=Number(request.headers.get('Content-Length'));if(!Number.isInteger(length)||length<1||length>500000)return Response.json({error:'Arquivo acima do limite de 500 KB ou vazio.'},{status:413});
 if(!env.TRAFFIC_DB)return Response.json({error:'Banco indisponível.'},{status:503});
 const current=await readSite(env.TRAFFIC_DB);
 const site=parseBackup(await request.json().catch(()=>null),current.revision);
 if(!site)return Response.json({error:'Backup inválido ou incompatível.'},{status:400});
 if(!await mediaExists(env.TRAFFIC_DB,site))return Response.json({error:'O backup referencia imagens ausentes neste ambiente.'},{status:409});
 return Response.json({site});
}
