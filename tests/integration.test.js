import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync,readdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { initialSite } from '../lib/defaults.js';
import { validSite,readSite } from '../lib/site.js';
import { reorderMain } from '../lib/page-layout.js';
import { validBrand,brandCSS } from '../assets/brand-model.js';
import { parseCSV,assessImport } from '../assets/import-model.js';
import { backupOf,parseBackup,ensureAudit } from '../lib/security.js';
import { createEntry,transitionEntry,ensureFinance,financeData } from '../lib/finance.js';
import { summarize,cents,today } from '../assets/finance-model.js';
import { ensureMarketing,saveCampaign,recordCampaign,marketingData } from '../lib/marketing.js';
import { ensureJobs,setRule,runJob,jobStatus } from '../lib/jobs.js';
import { collect } from '../lib/intelligence.js';
import { onRequest as middleware,publicPath } from '../functions/_middleware.js';
import { onRequest as adminAuth } from '../functions/admin/_middleware.js';
import { onRequestPut } from '../functions/admin/site.js';

function db(){
 const sqlite=new DatabaseSync(':memory:');
 sqlite.exec(readFileSync('infra/001-foundation.sql','utf8'));
 class Statement{
  constructor(sql,args=[]){this.sql=sql;this.args=args}
  bind(...args){return new Statement(this.sql,args)}
  async first(){return sqlite.prepare(this.sql).get(...this.args)??null}
  async all(){return {results:sqlite.prepare(this.sql).all(...this.args)}}
  async run(){return {meta:{changes:Number(sqlite.prepare(this.sql).run(...this.args).changes)}}}
 }
 return {prepare:s=>new Statement(s),async batch(stmts){sqlite.exec('BEGIN');try{const out=[];for(const s of stmts){const statement=sqlite.prepare(s.sql);out.push(/^\s*SELECT\b/i.test(s.sql)?{results:statement.all(...s.args)}:{meta:{changes:Number(statement.run(...s.args).changes)}});}sqlite.exec('COMMIT');return out}catch(e){sqlite.exec('ROLLBACK');throw e}},close:()=>sqlite.close()};
}
test('default catalog, brand and real template reorder',()=>{
 const site={revision:0,...initialSite};
 assert.ok(validSite(site));assert.ok(validBrand(site.fields));
 assert.ok(brandCSS(site.fields).includes('body[data-store-theme]'));
 const html=readFileSync('index.html','utf8'), reordered=reorderMain(html,'about,how,featured,catalog');
 assert.notEqual(reordered,html);
 assert.ok(reordered.indexOf('id="sobre"')<reordered.indexOf('id="categorias"'));
 assert.equal(reorderMain(html,'bad'),html);
});
test('CSV imports quoted fields and blocks duplicates',()=>{
 const rows=parseCSV('nome;categoria;descricao;imagem;link;visivel\nPerfume;;"Descrição; teste";https://images.unsplash.com/a;https://meli.la/abc;sim');
 assert.equal(rows[0].product.category,'Perfumes');
 assert.equal(assessImport(rows,[])[0].status,'ready');
 assert.equal(assessImport(rows,[rows[0].product])[0].status,'duplicate');
});
test('security: preserve route CSP and block repository paths',async()=>{
 assert.equal(publicPath('/lib/defaults.js'),false);
 assert.equal(publicPath('/wrangler.toml'),false);
 assert.equal(publicPath('/index-backup.html'),false);
 const policy="default-src 'self'; style-src 'self' 'unsafe-inline'";
 const r=await middleware({request:new Request('https://example.test/admin'),next:async()=>new Response('admin',{headers:{'Content-Security-Policy':policy}})});
 assert.equal(r.headers.get('Content-Security-Policy'),policy);
 const blocked=await middleware({request:new Request('https://example.test/lib/defaults.js'),next:()=>{throw Error('must not serve')}});
 assert.equal(blocked.status,404);
 const unauthorized=await adminAuth({request:new Request('https://example.test/admin'),env:{ADMIN_PASSWORD:'x'.repeat(40)},next:()=>{throw Error('must not serve')}});
 assert.equal(unauthorized.status,401);
});
test('site publication, audit and backup roundtrip',async()=>{
 const d=db();try{
 const site=await readSite(d);assert.equal(site.revision,0);
 const changed={...site,fields:{...site.fields,headline:'Teste de integração'}};
 const request=new Request('https://example.test/admin/site',{method:'PUT',headers:{Origin:'https://example.test','Content-Type':'application/json','Content-Length':String(Buffer.byteLength(JSON.stringify(changed)))},body:JSON.stringify(changed)});
 const result=await onRequestPut({request,env:{TRAFFIC_DB:d}});assert.equal(result.status,200);
 const current=await readSite(d);assert.equal(current.revision,1);
 assert.equal(current.fields.headline,'Teste de integração');
 assert.ok((await d.prepare('SELECT published_at FROM publication_audit WHERE revision=1').first()).published_at);
 assert.equal(parseBackup(backupOf(current),2).revision,2);
 }finally{d.close()}
});
test('finance: approval is not cash; paid and received are cash',async()=>{
 const d=db();try{await ensureFinance(d);const day=today(),month=day.slice(0,7),id=crypto.randomUUID();
 const commission={kind:'commission',category:'Mercado Livre',description:'Comissão',amount:cents('100,00'),status:'estimated',event_date:day,cash_date:null};
 assert.ok(await createEntry(d,commission,id));assert.ok(await transitionEntry(d,id,1,'approved',null));
 assert.equal(summarize((await financeData(d,month)).entries,month).received,0);
 assert.ok(await transitionEntry(d,id,2,'received',day));assert.equal(await transitionEntry(d,id,2,'cancelled',null),false);
 assert.ok(await createEntry(d,{kind:'expense',category:'Domínio',description:'Despesa',amount:2500,status:'paid',event_date:day,cash_date:day},crypto.randomUUID()));
 const data=await financeData(d,month);assert.equal(summarize(data.entries,month).net,7500);assert.equal(data.history.length,4);
 }finally{d.close()}
});
test('campaign attribution only for active campaigns',async()=>{
 const d=db();try{await ensureMarketing(d);
 const c={id:'c-'+'a'.repeat(24),name:'Teste',channel:'instagram',medium:'social',status:'active',date:today(),caption:'',target:'catalog'};
 assert.ok(await saveCampaign(d,c,0));await recordCampaign(d,c.id,'view');await recordCampaign(d,c.id,'lattafa-asad');
 assert.ok(await saveCampaign(d,{...c,status:'paused'},1));await recordCampaign(d,c.id,'view');
 const s=await marketingData(d,7);assert.equal(s.views,1);assert.equal(s.clicks,1);
 }finally{d.close()}
});
test('job rules, backup and executive report integrate with D1 schema',async()=>{
 const d=db(),env={TRAFFIC_DB:d};try{await ensureJobs(d);
 assert.ok(await setRule(d,'offers',false,30));
 assert.ok(await runJob(env,'catalog'));assert.ok(await runJob(env,'backup'));assert.ok(await runJob(env,'report'));
 const s=await jobStatus(d);assert.equal(s.backups.length,1);assert.equal(s.history.length,3);assert.ok(s.history.every(r=>r.status==='ok'));
 const result=await collect(env);assert.ok(result.available.catalog);assert.equal(result.catalog.total,initialSite.products.length);assert.ok(result.alerts.some(a=>a.id==='worker'));
 assert.equal((await d.prepare('SELECT COUNT(*) AS total FROM intelligence_reports').first()).total,1);
 }finally{d.close()}
});
test('all administrative page renderers and referenced assets',async()=>{
 const pages=['index','editor','ofertas','automacoes','financeiro','marketing','seguranca','inteligencia'];
 for(const name of pages){const {onRequestGet}=await import('../functions/admin/'+name+'.js');const html=await (await onRequestGet()).text();assert.ok(html.includes('class="sidebar navbar"'),name);assert.ok(html.includes('admin-theme.js'),name);for(const m of html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g))assert.doesNotThrow(()=>readFileSync('.'+m[1]),name+': '+m[1]);}
});
