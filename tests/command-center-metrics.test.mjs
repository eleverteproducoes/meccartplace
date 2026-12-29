import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {timingSafeEqual} from 'node:crypto';
import {readCommandCenterMetrics} from '../lib/command-center-metrics.js';
import {sourceSummary,sourceCharts} from '../lib/traffic-source.js';
import {onRequest as route} from '../functions/admin/command-center-metrics.js';
import {onRequest as adminAuth} from '../functions/admin/_middleware.js';
import {PANEL_PREVIEW} from '../assets/panel-navigation-model.js';
import {networks} from '../assets/social-metric-model.js';

const now=Date.parse('2026-12-28T23:00:00-03:00');
const minute=Math.floor(now/60000),start=minute-7*1440+1;
const routePath='/admin/command-center-metrics';
const socialDDL=`CREATE TABLE social_metric_snapshots(fingerprint TEXT PRIMARY KEY,network TEXT NOT NULL,period_start TEXT NOT NULL,period_end TEXT NOT NULL,captured TEXT NOT NULL,recorded_at INTEGER NOT NULL,metrics_json TEXT NOT NULL,source TEXT NOT NULL)`;
const financeDDL=`CREATE TABLE finance_entries (id TEXT PRIMARY KEY, kind TEXT NOT NULL, category TEXT NOT NULL,description TEXT NOT NULL,amount INTEGER NOT NULL CHECK(amount>0),status TEXT NOT NULL,event_date TEXT NOT NULL,cash_date TEXT,created INTEGER NOT NULL,updated INTEGER NOT NULL,version INTEGER NOT NULL DEFAULT 1)`;
function db(t,{traffic=true,sources=true,social=true,finance=true,fail=()=>false}={}){
 const sql=new DatabaseSync(':memory:');t.after(()=>sql.close());
 if(traffic)sql.exec(readFileSync(new URL('../infra/001-foundation.sql',import.meta.url),'utf8'));
 if(sources)sql.exec(readFileSync(new URL('../infra/002-traffic-sources-preview.sql',import.meta.url),'utf8'));
 if(social)sql.exec(socialDDL);
 if(finance)sql.exec(financeDDL);
 const queries=[];
 const source=(prefix,data)=>sql.prepare('INSERT INTO '+prefix+' VALUES('+data.map(()=>'?').join(',')+')').run(...data);
 const snap=(id,net,from,to,values,{captured='2026-12-28',recordedAt=now-10000,sourceName=networks[net]?.source}={})=>source('social_metric_snapshots',[id,net,from,to,captured,recordedAt,JSON.stringify(values),sourceName]);
 const entry=(id,status,amount,cashDate,kind='commission',eventDate='2026-12-20')=>source('finance_entries',[id,kind,kind==='expense'?'Marketing':'Mercado Livre','fixture',amount,status,eventDate,cashDate,now-2000,now-1000,1]);
 class Statement{
  constructor(query,args=[]){this.query=query;this.args=args;}
  bind(...args){return new Statement(this.query,args);}
  async first(){if(fail(this.query))throw Error('fixture read failed');return sql.prepare(this.query).get(...this.args)||null;}
  async all(){if(fail(this.query))throw Error('fixture read failed');return {results:sql.prepare(this.query).all(...this.args),success:true};}
  async run(){throw Error('Unexpected mutation');}
 }
 const d={prepare(query){assert.match(query,/^\s*SELECT\b/i,'GET may only prepare SELECT statements');queries.push(query);return new Statement(query);},async batch(statements){return Promise.all(statements.map(s=>s.all()));}};
 return {sql,d,queries,snap,entry,source};
}
function assertMetric(x){
 assert.deepEqual(Object.keys(x).sort(),['coverage','from','note','observedAt','source','state','to','unit','value'].sort());
 assert.ok(['ok','stale','unavailable','blocked'].includes(x.state));
 assert.ok(['count','cents'].includes(x.unit));
 if(['unavailable','blocked'].includes(x.state))assert.equal(x.value,null);else assert.ok(Number.isSafeInteger(x.value)&&x.value>=0);
 assert.equal(typeof x.note,'string');assert.equal(typeof x.coverage,'string');
}
test('empty real tables: explicit zero of logged traffic, other missing evidence stays null',async t=>{
 const {d,queries,sql}=db(t);
 const schemaBefore=sql.prepare('SELECT name,sql FROM sqlite_master ORDER BY name').all();
 const result=await readCommandCenterMetrics(d,now);
 assert.equal(result.version,1);assert.equal(result.observedAt,now);
 for(const x of Object.values(result.metrics))assertMetric(x);
 assert.equal(result.metrics.views.state,'unavailable');assert.equal(result.metrics.views.value,null);
 assert.equal(result.metrics.commissionReceived.state,'unavailable');assert.equal(result.metrics.commissionReceived.value,null);
 assert.equal(result.metrics.purchases.value,null);
 assert.equal(result.metrics.attributedClicks.state,'ok');assert.equal(result.metrics.attributedClicks.value,0);
 assert.equal(result.trend.value,0);assert.equal(result.trend.points.length,8);assert.ok(result.trend.points.every(x=>x.clicks===0&&x.attributed===0));
 assert.match(result.metrics.attributedClicks.note,/Zero significa nenhum evento registrado/);
 assert.equal(queries.length,3,'one social, one combined traffic, one finance query');
 assert.deepEqual(sql.prepare('SELECT name,sql FROM sqlite_master ORDER BY name').all(),schemaBefore);
});
test('social latest exact common window, latest capture per network, distinct profiles excluded and real zero',async t=>{
 const {d,snap}=db(t);
 snap('ig-old-time','instagram','2026-12-23','2026-12-28',{views:80},{recordedAt:now-20000});
 snap('ig-new','instagram','2026-12-23','2026-12-28',{views:100});
 snap('fb','facebook','2026-12-23','2026-12-28',{views:0});
 snap('wa','whatsapp','2026-12-23','2026-12-28',{views:99});
 snap('youtube-other-profile','youtube','2026-12-23','2026-12-28',{views:900});
 snap('tiktok-other-profile','tiktok','2026-12-23','2026-12-28',{views:800});
 snap('fb-other-window','facebook','2026-12-22','2026-12-28',{views:1234});
 const {views}= (await readCommandCenterMetrics(d,now)).metrics;
 assertMetric(views);assert.equal(views.state,'ok');assert.equal(views.value,100);
 assert.equal(views.from,'2026-12-23');assert.equal(views.to,'2026-12-28');assert.match(views.coverage,/2\/2/);assert.doesNotMatch(views.coverage,/parcial/);
 assert.match(views.note,/Instagram.*Facebook|Facebook.*Instagram/);
 assert.doesNotMatch(views.note,/YouTube|WhatsApp/);
 assert.equal(views.observedAt,now-10000);assert.match(views.note,/registro interno mais antigo/);
});
test('newest window has no views: never silently substitute an older report',async t=>{
 const {d,snap}=db(t);
 snap('old','facebook','2026-12-16','2026-12-24',{views:400});
 snap('new','facebook','2026-12-22','2026-12-28',{clicks:4});
 snap('old-same-window','facebook','2026-12-22','2026-12-28',{views:900},{recordedAt:now-20000});
 const {views}=(await readCommandCenterMetrics(d,now)).metrics;
 assert.equal(views.state,'unavailable');assert.equal(views.value,null);assert.equal(views.to,'2026-12-28');
});
test('social stale historical values explained; invalid or conflicting observations cannot count',async t=>{
 const {d,snap}=db(t);
 snap('old','facebook','2026-12-15','2026-12-25',{views:10});
 snap('ig-one','instagram','2026-12-15','2026-12-25',{views:7});
 snap('ig-two','instagram','2026-12-15','2026-12-25',{views:8});
 snap('bad-origin','facebook','2026-12-15','2026-12-25',{views:1000},{sourceName:'Inventado',recordedAt:now-20000});
 snap('bad-type','tiktok','2026-12-15','2026-12-25',{views:'1000'});
 const {views}=(await readCommandCenterMetrics(d,now)).metrics;
 assert.equal(views.state,'stale');assert.equal(views.value,10);assert.match(views.note,/Facebook/);assert.match(views.coverage,/1\/2.*parcial/);
});
test('bounded social query never claims coverage when recent rows truncated',async t=>{
 const {d,snap}=db(t);
 for(let i=0;i<151;i++)snap('row-'+i,'facebook','2026-12-20','2026-12-28',{views:i},{recordedAt:now-20000+i});
 const {views}=(await readCommandCenterMetrics(d,now)).metrics;
 assert.equal(views.value,150);assert.match(views.coverage,/150 relatórios recentes/);
});
test('seven-day output click totals and chart reconcile the existing source contract, exclude views and out-of-window events',async t=>{
 const {d,source,queries}=db(t);
 const event='redmi-buds-6-play';
 source('traffic',[start,event,2]);source('traffic_by_source',[start,event,'bio',1]);
 source('traffic',[minute,event,6]);source('traffic_by_source',[minute,event,'direto',2]);source('traffic_by_source',[minute,event,'ig_reels',2]);
 source('traffic',[start-1,event,100]);source('traffic_by_source',[start-1,event,'whatsapp',100]);
 source('traffic',[minute+1,event,200]);source('traffic_by_source',[minute+1,event,'vitrine',200]);
 source('traffic',[minute,'view',800]);source('traffic_by_source',[minute,'view','bio',800]);
 const actual=await readCommandCenterMetrics(d,now);
 assert.equal(queries.length,3,'one bounded read per table incl compound traffic read');
 const expected=await sourceSummary(d,now,7),charts=await sourceCharts(d,now,7);
 assert.equal(actual.metrics.attributedClicks.state,'ok');assert.equal(actual.metrics.attributedClicks.value,expected.attributed);assert.equal(expected.attributed,5);
 assert.equal(actual.trend.value,expected.total);assert.equal(expected.total,8);
 assert.deepEqual(actual.trend.points.filter(x=>x.clicks>0),charts.daily.map(({day,clicks,attributed})=>({day,clicks,attributed})));
 assert.match(actual.metrics.attributedClicks.note,/não atribuição de post, compra ou pessoa única/);
});
test('migration absent or attribution exceeds daily baseline: never show fake zeros or inconsistent totals',async t=>{
 const absent=db(t,{sources:false});
 absent.source('traffic',[minute,'redmi',9]);
 let out=await readCommandCenterMetrics(absent.d,now);
 assert.equal(out.metrics.attributedClicks.state,'unavailable');assert.equal(out.metrics.attributedClicks.value,null);assert.deepEqual(out.trend.points,[]);
 const mismatch=db(t);
 mismatch.source('traffic',[minute,'redmi',1]);mismatch.source('traffic_by_source',[minute,'redmi','bio',2]);
 out=await readCommandCenterMetrics(mismatch.d,now);
 assert.equal(out.metrics.attributedClicks.state,'blocked');assert.equal(out.metrics.attributedClicks.value,null);assert.deepEqual(out.trend.points,[]);
});
test('commission is only cash dated received with value; linked commissions are not distinct orders',async t=>{
 const {d,sql,entry}=db(t);
 entry('first','received',500,'2026-12-22');entry('today','received',300,'2026-12-28');
 entry('old','received',900,'2026-12-21');entry('estimate','estimated',800,null);entry('approved','approved',700,null);
 entry('expense','paid',900,'2026-12-28','expense');entry('cancelled','cancelled',200,null);
 sql.exec("CREATE TABLE affiliate_commissions (partner TEXT,reference_hash TEXT,label TEXT,status TEXT,amount_cents INTEGER,reported_on TEXT,updated_at INTEGER,PRIMARY KEY(partner,reference_hash)); INSERT INTO affiliate_commissions VALUES('mercadolivre','hash','test','approved',1500,'2026-12-28',1)");
 const out=await readCommandCenterMetrics(d,now);
 assertMetric(out.metrics.commissionReceived);assert.equal(out.metrics.commissionReceived.value,800);assert.equal(out.metrics.commissionReceived.from,'2026-12-22');
 assert.equal(out.metrics.commissionReceived.to,'2026-12-28');assert.match(out.metrics.commissionReceived.coverage,/2 lançamento/);
 assert.equal(out.metrics.purchases.state,'unavailable');assert.equal(out.metrics.purchases.value,null);
});
test('per-source error isolation, malformed commission blocked, no write fallback',async t=>{
 const a=db(t,{social:false,fail:q=>q.includes('traffic_by_source')});a.entry('r','received',123,'2026-12-28');
 let out=await readCommandCenterMetrics(a.d,now);
 assert.equal(out.metrics.views.value,null);assert.equal(out.metrics.attributedClicks.value,null);assert.equal(out.metrics.commissionReceived.value,123);
 const b=db(t);b.entry('invalid','received',1e9,'2026-12-28');
 out=await readCommandCenterMetrics(b.d,now);
 assert.equal(out.metrics.commissionReceived.state,'blocked');assert.equal(out.metrics.commissionReceived.value,null);assert.equal(out.metrics.attributedClicks.value,0);
});
test('GET route only, Preview origin exact, third-party origin denied, no-store and no schema writes',async t=>{
 const {d,queries}=db(t);
 const env={TRAFFIC_DB:d};
 for(const url of ['https://meccartplace.pages.dev','https://example.test','https://feature-control-theme.meccartplace.pages.dev.evil.test']){
  const r=await route({request:new Request(url+routePath),env});assert.equal(r.status,404);assert.equal(r.headers.get('Cache-Control'),'no-store');
 }
 for(const method of ['POST','PUT','DELETE','HEAD'])assert.equal((await route({request:new Request(PANEL_PREVIEW+routePath,{method}),env})).status,405);
 assert.equal((await route({request:new Request(PANEL_PREVIEW+routePath,{headers:{Origin:'https://example.test'}}),env})).status,403);
 assert.equal((await route({request:new Request(PANEL_PREVIEW+routePath,{headers:{'Sec-Fetch-Site':'cross-site'}}),env})).status,403);
 assert.equal(queries.length,0);
 const good=await route({request:new Request(PANEL_PREVIEW+routePath),env});assert.equal(good.status,200);assert.equal(good.headers.get('Cache-Control'),'no-store');assert.equal((await good.json()).version,1);assert.equal(queries.length,3);
 assert.equal((await route({request:new Request(PANEL_PREVIEW+routePath),env:{}})).status,503);
});
test('existing admin authentication blocks unauthorized JSON before the command-center read model',async t=>{
 const {d,queries}=db(t),env={TRAFFIC_DB:d,ADMIN_PASSWORD:'fixture-only-test-password-32-chars'};
 if(!crypto.subtle.timingSafeEqual){Object.defineProperty(crypto.subtle,'timingSafeEqual',{configurable:true,value:(a,b)=>timingSafeEqual(Buffer.from(a),Buffer.from(b))});t.after(()=>{delete crypto.subtle.timingSafeEqual;});}
 function request(authorization){return new Request(PANEL_PREVIEW+routePath,{headers:{Accept:'application/json',...(authorization?{Authorization:authorization}:{})}});}
 const invoke=req=>adminAuth({request:req,env,next:()=>route({request:req,env}),data:{}});
 assert.equal((await invoke(request())).status,401);assert.equal(queries.length,0);
 const auth='Basic '+btoa('admin:'+env.ADMIN_PASSWORD);const response=await invoke(request(auth));
 assert.equal(response.status,200);assert.equal((await response.json()).version,1);assert.equal(queries.length,3);
});
