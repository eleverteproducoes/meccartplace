import {readSite} from '../../lib/site.js';
import {today} from '../../assets/finance-model.js';
const respond=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'no-store'}});
export async function onRequestGet({env}){
 try{
  const db=env.TRAFFIC_DB,day=today();
  const end=Date.parse(day+'T00:00:00-03:00')/60000,start=end-21*1440;
  const [site,history]=await Promise.all([readSite(db),db.prepare(`SELECT CAST((minute-?)/1440 AS INTEGER) AS slot,event,SUM(total) AS total FROM traffic WHERE minute>=? AND minute<? GROUP BY slot,event`).bind(start,start,end).all()]);
  const events=new Map();
  for(const {event,slot,total} of history.results){
   if(!events.has(event))events.set(event,Array(21).fill(0));
   events.get(event)[slot]=total;
  }
  const series=id=>events.get(id)||Array(21).fill(0);
  return respond({day,views:series('view'),products:site.products.filter(p=>p.visible).map(({id,name})=>({id,name,clicks:series(id)}))});
 }catch{return respond({error:'Histórico de tráfego indisponível.'},503)}
}