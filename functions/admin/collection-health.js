import {PRICE_CONTROL_PREVIEW} from '../../lib/automatic-price-control.js';
import {readCollectionHealth} from '../../lib/collection-health.js';
const response=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store'}});
export async function onRequestGet({env,request}){
 if(new URL(request.url).origin!==PRICE_CONTROL_PREVIEW)return response({error:'Disponível apenas no Preview.'},404);
 if(!env.TRAFFIC_DB)return response({error:'Banco indisponível.'},503);
 try{return response(await readCollectionHealth(env.TRAFFIC_DB));}
 catch{return response({error:'Saúde da coleta indisponível. Nenhum indicador foi tratado como zero.'},503);}
}
