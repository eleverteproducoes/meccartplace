import { readSocialMetrics, saveSocialMetrics } from '../../lib/social-metrics.js';
const json=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store'}});
export async function onRequestGet({env}){
 if(!env.TRAFFIC_DB)return json({error:'Banco indisponível.'},503);
 try{return json(await readSocialMetrics(env.TRAFFIC_DB));}catch{return json({error:'Métricas indisponíveis.'},503);}
}
export async function onRequestPost({request,env}){
 if(request.headers.get('Origin')!==new URL(request.url).origin||!/^application\/json(?:\s*;|$)/i.test(request.headers.get('Content-Type')||''))return json({error:'Origem ou formato inválido.'},403);
 if(!env.TRAFFIC_DB)return json({error:'Banco indisponível.'},503);
 const size=Number(request.headers.get('Content-Length'));
 if(size>18000)return json({error:'Lote muito grande.'},413);
 let data;try{const raw=await request.text();if(raw.length>18000)return json({error:'Lote muito grande.'},413);data=JSON.parse(raw);}catch{return json({error:'Dados inválidos.'},400);}
 if(data?.action!=='import')return json({error:'Ação inválida.'},400);
 try{const result=await saveSocialMetrics(env.TRAFFIC_DB,data.rows);if(!result)return json({error:'Informe período válido e apenas números conferidos nas plataformas; campos ausentes ficam em branco.'},400);return json(result);}
 catch{return json({error:'Não foi possível salvar as métricas.'},503);}
}
