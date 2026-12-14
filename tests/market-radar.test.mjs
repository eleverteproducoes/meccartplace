import assert from 'node:assert/strict';
import {test} from 'node:test';
import {DatabaseSync} from 'node:sqlite';
import {onRequestGet as page} from '../functions/admin/mercado-radar.js';
import {onRequestGet as priorities} from '../functions/admin/inteligencia.js';
import {onRequestGet,onRequestPost} from '../functions/admin/mercado-radar-data.js';
import { MARKET_PREVIEW, MARKET_PILOT, parseTrends, settleForecast, ensureMarketRadar, listMarketRadar,
 refreshMarketSignal, importMarketSeries, checkMarketDue, saveMarketEvidence, researchMarketContext,
 queryNews, parseTrendingRss, enabled, dateKey, makeForecast, createMarketForecast } from '../lib/market-radar.js';
const now=Date.parse('2026-12-14T21:25:00Z'), week=7*86400000,prod='https://meccartplace.pages.dev';
const seed={title:'Perfumes no Brasil',a:'perfumes árabes',b:'perfumes masculinos'};
function database(){
 const db=new DatabaseSync(':memory:');
 const prepare=(sql,args=[])=>({
  bind:(...p)=>prepare(sql,p),
  run:()=>({meta:db.prepare(sql).run(...args)}),
  all:()=>({results:db.prepare(sql).all(...args)}),
  first:()=>db.prepare(sql).get(...args),
 });
 return {db,d1:{prepare,batch:async list=>list.map(x=>x.all())}};
}
const csv=(f,seq=[25,30,35,32],b=[50,50,50,50])=>'Categoria: Todas as categorias\n\nSemana,perfumes árabes: (Brasil),perfumes masculinos: (Brasil)\n'
 +seq.map((x,i)=>dateKey(f.start+i*week)+','+x+','+b[i]).join('\n');
test('série conjunta BR, corte de semanas completas, contraponto quantitativo e ausência de dados',()=>{
 const f=makeForecast(seed,now),up=parseTrends(csv(f),f);
 assert.equal(dateKey(f.start),'2026-12-20');assert.equal(dateKey(f.due),'2027-01-17');
 assert.equal(settleForecast(up,f,f.due-1),'pending');assert.equal(settleForecast(up,f,f.due),'met');
 assert.equal(settleForecast(parseTrends(csv(f,[20,40,20,40]),f),f,f.due),'not_met');
 assert.equal(settleForecast(parseTrends(csv(f,[20,30,40,'<1']),f),f,f.due),'inconclusive');
 assert.equal(settleForecast(parseTrends(csv(f,[20,30,40]),f),f,f.due),'inconclusive');
 assert.throws(()=>parseTrends(csv(f).replace(/Brasil/g,'Portugal'),f),/mesma consulta para o Brasil/);
 assert.throws(()=>parseTrends(csv(f).replace('Semana','Dia'),f),/frequência semanal/);
 assert.throws(()=>parseTrends(csv(f).replace('perfumes árabes','celular'),f),/dois termos/);
 assert.throws(()=>parseTrends(csv(f).replace(',25,50',',101,50'),f),/100/);
});
test('coleta de notícias deduplica publicações iguais, só consulta o servidor oficial',async()=>{
 const rows=await queryNews('fones sem fio', async url=>{
  const u=new URL(url);assert.equal(u.hostname,'api.gdeltproject.org');assert.match(u.searchParams.get('query'),/^"fones sem fio"/);
  return Response.json({articles:[
   {title:'Chega um novo modelo da Xiaomi',url:'https://noticias.example/novo?utm_source=teste',seendate:'20261214T150000Z'},
   {title:'Chega um novo modelo da Xiaomi!',url:'https://outro.example/copia',seendate:'20261214T150000Z'},
   {title:'Site falso externo para teste',url:'javascript:alert(1)',seendate:'20261214T150000Z'},
  ]});
 });
 assert.equal(rows.length,1);assert.equal(rows[0].url,'https://noticias.example/novo');
});
test('hipóteses fora do catálogo, cache público, resolução e nenhum acesso a tabelas de vendas',async()=>{
 const {db,d1}=database();
 await ensureMarketRadar(d1,now);await ensureMarketRadar(d1,now);
 assert.equal((await listMarketRadar(d1,now)).forecasts.length,1);
 const fresh={title:'Recondicionados ganharão interesse?',a:'celular recondicionado',b:'celular novo'};
 assert.equal(await createMarketForecast(d1,fresh,now),true);
 assert.equal(await createMarketForecast(d1,fresh,now),false);
 const {forecasts}=await listMarketRadar(d1,now);
 const pilot=forecasts.find(x=>x.id===MARKET_PILOT);
 const evidence={id:pilot.id,kind:'against',url:'https://www.ibge.gov.br/teste',date:'2026-12-14',note:'A categoria do índice agrega produtos diferentes.'};
 assert.equal(await saveMarketEvidence(d1,evidence,now),true);
 assert.equal(await saveMarketEvidence(d1,evidence,now),false);
 let calls=0;
 const fetcher=async url=>{
  calls++;
  if(url.includes('trending/rss'))return new Response('<rss><channel><item><title>fone bluetooth</title><pubDate>Mon, 14 Dec 2026 15:00:00 GMT</pubDate></item></channel></rss>',{headers:{'Content-Type':'application/rss+xml'}});
  return url.includes('gdelt')?Response.json({articles:[]}):Response.json([{data:'14/12/2026',valor:'5.50'}]);
 };
 await refreshMarketSignal(d1,pilot.id,now,fetcher);
 await refreshMarketSignal(d1,pilot.id,now+100,fetcher);
 assert.equal(calls,3);
 assert.equal((await listMarketRadar(d1,now)).trending.rows[0].title,'fone bluetooth');
 assert.equal((await listMarketRadar(d1,now)).macro.rows[0].value,5.5);
 assert.equal((await listMarketRadar(d1,now)).forecasts.find(x=>x.id===pilot.id).news.status,'empty');
 await refreshMarketSignal(d1,pilot.id,now+24*3600000,async()=>new Response('',{status:503}));
 const view=await listMarketRadar(d1,now);
 assert.equal(view.macro.status,'unavailable');assert.equal(view.macro.rows[0].value,5.5);
 const ctx=await researchMarketContext({TRAFFIC_DB:d1,MARKET_RADAR_PREVIEW:'1',MELI_OAUTH_ORIGIN:MARKET_PREVIEW});
 assert.equal(ctx.themes.length,2);assert.equal(ctx.contextoCambial,null);
 await assert.rejects(importMarketSeries(d1,pilot.id,csv(pilot),now),/semana completa/);
 await checkMarketDue(d1,pilot.due);
 assert.equal((await listMarketRadar(d1,pilot.due)).forecasts.find(x=>x.id===pilot.id).status,'inconclusive');
 assert.equal(await importMarketSeries(d1,pilot.id,csv(pilot),pilot.due+1000),true);
 const resolved=(await listMarketRadar(d1,pilot.due)).forecasts.find(x=>x.id===pilot.id);
 assert.equal(resolved.status,'met');assert.equal(resolved.evidence.length,1);
 assert.equal(await importMarketSeries(d1,pilot.id,csv(pilot),pilot.due+2000),false);
 assert.deepEqual(db.prepare("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name").all().map(x=>x.name),
  ['market_evidence','market_forecasts','market_radar_sources']);
});
test('página, visibilidade no menu e gravações são do Preview',async()=>{
 const req=(origin,body,from=origin)=>new Request(origin+'/admin/mercado-radar',body?{
  method:'POST',body:JSON.stringify(body),headers:{'Content-Type':'application/json',Origin:from},
 }:{});
 assert.equal(enabled({MARKET_RADAR_PREVIEW:'1',MELI_OAUTH_ORIGIN:prod}),false);
 assert.equal(page({request:req(prod)}).status,404);
 assert.match(await page({request:req(MARKET_PREVIEW)}).text(),/Nova hipótese/);
 assert.doesNotMatch(await priorities({request:req(prod)}).text(),/mercado-radar/);
 assert.match(await priorities({request:req(MARKET_PREVIEW)}).text(),/mercado-radar/);
 assert.equal((await onRequestGet({request:req(prod)})).status,404);
 assert.equal((await onRequestPost({request:req(MARKET_PREVIEW,{action:'refresh'},prod)})).status,403);
 const env={TRAFFIC_DB:database().d1};
 const saved=await onRequestPost({request:req(MARKET_PREVIEW,{action:'create',title:'Fones sem fio no comércio',a:'fone bluetooth',b:'fone com fio'}),env});
 assert.equal(saved.status,200);assert.equal((await saved.json()).forecasts.length,2);
});

test('feed de tendências usa só termos de categorias de consumo e data oficial',()=>{
 const example='<rss><channel><item><title>fone bluetooth</title><pubDate>Mon, 14 Dec 2026 15:00:00 GMT</pubDate></item><item><title>notícias sem produto</title></item><item><title>ataque em loja</title></item><item><title>fone bluetooth</title></item></channel></rss>';
 assert.deepEqual(parseTrendingRss(example),[{title:'fone bluetooth',date:'2026-12-14'}]);
 assert.throws(()=>parseTrendingRss('<html>Erro</html>'),/reconhecido/);
});
