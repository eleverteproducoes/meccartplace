export const MARKET_PREVIEW='https://feature-control-theme.meccartplace.pages.dev';
export const MARKET_PILOT='perfumes-arabes-br';
const BCB='https://api.bcb.gov.br/dados/serie/bcdata.sgs.1/dados/ultimos/5?formato=json';
const TREND_RSS='https://trends.google.com/trending/rss?geo=BR';
const DAY=86400000;
const WEEK=7*DAY;
const clean=(s,n)=>typeof s==='string'?s.normalize('NFKC').trim().replace(/\s+/gu,' ').slice(0,n):'';
const norm=s=>clean(s,150).normalize('NFD').replace(/\p{M}/gu,'').toLowerCase();
const slug=s=>norm(s).replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
export const enabled=env=>env?.MARKET_RADAR_PREVIEW==='1'&&env?.MELI_OAUTH_ORIGIN===MARKET_PREVIEW;
export const term=s=>{const t=clean(s,72);return /^[\p{L}\p{N}][\p{L}\p{N} -]{1,71}$/u.test(t)?t:'';};
export const dateKey=ms=>new Date(ms).toISOString().slice(0,10);
function dateMs(s){if(typeof s!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(s))return NaN;const n=Date.parse(s+'T00:00:00Z');return Number.isFinite(n)&&dateKey(n)===s?n:NaN;}
export const firstFullWeek=now=>dateMs(dateKey(now))+(7-new Date(now).getUTCDay())*DAY;
const idOk=id=>typeof id==='string'&&/^[a-z0-9][a-z0-9-]{1,100}$/.test(id);
const trendUrl=(f,now)=>'https://trends.google.com/trends/explore?'+new URLSearchParams({geo:'BR',date:dateKey(f.start-48*WEEK)+' '+dateKey(Math.min(now,f.due+WEEK)),q:f.term_a+','+f.term_b,hl:'pt-BR'});
export const publicSources=Object.freeze([
 {title:'GDELT · índice de notícias',url:'https://www.gdeltproject.org/data.html',role:'Descoberta de cobertura, não prova de demanda'},
 {title:'Common Crawl · arquivo da web',url:'https://www.commoncrawl.org/url-index',role:'Consulta histórica por URL; não copiamos páginas em massa'},
 {title:'Google Trends · Em alta no Brasil',url:'https://trends.google.com/trending?geo=BR',role:'Descoberta de temas novos fora do catálogo, sem medir venda'},
 {title:'Google Trends · exportar CSV',url:'https://support.google.com/trends/answer/4365538?hl=pt-BR',role:'Interesse relativo, não unidades vendidas'},
 {title:'Comex Stat · importações',url:'https://comexstat.mdic.gov.br/pt/geral',role:'Oferta agregada por categoria e origem, não estoque do varejo'},
 {title:'Banco Central · dólar comercial, venda',url:BCB,role:'Contexto de custo para importados, não previsão de preço'},
]);
export const pilotTitle='Perfumes árabes vão ganhar interesse relativo no Brasil?';
export function makeForecast(body,now){
 const title=clean(body?.title,160),a=term(body?.a),b=term(body?.b);
 if(title.length<10||!a||!b||norm(a)===norm(b))return null;
 const start=firstFullWeek(now);
 return {title,term_a:a,term_b:b,start,due:start+4*WEEK,created:now};
}
// Single, simultaneous export in BR. No merging of files normalized independently.
export function parseTrends(text,f){
 if(typeof text!=='string'||text.length>24000)throw Error('Use um único CSV semanal do Google Trends de até 24 KB.');
 const lines=text.replace(/^\uFEFF/,'').trim().split(/\r?\n/).filter(s=>s.trim());
 const header=lines.findIndex(s=>/^"?(?:semana|week)"?[,;]/iu.test(s.trim()));
 if(header<0)throw Error('Exporte frequência semanal: o cabeçalho deve começar com Semana ou Week.');
 const delimiter=lines[header].includes(';')?';':',';
 const fields=s=>s.split(delimiter).map(v=>v.trim().replace(/^"([^"]*)"$/,'$1'));
 const [,a,b,extra]=fields(lines[header]);
 const matches=(v,w)=>{const m=clean(v,150).match(/^(.+?):\s*\((Brasil|Brazil)\)$/i);return !!m&&norm(m[1])===norm(w);};
 if(extra!==undefined||!matches(a,f.term_a)||!matches(b,f.term_b))
  throw Error('O CSV deve conter os dois termos desta hipótese, na ordem indicada, na mesma consulta para o Brasil.');
 const observed=new Map();
 for(const line of lines.slice(header+1)){
  const [date,first,second,more]=fields(line),at=dateMs(date);
  if(!Number.isFinite(at)||new Date(at).getUTCDay()!==0||more!==undefined||!(/^(?:<1|\d{1,3})$/.test(first||'')&&/^(?:<1|\d{1,3})$/.test(second||'')))
   throw Error('Arquivo inválido: use datas semanais de domingo e índices entre 0 e 100.');
  if(observed.has(date)||Number(first)>100||Number(second)>100)throw Error('O CSV contém semanas duplicadas ou índice acima de 100.');
  observed.set(date,{date,a:first==='<1'?0:Number(first),b:second==='<1'?0:Number(second)});
 }
 const rows=Array.from({length:4},(_,i)=>observed.get(dateKey(f.start+i*WEEK))||null);
 if(rows[0]===null&&rows[1]===null&&rows[2]===null&&rows[3]===null)throw Error('Nenhuma semana do arquivo pertence à janela desta hipótese.');
 return rows;
}
export function settleForecast(rows,f,now){
 if(now<f.due)return 'pending';
 if(rows?.length!==4||rows.some(r=>!r||r.a<1||r.b<1))return 'inconclusive';
 // Compare ratios by cross multiplication to avoid floating rounding creating fake increases.
 const rises=rows.slice(1).map((r,i)=>r.a*rows[i].b>rows[i].a*r.b);
 return rises.some((v,i)=>v&&rises[i+1])?'met':'not_met';
}
const txt=(value,max)=>clean(value,max).replace(/[\u202a-\u202e\u2066-\u2069]/g,'');
export function safeSource(raw){
 if(typeof raw!=='string'||raw.length>650||/[\s\\]/.test(raw))return '';
 let u;try{u=new URL(raw)}catch{return '';}
 if(u.protocol!=='https:'||u.username||u.password||u.port||!u.hostname.includes('.')||/^[\d.]+$/.test(u.hostname)||/\.(?:local|internal|localhost|test)$/i.test(u.hostname))return '';
 u.hash='';
 for(const key of [...u.searchParams.keys()])if(/^(?:utm_|ref$|fbclid$|gclid$)/i.test(key))u.searchParams.delete(key);
 return u.href;
}
export function newsRows(data){
 const urls=new Set(),titles=new Set(),rows=[];
 for(const item of (Array.isArray(data?.articles)?data.articles.slice(0,25):[])){
  const title=txt(item?.title,200),url=safeSource(item?.url),raw=String(item?.seendate||'').match(/^(\d{4})(\d{2})(\d{2})T/);
  const observed=raw?raw.slice(1).join('-'):'', key=norm(title).replace(/[^a-z0-9]/g,'');
  if(!url||key.length<12||!Number.isFinite(dateMs(observed))||urls.has(url)||titles.has(key))continue;
  urls.add(url);titles.add(key);
  rows.push({title,url,observed,domain:new URL(url).hostname});
 }
 return rows;
}
async function jsonSource(url,fetcher){
 const res=await fetcher(url,{headers:{Accept:'application/json'},signal:AbortSignal.timeout(7000),redirect:'error'});
 if(!res.ok)throw Error('HTTP '+res.status);
 const type=res.headers.get('Content-Type')||'';
 if(!/^(?:application\/json|text\/plain)(?:;|$)/i.test(type))throw Error('Formato não reconhecido');
 const raw=await res.text();
 if(raw.length>160000)throw Error('Resposta muito grande');
 return JSON.parse(raw);
}
export async function queryNews(topic,fetcher=fetch){
 if(!term(topic))throw Error('Tema inválido');
 const target=new URL('https://api.gdeltproject.org/api/v2/doc/doc');
 target.search=new URLSearchParams({query:'"'+term(topic)+'" sourcelang:portuguese',mode:'ArtList',format:'json',timespan:'1month',maxrecords:'15',sort:'DateDesc'});
 return newsRows(await jsonSource(target.href,fetcher));
}
export function parseTrendingRss(raw){
 if(typeof raw!=='string'||raw.length>250000||!/<rss\b/i.test(raw))throw Error('Feed não reconhecido');
 const rows=[],seen=new Set();
 const unescape=s=>s.replace(/&(amp|lt|gt|quot|apos);/g,(_,k)=>({amp:'&',lt:'<',gt:'>',quot:'"',apos:"'"}[k]));
 for(const m of raw.matchAll(/<item>([\s\S]*?)<\/item>/g)){
  const title=unescape(m[1].match(/<title>([^<>]{2,110})<\/title>/)?.[1]||'');
  const t=term(title);
  // Only product and commerce signals enter this panel; not headlines about unrelated incidents.
  const commercial=/\b(?:preco|varejo|supermercado|black friday|natal|presente|perfum\w*|smartphone|celular|tablet|headset|playstation|xbox|iphone|xiaomi|samsung|notebook|televis\w*|ecommerce|lancamento|promoc\w*|desconto|eletro\w*|audifonos|fone|air fryer|cosmetic\w*|skincare|smartwatch|loja\w*|mercado livre|shopee)\b/;
  if(!t||!commercial.test(norm(t))||/\b(?:ataque|atentado|massacre|tiroteio|explosao|ameaca|agressao|morte|suicidio|desastre)\b/.test(norm(t))||seen.has(norm(t)))continue;
  const time=Date.parse(m[1].match(/<pubDate>([^<>]{4,60})<\/pubDate>/)?.[1]||'');
  seen.add(norm(t));rows.push({title:t,date:Number.isFinite(time)?dateKey(time):''});
  if(rows.length===12)break;
 }
 return rows;
}
export async function queryTrending(fetcher=fetch){
 const res=await fetcher(TREND_RSS,{headers:{Accept:'application/rss+xml'},signal:AbortSignal.timeout(7000),redirect:'error'});
 if(!res.ok||!/(xml|text\/plain)/i.test(res.headers.get('Content-Type')||''))throw Error('Feed indisponível');
 return parseTrendingRss(await res.text());
}
export async function queryMacro(fetcher=fetch){
 const rows=await jsonSource(BCB,fetcher);
 if(!Array.isArray(rows))throw Error('Sem série de câmbio');
 return rows.flatMap(row=>{
  const m=String(row?.data).match(/^(\d\d)\/(\d\d)\/(\d{4})$/),v=Number(row?.valor);
  return m&&Number.isFinite(v)&&v>0?[{date:m[3]+'-'+m[2]+'-'+m[1],value:v}]:[];
 }).filter(x=>Number.isFinite(dateMs(x.date))).sort((a,b)=>b.date.localeCompare(a.date)).slice(0,5);
}
export async function ensureMarketRadar(db,now=Date.now()){
 await db.batch([
  db.prepare(`CREATE TABLE IF NOT EXISTS market_forecasts (
   id TEXT PRIMARY KEY,title TEXT NOT NULL,term_a TEXT NOT NULL,term_b TEXT NOT NULL,
   start INTEGER NOT NULL,due INTEGER NOT NULL,created INTEGER NOT NULL,status TEXT NOT NULL DEFAULT 'pending',
   series TEXT,measured_at INTEGER,settled_at INTEGER
  )`),
  db.prepare(`CREATE TABLE IF NOT EXISTS market_radar_sources (
   id TEXT PRIMARY KEY,next_at INTEGER NOT NULL,status TEXT NOT NULL,observed INTEGER,payload TEXT
  )`),
  db.prepare(`CREATE TABLE IF NOT EXISTS market_evidence (
   id TEXT PRIMARY KEY,forecast_id TEXT NOT NULL,kind TEXT NOT NULL,note TEXT NOT NULL,url TEXT NOT NULL,
   observed TEXT NOT NULL,created INTEGER NOT NULL, UNIQUE(forecast_id,kind,url,observed)
  )`),
 ]);
 const p=makeForecast({title:pilotTitle,a:'perfumes árabes',b:'perfumes masculinos'},now);
 await db.prepare(`INSERT OR IGNORE INTO market_forecasts(id,title,term_a,term_b,start,due,created) VALUES(?,?,?,?,?,?,?)`)
  .bind(MARKET_PILOT,p.title,p.term_a,p.term_b,p.start,p.due,now).run();
}
const decoded=(str,otherwise=null)=>{try{return JSON.parse(str??'null')??otherwise}catch{return otherwise;}};
export async function listMarketRadar(db,now=Date.now()){
 await ensureMarketRadar(db,now);
 const [{results:rows},{results:src},{results:evidence}]=await db.batch([
  db.prepare('SELECT * FROM market_forecasts ORDER BY created DESC LIMIT 40'),
  db.prepare('SELECT * FROM market_radar_sources ORDER BY id LIMIT 42'),
  db.prepare('SELECT * FROM market_evidence ORDER BY created DESC LIMIT 400'),
 ]);
 const sources=new Map(src.map(r=>[r.id,{status:r.status,observed:r.observed,nextAt:r.next_at,rows:decoded(r.payload,[])}]));
 return {forecasts:rows.map(r=>({...r,series:decoded(r.series),trendUrl:trendUrl(r,now),
   news:sources.get('news:'+r.id)||null,evidence:evidence.filter(e=>e.forecast_id===r.id)})),
  macro:sources.get('macro:usd')||null,trending:sources.get('trends:br')||null,sources:publicSources};
}
export async function createMarketForecast(db,body,now=Date.now()){
 const f=makeForecast(body,now);if(!f)return false;
 const key='f-'+slug(f.term_a).slice(0,32)+'-'+slug(f.term_b).slice(0,32)+'-'+dateKey(f.start);
 const r=await db.prepare(`INSERT OR IGNORE INTO market_forecasts (id,title,term_a,term_b,start,due,created)
  SELECT ?,?,?,?,?,?,? WHERE (SELECT COUNT(*) FROM market_forecasts)<40
   AND NOT EXISTS (SELECT 1 FROM market_forecasts WHERE LOWER(term_a)=LOWER(?) AND LOWER(term_b)=LOWER(?) AND start=?)`)
  .bind(key,f.title,f.term_a,f.term_b,f.start,f.due,f.created,f.term_a,f.term_b,f.start).run();
 return Boolean(r.meta.changes);
}
export async function saveMarketEvidence(db,body,now=Date.now()){
 const note=txt(body?.note,480),url=safeSource(body?.url);
 if(!idOk(body?.id)||!['fact','signal','against'].includes(body?.kind)||!url||note.length<10||
  !Number.isFinite(dateMs(body?.date))||dateMs(body.date)>now)return false;
 const r=await db.prepare(`INSERT OR IGNORE INTO market_evidence(id,forecast_id,kind,note,url,observed,created)
  SELECT ?, ?, ?, ?, ?, ?, ? WHERE EXISTS (SELECT 1 FROM market_forecasts WHERE id=?)
  AND (SELECT COUNT(*) FROM market_evidence WHERE forecast_id=?)<10`)
  .bind(crypto.randomUUID(),body.id,body.kind,note,url,body.date,now,body.id,body.id).run();
 return Boolean(r.meta.changes);
}
export async function importMarketSeries(db,id,csv,now=Date.now()){
 if(!idOk(id))return false;
 const f=await db.prepare('SELECT * FROM market_forecasts WHERE id=?').bind(id).first();
 if(!f||!['pending','inconclusive'].includes(f.status))return false;
 const rows=parseTrends(csv,f).map((r,i)=>f.start+(i+1)*WEEK<=now?r:null);
 if(rows.every(r=>!r))throw Error('O arquivo ainda não contém uma semana completa da janela.');
 const status=settleForecast(rows,f,now);
 const r=await db.prepare(`UPDATE market_forecasts SET series=?,measured_at=?,status=?,settled_at=?
  WHERE id=? AND status IN ('pending','inconclusive') AND COALESCE(measured_at,0)=?`)
  .bind(JSON.stringify(rows),now,status,status==='pending'?null:now,id,f.measured_at||0).run();
 return Boolean(r.meta.changes);
}
export async function checkMarketDue(db,now=Date.now()){
 const {results}=await db.prepare("SELECT id,due,series FROM market_forecasts WHERE status='pending' AND due<=? LIMIT 40").bind(now).all();
 for(const f of results){
  const status=settleForecast(decoded(f.series),f,now);
  await db.prepare("UPDATE market_forecasts SET status=?,settled_at=? WHERE id=? AND status='pending' AND series IS ?")
   .bind(status,now,f.id,f.series).run();
 }
}
async function saveSource(db,id,now,read,ttl=6*3600000){
 const r=await db.prepare(`INSERT INTO market_radar_sources(id,next_at,status) VALUES(?,?,'checking')
  ON CONFLICT(id) DO UPDATE SET next_at=excluded.next_at,status='checking' WHERE market_radar_sources.next_at<=?`)
  .bind(id,now+ttl,now).run();
 if(!r.meta.changes)return;
 try{
  const payload=await read();
  await db.prepare('UPDATE market_radar_sources SET status=?,observed=?,payload=? WHERE id=?')
   .bind(payload.length?'ok':'empty',now,JSON.stringify(payload),id).run();
 }catch{
  // Do not overwrite the last usable snapshot or confuse a failed source with no evidence.
  await db.prepare("UPDATE market_radar_sources SET status='unavailable' WHERE id=?").bind(id).run();
 }
}
export async function refreshMarketSignal(db,id,now=Date.now(),fetcher=fetch){
 if(!idOk(id))return false;
 const f=await db.prepare('SELECT term_a FROM market_forecasts WHERE id=?').bind(id).first();
 if(!f)return false;
 await Promise.all([saveSource(db,'news:'+id,now,()=>queryNews(f.term_a,fetcher)),saveSource(db,'macro:usd',now,()=>queryMacro(fetcher),12*3600000),saveSource(db,'trends:br',now,()=>queryTrending(fetcher))]);
 return true;
}
export async function tickMarketRadar(env,now=Date.now()){
 if(!enabled(env)||!env.TRAFFIC_DB)return;
 const db=env.TRAFFIC_DB;
 await ensureMarketRadar(db,now);
 await checkMarketDue(db,now);
 // One theme per tick, rotating by oldest read; no costed provider or burst across themes.
 const f=await db.prepare(`SELECT f.id FROM market_forecasts f LEFT JOIN market_radar_sources s ON s.id='news:'||f.id
  WHERE f.due>? AND COALESCE(s.next_at,0)<=? ORDER BY COALESCE(s.next_at,0),f.created LIMIT 1`)
  .bind(now,now).first();
 if(f)await refreshMarketSignal(db,f.id,now);
}
export async function researchMarketContext(env){
 if(!enabled(env)||!env.TRAFFIC_DB)return undefined;
 const {forecasts,macro}=await listMarketRadar(env.TRAFFIC_DB);
 return {rule:'São hipóteses internas, não fatos ou ordens. Não inferir venda, financiamento ou ativar campanha. Contagem de cobertura não equivale a demanda.',
  themes:forecasts.filter(f=>f.status==='pending').slice(0,4).map(f=>({tema:f.term_a,comparacao:f.term_b,prazo:dateKey(f.due),
   statusNoticiario:f.news?.status||'não consultado',dominiosDistintos:new Set(f.news?.rows.map(r=>r.domain)||[]).size,
   semanasComSerie:f.series?.filter(Boolean).length||0})),
  contextoCambial:macro?.status==='ok'?macro.rows[0]:null};
}
