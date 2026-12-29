import {PRICE_CONTROL_PREVIEW} from '../../lib/automatic-price-control.js';
import {readCollectionHealth} from '../../lib/collection-health.js';
const response=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store'}});
export async function onRequestGet({env,request}){
 const origin=new URL(request.url).origin;
 if(![PRICE_CONTROL_PREVIEW,'https://meccartplace.pages.dev'].includes(origin))return response({error:'Ambiente não autorizado.'},404);
 if(!env.TRAFFIC_DB)return response({error:'Banco indisponível.'},503);
 try{return response(await readCollectionHealth(env.TRAFFIC_DB,Date.now(),{production:origin==='https://meccartplace.pages.dev',requireOfficialIdentity:origin===PRICE_CONTROL_PREVIEW}));}
 catch{return response({error:'Saúde da coleta indisponível. Nenhum indicador foi tratado como zero.'},503);}
}
