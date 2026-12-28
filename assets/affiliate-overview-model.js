import {networks} from './social-metric-model.js';
export const colors={youtube:'#ff637f',facebook:'#559cf6',instagram:'#c695f5',tiktok:'#2db8aa',whatsapp:'#64bc79',other:'#9ba4b7'};
const valid=n=>typeof n==='number'&&Number.isFinite(n)&&n>=0;
const ids=['youtube','facebook','instagram','tiktok','whatsapp'];
export function periods(snapshots){
 const map=new Map();
 for(const row of snapshots||[]){
  if(!ids.includes(row.network)||!row.start||!row.end)continue;
  const key=row.start+'|'+row.end;
  if(!map.has(key))map.set(key,{key,start:row.start,end:row.end,networks:new Set()});
  map.get(key).networks.add(row.network);
 }
 return [...map.values()].sort((a,b)=>b.end.localeCompare(a.end)||b.networks.size-a.networks.size||a.start.localeCompare(b.start));
}
export function socialSummary(snapshots,key,metric){
 const latest=new Map();
 for(const row of snapshots||[]){
  if(row.start+'|'+row.end!==key||!ids.includes(row.network))continue;
  const current=latest.get(row.network);
  if(!current||row.captured>current.captured||row.captured===current.captured&&(row.recordedAt||0)>(current.recordedAt||0))latest.set(row.network,row);
 }
 const rows=ids.map(id=>({id,label:networks[id].name,value:valid(latest.get(id)?.metrics?.[metric])?latest.get(id).metrics[metric]:null}));
 return {rows,total:rows.some(x=>x.value!==null)?rows.reduce((sum,x)=>sum+(x.value??0),0):null,coverage:rows.filter(x=>x.value!==null).length};
}
export function receivedSummary(data,start,end){
 const channels=new Map((data.campaigns||[]).map(c=>[c.id,c.channel]));
 const values=new Map();
 for(const e of data.entries||[]){
  if(e.kind!=='commission'||e.status!=='received'||!e.cash_date||e.cash_date<start||e.cash_date>end||!valid(e.amount))continue;
  const raw=e.reference&&channels.get(e.campaign_id),id=ids.includes(raw)?raw:'other';
  values.set(id,(values.get(id)||0)+e.amount);
 }
 const rows=[...ids,'other'].filter(id=>values.has(id)).map(id=>({id,label:networks[id]?.name||'Sem atribuição a uma rede',value:values.get(id)/100}));
 return {rows,total:rows.length?rows.reduce((sum,x)=>sum+x.value,0):null,coverage:rows.length};
}
export function dateRanges(today){
 const date=new Date(today+'T12:00:00Z');date.setUTCDate(date.getUTCDate()-6);
 return {week:date.toISOString().slice(0,10),month:today.slice(0,7)+'-01',end:today};
}
