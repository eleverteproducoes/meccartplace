import { readSite } from '../../lib/site.js';
import { sourceSummary,sourceCharts } from '../../lib/traffic-source.js';
const periods = new Map([['1', [60, 5]], ['6', [360, 15]], ['24', [1440, 60]]]);

export async function onRequestGet({ request, env }) {
  if (!env.TRAFFIC_DB) return Response.json({ error: 'Banco de tráfego ainda não vinculado.' }, { status: 503 });
  const query=new URL(request.url).searchParams;
  if(['7','30'].includes(query.get('sources'))){
   try{
    const now=Date.now(),days=Number(query.get('sources'));
    const [summary,site,charts]=await Promise.all([sourceSummary(env.TRAFFIC_DB,now,days),readSite(env.TRAFFIC_DB),
     query.get('charts')==='1'?sourceCharts(env.TRAFFIC_DB,now,days).catch(()=>({status:'unavailable'})):null]);
    const products=site.products.map(({id,name})=>({id,name}));
    return Response.json({...summary,products,...(charts?{charts}:{}),updatedAt:now},{headers:{'Cache-Control':'no-store'}});
   }catch{return Response.json({error:'A atribuição está temporariamente indisponível.'},{status:503,headers:{'Cache-Control':'no-store'}});}
  }
  const period = query.get('hours') ?? '24';
  if (!periods.has(period)) return Response.json({ error: 'Período inválido.' }, { status: 400 });

  const [duration, interval] = periods.get(period);
  const now = Date.now();
  const minute = Math.floor(now / 60000);
  const start = minute - duration + 1;

  try {
    const totals = 'SELECT event, SUM(total) AS total FROM traffic WHERE minute BETWEEN ? AND ? GROUP BY event';
    const [current, previous, timeline, recent] = await env.TRAFFIC_DB.batch([
      env.TRAFFIC_DB.prepare(totals).bind(start, minute),
      env.TRAFFIC_DB.prepare(totals).bind(start - duration, start - 1),
      env.TRAFFIC_DB.prepare(
        'SELECT CAST((minute - ?) / ? AS INTEGER) AS slot, event, SUM(total) AS total ' +
        'FROM traffic WHERE minute BETWEEN ? AND ? GROUP BY slot, event'
      ).bind(start, interval, start, minute),
      env.TRAFFIC_DB.prepare(
        "SELECT COALESCE(SUM(total), 0) AS total FROM traffic WHERE minute BETWEEN ? AND ? AND event = 'view'"
      ).bind(minute - 4, minute),
    ]);
    const site = await readSite(env.TRAFFIC_DB);
    return Response.json({
      products: site.products.map(({ id, name, category }) => ({ id, name, category })),
      start, interval, slots: duration / interval,
      current: current.results, previous: previous.results, timeline: timeline.results,
      recent: recent.results[0].total, updatedAt: now,
    });
  } catch {
    return Response.json({ error: 'As métricas estão temporariamente indisponíveis.' }, { status: 503 });
  }
}
