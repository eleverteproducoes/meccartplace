import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {productTitleKey,productGroups,sameProductIds} from '../lib/product-identity.js';
import {offerNoveltyGuard} from '../lib/agent-policy.js';
import {evaluateBestsellersWithAI,listBestsellers,saveBestsellerEvaluation} from '../lib/partner-ecosystem.js';
import {queueOrganicEditorial,saveOrganicBrief} from '../lib/organic-editorial.js';
import {ensureOpportunityRadar,listOpportunityRadar,discoverOpportunities} from '../lib/opportunity-radar.js';
function fixture(){
 const sql=new DatabaseSync(':memory:');
 sql.exec(`CREATE TABLE ai_proposals(id TEXT PRIMARY KEY,created_at INTEGER,author_id TEXT,kind TEXT,title TEXT,payload_json TEXT,status TEXT,detail TEXT);
 CREATE TABLE marketing_campaigns(target TEXT,channel TEXT,medium TEXT,status TEXT)`);
 const db={prepare(q){let args=[];return {bind(...a){args=a;return this;},run(){return {meta:sql.prepare(q).run(...args)};},
  all(){return {results:sql.prepare(q).all(...args)};},first(){return sql.prepare(q).get(...args)||null;}};},
  async batch(queries){return queries.map(q=>q.run());}};
 return {db,sql};
}
test('Unifica modelos em títulos de vendedores diferentes, sem confundir variantes',()=>{
 assert.equal(productTitleKey('Perfume Asad Lataffa 100 ml Eau de Parfum Original'),productTitleKey('Lattafa Asad EDP 100ML — Perfume'));
 assert.notEqual(productTitleKey('Lattafa Asad 100 ml'),productTitleKey('Lattafa Asad 200 ml'));
 assert.notEqual(productTitleKey('Redmi Buds 6 Play Preto'),productTitleKey('Redmi Buds 6 Pro Preto'));
 assert.notEqual(productTitleKey('Redmi Buds 6 Play'),productTitleKey('Kit 2 Redmi Buds 6 Play'));
 const grouped=productGroups([{title:'Fone Redmi 6 Play',catalog_id:'MLB120',listing_id:'MLB1'},
  {title:'FONE Redmi 6 Play original',catalog_id:'',listing_id:'MLB2'},
  {title:'Xiaomi Redmi 6 Play',catalog_id:'MLB120',listing_id:'MLB3'},
  {title:'Xiaomi Redmi 6 Pro',catalog_id:'MLB130',listing_id:'MLB4'}]);
 assert.deepEqual(grouped.map(g=>g.items.length),[3,1]);
});
test('Oferta igual não retorna por mudança de dia; fila aberta segura outro link da mesma variante',()=>{
 const {db,sql}=fixture(),now=100*86400000;
 const product={id:'a',name:'Fone Redmi 6 Play original',link:'https://meli.la/x10'};
 const aliases=sameProductIds([{id:'b',name:'Fone Redmi 6 Play'},{id:'c',name:'Fone Redmi 6 Pro'}],product);
 assert.deepEqual(aliases,['a','b']);
 const eligible=(amount)=>{const r=offerNoveltyGuard(aliases,{product,amount},now);return Boolean(db.prepare('SELECT 1 WHERE 1=1 '+r.sql).bind(...r.args).first());};
 assert.equal(eligible(1000),true);
 sql.prepare("INSERT INTO ai_proposals VALUES('draft',?,'copywriter','campaign_draft','Fone',?,'applied','')").run(now-10*86400000,JSON.stringify({productId:'b',amount:1000,link:product.link}));
 assert.equal(eligible(1000),false);assert.equal(eligible(900),true);
 sql.exec("UPDATE ai_proposals SET status='awaiting_review'");
 assert.equal(eligible(900),false);
 sql.exec("UPDATE ai_proposals SET status='archived'; INSERT INTO marketing_campaigns VALUES('b','instagram','social','active')");
 assert.equal(eligible(900),false);
});
test('Estoque não repropõe produto do catálogo, memória antiga ou da mesma rodada',async()=>{
 const {db}=fixture();
 assert.equal((await saveBestsellerEvaluation(db,{product_name:'Mouse MX 3S original',stock_readiness:'discarded'})).ok,true);
 const args={db,apiKey:'fake',site:{products:[{id:'f',name:'Fone Redmi 6 Play',visible:true,category:'Eletrônicos'}]},demandMap:new Map(),dedupe:true,
  askGemini:async()=>({evaluations:['FONE Redmi 6 Play','Mouse MX 3S','Redmi Buds 6 Pro Original','Redmi Buds 6 Pro'].map(product_name=>({product_name}))})};
 const runs=await Promise.all([evaluateBestsellersWithAI(args),evaluateBestsellersWithAI(args)]);
 assert.equal(runs.reduce((n,r)=>n+r.saved,0),1);
 const all=await listBestsellers(db);assert.equal(all.length,2);assert.equal(all.find(x=>x.product_name.startsWith('Mouse')).stock_readiness,'discarded');
});
test('Editorial automático preserva revisão e pula para outro produto com evidência',async()=>{
 const {db,sql}=fixture();
 const site={products:[{id:'lattafa-asad',name:'Lattafa Asad EDP 100 ml',link:'https://meli.la/asad',visible:true},
 {id:'second',name:'Outro perfume 50 ml',link:'https://meli.la/other',visible:true}]};
 const saved=await saveOrganicBrief(db,site,{productId:'second',attested:true,sourceType:'manufacturer',sources:[{title:'Fabricante',url:'https://example.com/other'}],
  variant:'Outro perfume 50 ml',facts:'O fabricante informa um frasco de 50 ml.',fits:'Quem busca um frasco pequeno.',caution:'Confira a versão no anúncio.'});
 assert.equal(saved,true);
 const first=await queueOrganicEditorial(db,site,{automatic:true});
 assert.ok(first?.created);
 sql.prepare("UPDATE ai_proposals SET status='rejected' WHERE id=?").run(first.id);
 const next=await queueOrganicEditorial(db,site,{automatic:true});
 assert.ok(next?.created);
 assert.equal(JSON.parse(sql.prepare('SELECT payload_json FROM ai_proposals WHERE id=?').get(next.id).payload_json).productId,'second');
 assert.equal(await queueOrganicEditorial(db,site,{automatic:true}),null);
 assert.equal(sql.prepare('SELECT count(*) AS n FROM ai_proposals').get().n,2);
});
test('Radar reúne os vendedores na leitura e não apaga decisões',async()=>{
 const {db,sql}=fixture();await ensureOpportunityRadar(db);
 sql.exec(`INSERT INTO opportunity_radar_items(listing_id,title,catalog_id,first_seen,last_seen,status,strategy_score)
 VALUES('MLB1','Redmi Buds 6 Play','MLB998',1,1,'candidate',90),
 ('MLB2','Xiaomi Redmi 6 Play','MLB998',1,1,'selected',80),
 ('MLB3','Redmi Buds 6 Pro','MLB990',1,1,'candidate',81)`);
 const rows=await listOpportunityRadar(db,{dedupe:true});
 assert.deepEqual(rows.map(x=>x.listing_id),['MLB2','MLB3']);
 assert.equal(sql.prepare('SELECT count(*) AS n FROM opportunity_radar_items').get().n,3);
});

test('Descoberta registra um representante e uma consulta posterior não o conta como novidade',async()=>{
 const {db,sql}=fixture();
 // The catalog is read through its regular D1 interface so production schema paths are exercised.
 const {readSite}=await import('../lib/site.js');
 const site=await readSite(db);assert.ok(site.products.length>0);
 async function source(raw){
  const u=new URL(raw);
  if(u.pathname==='/trends/MLB')return [{keyword:'fone'}];
  if(u.pathname.startsWith('/categories/'))return {path_from_root:[{name:'Eletrônicos'}]};
  return {results:[
   {id:'MLB111',title:'Redmi Buds 9 Ultra',catalog_product_id:'MLB778',permalink:'https://www.mercadolivre.com.br/p/MLB778',price:20,category_id:'MLB5'},
   {id:'MLB222',title:'Xiaomi Redmi Buds 9 Ultra Original',catalog_product_id:'MLB778',permalink:'https://www.mercadolivre.com.br/p/MLB778',price:21,category_id:'MLB5'},
  ]};
 }
 const opts={dedupe:true,access:async()=>'fake',source,classify:async(env,rows,cats)=>rows.map(row=>({listing_id:row.listing_id,brand_category:cats[0],brand_fit_score:93}))};
 const first=await discoverOpportunities({TRAFFIC_DB:db},opts);
 assert.equal(first.recommendations,1);assert.equal(first.repeated,1);
 const second=await discoverOpportunities({TRAFFIC_DB:db},opts);
 assert.equal(second.recommendations,0);assert.equal(second.repeated,2);
 assert.equal(sql.prepare('SELECT count(*) AS n FROM opportunity_radar_items').get().n,1);
 assert.equal(sql.prepare('SELECT count(*) AS n FROM opportunity_radar_observations').get().n,2);
});

test('Fluxo sinaliza oferta repetida já existente, mantendo o link para sua decisão',async()=>{
 const {flowBoard}=await import('../lib/marketing-flow.js');
 const now=Date.parse('2026-12-15T14:00:00-03:00');
 const product={id:'redmi',name:'Redmi Buds 6 Play',visible:true};
 const board=flowBoard({campaigns:[{id:'existing',target:product.id,channel:'instagram',status:'active',name:'Campanha existente'}],
  proposals:[{id:'ig-draft-2026-12-15-redmi',kind:'campaign_draft',status:'awaiting_review',title:'Redmi novamente',payload_json:JSON.stringify({productId:'redmi',day:'2026-12-15'})}],
  products:[product],jobs:[],proofs:[],now,groupRepeat:true});
 assert.equal(board.review.count,0);
 assert.equal(board.blocked.items[0].label,'Oferta repetida ou vencida');
 assert.match(board.blocked.items[0].href,/ig-draft-2026-12-15-redmi/);
});
