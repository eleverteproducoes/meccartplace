import {schema,configure,inspect} from '../../lib/operation-audit.js';
const reply=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store'}});
export async function onRequest({request,env}){
 const url=new URL(request.url);
 if(url.hostname!=='feature-control-theme.meccartplace.pages.dev')return reply({error:'Disponível apenas no Preview.'},403);
 if(request.method!=='GET'&&(request.method!=='POST'||request.headers.get('Origin')!==url.origin||request.headers.get('Content-Type')!=='application/json'))return reply({},403);
 const db=env.TRAFFIC_DB;
 try{
 if(request.method==='POST'){
  const raw=await request.text();
  if(raw.length>300)return reply({},400);
  const b=JSON.parse(raw);
  if(!await configure(db,b.action,b.version,Date.now()))return reply({},409);
 }else await db.batch(schema.map(sql=>db.prepare(sql)));
 return reply(await inspect(db,Date.now()));
 }catch{return reply({},503)}
}