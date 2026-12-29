import { COMMAND_CENTER_ORIGIN,readCommandCenterQueue } from '../../lib/command-center-queue.js';
const reply=(data,status=200,extra={})=>Response.json(data,{status,headers:{'Cache-Control':'no-store','X-Robots-Tag':'noindex, nofollow',...extra}});
// Existing admin middleware remains responsible for authentication. Exact Preview GET only.
export async function onRequest({env,request}){
  const origin=new URL(request.url).origin,caller=request.headers.get('Origin');
  if(origin!==COMMAND_CENTER_ORIGIN)return reply({error:'Ambiente não autorizado.'},404);
  if((caller&&caller!==origin)||request.headers.get('Sec-Fetch-Site')==='cross-site')return reply({error:'Origem de acesso não autorizada.'},403);
  if(request.method!=='GET')return reply({error:'Somente leitura.'},405,{Allow:'GET'});
  if(!env?.TRAFFIC_DB)return reply({error:'Banco indisponível.'},503);
  try{return reply(await readCommandCenterQueue(env.TRAFFIC_DB));}
  catch{return reply({error:'Fila indisponível. Nenhum dado foi tratado como zero.'},503);}
}
