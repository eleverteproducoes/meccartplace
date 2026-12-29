import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {collectProduct,detectExecutor,runCollector,PREVIEW} from '../sync-precos.mjs';
import {extractCollectorPrice,listingIdentity,validateCollectorEvidence} from '../lib/collector-evidence.js';
import {onRequestGet as getSync,onRequestPost as postSync} from '../functions/api/sync-prices.js';
import {onRequestGet as getHealth} from '../functions/admin/collection-health.js';
import {onRequestGet as ofertas} from '../functions/admin/ofertas.js';
import {onRequestGet as approvals} from '../functions/admin/aprovacoes.js';
import {onRequestPost as erpPost} from '../functions/admin/erp-data.js';
import {readCollectionHealth,summarizeCollection} from '../lib/collection-health.js';
import {ensureErp,priceStatements} from '../lib/erp.js';
import {setAutomaticPrices} from '../lib/automatic-price-control.js';
const now=Date.now(),hour=3600000;
const sellerUrl='https://produto.mercadolivre.com.br/MLB-123456789-redmi';
const product={id:'redmi-buds-6-play',name:'Redmi Buds 6 Play preto',category:'Áudio',description:'Fone',visible:true,link:'https://meli.la/testredmi'};
const second={id:'apple-usb-c-20w',name:'Adaptador Apple USB-C 20W',category:'Celular',description:'Fonte',visible:true,link:'https://meli.la/testapple'};
const third={id:'lattafa-asad',name:'Lattafa Asad 100ml',visible:true,link:'https://meli.la/testasad'};
const hidden={id:'lattafa-yara',name:'Lattafa Yara',visible:false,link:'https://meli.la/testyara'};
const products=[product,second,third,hidden];
const offer={ '@type':'Offer',priceCurrency:'BRL',price:'113.91',availability:'https://schema.org/InStock',seller:{'@type':'Organization',name:'Loja Teste',aggregateRating:{ratingValue:'4.7',bestRating:5},isOfficial:true}};
const mainNode={'@type':'Product',name:'Xiaomi Redmi Buds 6 Play Preto',sku:'MLB123456789',color:'Preto',url:sellerUrl,aggregateRating:{ratingValue:5},offers:offer};
const html=(nodes=[mainNode],extra='')=>extra+'<script type="application/ld+json">'+JSON.stringify(nodes)+'</script>';
const payload=extractCollectorPrice(html(),product,sellerUrl);
const syncReq=(body,{mode='manual',key='test-key',origin=PREVIEW}={})=>new Request(origin+'/api/sync-prices',{method:body===undefined?'GET':'POST',headers:{'x-sync-key':key,'x-price-sync-mode':mode,'x-price-sync-protocol':'2','Content-Type':'application/json'},...(body!==undefined?{body:JSON.stringify(body)}:{})});
const okItem=()=>({id:product.id,link:product.link,...payload});
const failItem=()=>({id:second.id,link:second.link,error:'network_error'});
async function db(t,{migration=true}={}){
 const sql=new DatabaseSync(':memory:');t.after(()=>sql.close());
 sql.exec(readFileSync('infra/001-foundation.sql','utf8'));
 if(migration)sql.exec(readFileSync('infra/003-price-collection-preview.sql','utf8'));
 sql.prepare('INSERT INTO site_versions VALUES (?,?)').run(1,JSON.stringify({fields:{},products}));
 class Statement{
  constructor(q,args=[]){this.q=q;this.args=args}
  bind(...args){return new Statement(this.q,args)}
  async first(){return sql.prepare(this.q).get(...this.args)||null}
  async all(){return {results:sql.prepare(this.q).all(...this.args)}}
  async run(){return {meta:{changes:Number(sql.prepare(this.q).run(...this.args).changes)}}}
 }
 const d={prepare:q=>new Statement(q),async batch(stmts){sql.exec('BEGIN');try{const out=[];for(const s of stmts)out.push(/^\s*SELECT\b/i.test(s.q)?await s.all():await s.run());sql.exec('COMMIT');return out;}catch(e){sql.exec('ROLLBACK');throw e;}}};
 await ensureErp(d);sql.exec(readFileSync('infra/production-erp-price-review.sql','utf8'));
 return {sql,d,env:{TRAFFIC_DB:d,SYNC_PRICE_KEY:'test-key'}};
}
test('extração usa somente oferta JSON-LD de produto/anúncio coerente, sem card recomendado, parcela ou variante errada',()=>{
 assert.equal(payload.amount,11391);
 assert.deepEqual(payload.storeAudit,{partner:'mercadolivre',storeName:'Loja Teste',inStock:true,isOfficial:true,rating:4.7});
 assert.equal(validateCollectorEvidence(product,payload),'');
 const markup='<div class="poly-card">Redmi Buds <span class="andes-money-amount__fraction">9</span></div>';
 assert.equal(extractCollectorPrice(markup,product,sellerUrl).error,'price_not_found');
 const wrongTitle={...mainNode,name:'Redmi Buds 6 Play branco',color:'Branco'};
 assert.equal(extractCollectorPrice(html([wrongTitle]),product,sellerUrl).error,'variant_unconfirmed');
 assert.equal(extractCollectorPrice(html([{...mainNode,color:'Branco'}]),product,sellerUrl).error,'variant_unconfirmed');
 assert.equal(extractCollectorPrice(html([{...mainNode,sku:'MLB999999999'}]),product,sellerUrl).error,'listing_changed');
 assert.equal(extractCollectorPrice(html([mainNode],'<link rel="canonical" href="https://produto.mercadolivre.com.br/MLB-987654321-other">'),product,sellerUrl).error,'listing_changed');
 assert.equal(extractCollectorPrice(html([{...mainNode,offers:[offer,{...offer,price:'9.99'}]}]),product,sellerUrl).error,'ambiguous_offer');
 assert.equal(extractCollectorPrice(html([{...mainNode,offers:{...offer,availability:'OutOfStock'}}]),product,sellerUrl).error,'unavailable');
 assert.equal(extractCollectorPrice(html([{...mainNode,offers:{...offer,priceCurrency:'USD'}}]),product,sellerUrl).error,'ambiguous_offer');
 assert.equal(extractCollectorPrice(html(),{...product,expectedListing:'https://produto.mercadolivre.com.br/MLB-987654321-redmi'},sellerUrl).error,'listing_changed');
 assert.equal(listingIdentity('https://www.mercadolivre.com.br/social/abc?wid=MLB123456789'),null);
 const mag={id:second.id,link:'https://www.magazineluiza.com.br/carregador/p/abc123/ac/acgo/',name:second.name};
 const magNode={...mainNode,sku:'abc123',url:mag.link,color:'',name:'Apple Adaptador USB-C 20 W',offers:{...offer,seller:{name:'Magazine Teste'}}};
 assert.equal(extractCollectorPrice(html([magNode]),mag,mag.link).amount,11391);
 assert.equal(extractCollectorPrice(html([{...mainNode,sku:undefined,url:undefined}, {name:'Produto errado','@type':'Product',offers:offer}]),product,sellerUrl).amount,undefined);
 const catalog='https://www.mercadolivre.com.br/redmi/p/MLB987654321?pdp_filters=item_id%3AMLB123456789';
 assert.equal(listingIdentity(catalog).identity,'MLB-123456789');
});
test('redirect restrito, timeout seguro, detecção executor e coleta de lote incluindo falha',async()=>{
 assert.equal(detectExecutor('win32',{}),'windows');
 assert.equal(detectExecutor('android',{}),'termux');
 assert.equal(detectExecutor('linux',{PREFIX:'/data/data/com.termux/files/usr'}),'termux');
 assert.equal(detectExecutor('linux',{}),'other');
 const calls=[];
 const collected=await collectProduct(product,{fetcher:async(url,opts)=>{
  calls.push({url,opts});if(url===product.link)return new Response(null,{status:302,headers:{Location:sellerUrl}});
  return new Response(html(),{headers:{'Content-Type':'text/html'}});
 }});
 assert.equal(collected.amount,11391);
 assert.ok(calls.every(x=>x.opts.redirect==='manual'&&x.opts.signal&&!x.opts.headers['x-sync-key']));
 const blocked=await collectProduct(product,{fetcher:async()=>new Response(null,{status:302,headers:{Location:'https://evil.test/'}})});
 assert.equal(blocked.error,'redirect_invalid');
 const failed=await collectProduct(product,{fetcher:async()=>{throw Error('timeout');}});
 assert.equal(failed.error,'network_error');
 const posts=[],logs=[];
 const exit=await runCollector({args:['--auto'],env:{MECCART_SYNC_KEY:'secret',TERMUX_VERSION:'1'},platform:'linux',log:x=>logs.push(x),err:x=>logs.push(x),ask:()=>{throw Error('must not prompt')},fetcher:async(url,opts)=>{
  if(url===PREVIEW+'/api/sync-prices'){
   assert.equal(opts.headers['x-sync-key'],'secret');
   assert.equal(opts.headers['x-price-sync-mode'],'automatic');
   if(opts.method==='POST'){posts.push(JSON.parse(opts.body));return Response.json({ok:true,saved:1,failed:1,results:[{id:second.id,status:'error',code:'http_error',recorded:true}]});}
   return Response.json({protocol:2,products:[product,second]});
  }
  if(url===product.link)return new Response(null,{status:302,headers:{Location:sellerUrl}});
  if(url===sellerUrl)return new Response(html(),{headers:{'Content-Type':'text/html'}});
  return new Response('',{status:503});
 }});
 assert.equal(exit,0);assert.equal(posts.length,1);assert.equal(posts[0].executor,'termux');
 assert.equal(posts[0].items[0].amount,11391);assert.equal(posts[0].items[1].error,'http_error');
 assert.ok(logs.every(x=>!x.includes('secret')));
 let touched=0;
 const pause=await runCollector({args:['--auto'],env:{MECCART_SYNC_KEY:'secret'},log(){},fetcher:async()=>{touched++;return Response.json({paused:true,products:[]});}});
 assert.equal(pause,0);assert.equal(touched,1);
});
test('Preview v2 partial save, audit, per-executor receipt, failed attempt preserves timestamp and 409 approval lock',async t=>{
 const {sql,d,env}=await db(t);
 const list=await getSync({env,request:syncReq()});assert.equal((await list.json()).protocol,2);
 const result=await postSync({env,request:syncReq({protocol:2,executor:'termux',items:[okItem(),failItem(),{id:third.id,link:third.link,amount:1}]})});
 assert.equal(result.status,200);const data=await result.json();
 assert.equal(data.saved,1);assert.equal(data.failed,2);assert.equal(data.results[1].code,'network_error');
 assert.equal(sql.prepare('SELECT COUNT(*) n FROM offer_price_history').get().n,1);
 assert.equal(sql.prepare('SELECT reference_url FROM offer_price_sources').get().reference_url,'');
 assert.equal(sql.prepare('SELECT outcome_status FROM decision_logs').get().outcome_status,'pending');
 const decision=JSON.parse(sql.prepare('SELECT decision_json FROM decision_logs').get().decision_json);
 assert.equal(decision.executor,'termux');assert.equal(decision.collector,'win-collector');
 assert.equal(sql.prepare('SELECT trust_level FROM store_trust_audits').get().trust_level,'alta');
 assert.equal(sql.prepare("SELECT total FROM erp_sync WHERE source='termux'").get().total,1);
 const first=sql.prepare('SELECT valid_at FROM price_collection_attempts WHERE product_id=?').get(product.id).valid_at;
 assert.equal((await postSync({env,request:syncReq({protocol:2,executor:'termux',items:[{id:product.id,link:product.link,error:'network_error'}]})})).status,200);
 assert.equal(sql.prepare('SELECT valid_at,result FROM price_collection_attempts WHERE product_id=?').get(product.id).valid_at,first);
 assert.equal(sql.prepare('SELECT result FROM price_collection_attempts WHERE product_id=?').get(product.id).result,'error');
 const health=await readCollectionHealth(d);
 assert.equal(health.items.find(x=>x.id===product.id).checkedAt,first);
 assert.equal(health.items.find(x=>x.id===product.id).failed,true);
 assert.equal(health.counts.active,3);
 const erp=await erpPost({env,request:new Request(PREVIEW+'/admin/erp-data',{method:'POST',headers:{Origin:PREVIEW,'Content-Type':'application/json'},body:JSON.stringify({action:'approve_all_pricing'})})});
 assert.equal(erp.status,409);
 assert.equal((await postSync({env,request:syncReq({protocol:2,executor:'windows',items:[okItem()]},{key:'wrong'})})).status,401);
 await setAutomaticPrices(d,false);
 assert.equal((await postSync({env,request:syncReq({protocol:2,executor:'windows',items:[okItem()]},{mode:'automatic'})})).status,409);
 assert.equal(sql.prepare('SELECT COUNT(*) n FROM offer_price_history').get().n,1);
});
test('migration pending fails closed for robust collector; legacy protocol still works',async t=>{
 const {sql,env,d}=await db(t,{migration:false});
 const res=await getSync({env,request:syncReq()});assert.equal(res.status,409);
 const legacy=await postSync({env,request:syncReq({items:[{id:product.id,link:product.link,amount:11111}]})});
 assert.equal(legacy.status,200);
 const health=await readCollectionHealth(d);
 assert.equal(health.status,'migration_pending');
 assert.equal(health.items.find(x=>x.id===product.id).checkedAt,null);
 assert.equal(health.items.find(x=>x.id===product.id).status,'unverified');
 sql.exec(readFileSync('infra/003-price-collection-preview.sql','utf8'));
 sql.exec(readFileSync('infra/003-price-collection-preview.sql','utf8'));
 assert.equal((await getSync({env,request:syncReq()})).status,200);
 assert.equal((await getHealth({env,request:new Request('https://meccartplace.pages.dev/admin/collection-health')})).status,200);
});
test('health uses latest successful exact link only, thresholds are strict, never and failures separate',()=>{
 const ps=[...products,{id:'p-exact24',link:'x',visible:true},{id:'p-old25',link:'y',visible:true},{id:'p-never',link:'z',visible:true}];
 const row=(p,valid_at)=>({product_id:p.id,affiliate_link:p.link,raw_at:valid_at,valid_at});
 const history=[row(product,now-12*hour),row(second,now-13*hour),row(ps[4],now-24*hour),row(ps[5],now-25*hour),
  {...row(third,now-hour),affiliate_link:'https://meli.la/old'},row(hidden,now-100*hour)];
 const attempts=[{product_id:product.id,affiliate_link:product.link,valid_at:null,attempted_at:now-100,result:'error',error_code:'network_error',executor:'windows'}];
 const h=summarizeCollection(ps,{history,attempts,now});
 assert.deepEqual(h.counts,{active:6,over12h:3,over24h:1,never:2,noValid:2,failed:1});
 assert.equal(h.items.find(x=>x.id===product.id).checkedAt,now-12*hour);
 assert.equal(h.items.find(x=>x.id===product.id).over12h,false);
 assert.equal(h.items.find(x=>x.id==='p-exact24').over24h,false);
});
test('read health includes verified manual and official historic exact offers without renewing on failure/old link',async t=>{
 const {sql,d,env}=await db(t);await ensureErp(d);
 await d.batch(priceStatements(d,product,5000,'manual','erp-manual',now-25*hour));
 await d.batch(priceStatements(d,{...second,link:'https://meli.la/old'},4000,'manual','erp-manual',now-100));
 sql.exec('CREATE TABLE offer_monitor_daily(product_id TEXT,affiliate_link TEXT,day INTEGER,amount INTEGER,low INTEGER,high INTEGER,checked_at INTEGER,reference_url TEXT)');
 sql.prepare('INSERT INTO offer_monitor_daily VALUES(?,?,?,?,?,?,?,?)').run(second.id,second.link,1,3000,3000,3000,now-13*hour,second.link);
 sql.prepare("UPDATE automation_state SET status='error',finished=?,offers='{}' WHERE id=1").run(now);
 const r=await getHealth({env,request:new Request(PREVIEW+'/admin/collection-health')});
 assert.equal(r.status,200);const data=await r.json();
 assert.equal(data.counts.over12h,1);assert.equal(data.counts.over24h,1);assert.equal(data.counts.never,1);
 assert.equal(data.items.find(p=>p.id===second.id).checkedAt,null,'legacy monitor history is observation only in Preview');
 const legacy=await readCollectionHealth(d,now);assert.equal(legacy.items.find(p=>p.id===second.id).checkedAt,now-13*hour);
 for(const route of [ofertas,approvals]){
  const html=await (await route({request:new Request(PREVIEW+(route===ofertas?'/admin/ofertas':'/admin/aprovacoes?aba=erp#erp-decisions-tab'))})).text();
  assert.match(html,/Saúde da coleta de preços/);assert.match(html,/collection-health\.js/);
 }
});

test('individual D1 failure rolls back the price and the next product succeeds on Windows',async t=>{
 const {sql,env,d}=await db(t);await ensureErp(d);
 const listing='https://produto.mercadolivre.com.br/MLB-123456780-apple';
 const apple={...mainNode,name:'Apple USB-C Adaptador 20 W',color:'',sku:'MLB123456780',url:listing,offers:offer};
 const a=extractCollectorPrice(html([apple]),second,listing);
 assert.ok(a.amount);
 sql.exec("CREATE TRIGGER fail_fixture_price BEFORE INSERT ON offer_price_history WHEN NEW.product_id='redmi-buds-6-play' BEGIN SELECT RAISE(ABORT,'fixture failure'); END");
 const r=await postSync({env,request:syncReq({protocol:2,executor:'windows',items:[okItem(),{id:second.id,link:second.link,...a}]})});
 assert.equal(r.status,200);const result=await r.json();
 assert.equal(result.saved,1);assert.equal(result.failed,1);assert.equal(result.results[0].code,'save_failed');
 assert.equal(sql.prepare('SELECT COUNT(*) n FROM offer_price_history WHERE product_id=?').get(product.id).n,0);
 assert.equal(sql.prepare('SELECT COUNT(*) n FROM offer_price_history WHERE product_id=?').get(second.id).n,1);
 assert.equal(sql.prepare('SELECT valid_at FROM price_collection_attempts WHERE product_id=?').get(product.id).valid_at,null);
 assert.equal(sql.prepare("SELECT state FROM erp_sync WHERE source='windows'").get().state,'partial');
 assert.equal((await readCollectionHealth(d)).items.find(x=>x.id===second.id).status,'recent');
});

test('produção sem habilitação explícita pausa automático; legado manual continua pendente e protocolo 2 segue Preview',async t=>{
 const {sql,d,env}=await db(t);const origin='https://meccartplace.pages.dev';
 const automatic=await getSync({env,request:syncReq(undefined,{origin,mode:'automatic'})});assert.equal((await automatic.json()).paused,true);
 const legacy=await postSync({env,request:syncReq({items:[{id:product.id,link:product.link,amount:11391}]},{origin})});assert.equal(legacy.status,200);
 assert.equal(sql.prepare('SELECT outcome_status FROM decision_logs').get().outcome_status,'pending');
 assert.equal(sql.prepare('SELECT reference_url FROM offer_price_sources').get().reference_url,'');
 assert.equal((await postSync({env,request:syncReq({protocol:2,executor:'windows',items:[okItem()]},{origin})})).status,404);
 const health=await getHealth({env,request:new Request(origin+'/admin/collection-health')});assert.equal((await health.json()).paused,true);
});
