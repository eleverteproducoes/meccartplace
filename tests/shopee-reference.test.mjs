import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { scanShopeeCsv } from '../assets/shopee-reference-csv.js';
import { activeFeedRef, feedEnabled, feedImage, permittedImage, recordFeedMedia, referencePhotoValid, sanitizeFeedReference, saveFeedReference,stageFeedPhoto } from '../lib/shopee-reference.js';
import { onRequestGet,onRequestPost } from '../functions/admin/shopee-reference.js';
const listing='https://shopee.com.br/product/123456/876543';
const image='https://cf.shopee.com.br/file/sg-123-mock';
const product={id:'p-1',name:'Produto 100 ml',category:'Teste',description:'Frasco original',link:'https://s.shopee.com.br/example',visible:true,image:'/sample.webp'};
const head='itemid,product_link,title,shop_name,model_names,image_link,image_link_3,description\r\n';
const row=['876543',listing,'"Produto \"\"A\"\""','Loja A','"100 ml, rosa"',image,'','"Descrição\ncom quebra"\r\n'].join(',');
const file=contents=>new Blob([contents]);
function database(){
 const db=new DatabaseSync(':memory:');
 const api={prepare(sql){const p=db.prepare(sql);let args=[];const stmt={
  bind(...v){args=v;return stmt;},run(){return {meta:{changes:p.run(...args).changes}};},
  first(){return p.get(...args);},all(){return {results:p.all(...args)};}
 };return stmt;},batch(q){db.exec('BEGIN');try{const r=q.map(x=>x.run());db.exec('COMMIT');return r;}catch(e){db.exec('ROLLBACK');throw e;}}};
 db.exec(`CREATE TABLE media_library(id TEXT PRIMARY KEY);
 CREATE TABLE ai_proposals(id TEXT PRIMARY KEY,created_at INTEGER,author_id TEXT,kind TEXT,title TEXT,payload_json TEXT,status TEXT,detail TEXT)`);
 return {api,db};
}
test('lê CSV oficial com BOM, aspas, CRLF e quebras sem importar outros anúncios',async()=>{
 const r=await scanShopeeCsv(file('\ufeff'+head+row),listing);
 assert.equal(r.rows,1);
 assert.equal(r.reference.models,'100 ml, rosa');
 assert.equal(r.reference.title,'Produto "A"');
 assert.deepEqual(r.reference.images,[image]);
 await assert.rejects(scanShopeeCsv(file(head+row+row),listing),/duplicado/);
 await assert.rejects(scanShopeeCsv(file('itemid,image_link\n876543,x'),listing),/Feed 2/);
 assert.equal((await scanShopeeCsv(file(head+row),listing.replace('876543','31'))).reference,null);
});
test('não cruza lojas e não aceita caminhos fora do CDN oficial',async()=>{
 const r=(await scanShopeeCsv(file(head+row),listing)).reference;
 assert.equal(sanitizeFeedReference({...r,listing:listing.replace('123456','1')},product),null);
 assert.equal(feedImage('https://cf.shopee.com.br.evil.test/file/a'),'');
 assert.equal(feedImage('https://user@cf.shopee.com.br/file/a'),'');
 assert.equal(feedImage(image+'?private=1'),'');
 assert.equal(sanitizeFeedReference({...r,listing,images:['https://evil.test/a']},product),null);
 assert.equal(feedEnabled({SHOPEE_REFERENCE_PREVIEW:'1',MELI_OAUTH_ORIGIN:'https://meccartplace.pages.dev'}),false);
});
test('foto fica só como referência até conferir variante, permissão e WebP; proposta é única e versionada',async()=>{
 const {api,db}=database();
 const r=(await scanShopeeCsv(file(head+row),listing)).reference;
 await saveFeedReference(api,product,sanitizeFeedReference({...r,listing},product),100);
 const saved=await activeFeedRef(api,product);
 assert.equal(await stageFeedPhoto(api,[product],200),'');
 assert.equal(permittedImage(saved,{image,version:1,rights:'Autorização rastreável desta foto'}),null);
 const ok=permittedImage(saved,{image,version:1,rights:'Autorização rastreável desta foto',variantConfirmed:true});
 const hash='a'.repeat(64);
 assert.equal(await recordFeedMedia(api,product,saved,ok,hash),false);
 db.prepare('INSERT INTO media_library VALUES (?)').run(hash);
 assert.equal(await recordFeedMedia(api,product,saved,ok,hash),true);
 assert.equal(await recordFeedMedia(api,product,saved,ok,hash),false);
 assert.equal(await stageFeedPhoto(api,[{...product,link:'https://s.shopee.com.br/outro'}],200),'');
 assert.equal(await stageFeedPhoto(api,[product],200),product.name);
 assert.equal(await stageFeedPhoto(api,[product],201),'');
 const prop=db.prepare('SELECT * FROM ai_proposals').get(), photo=JSON.parse(prop.payload_json);
 assert.equal(prop.kind,'add_gallery_images');
 assert.equal(prop.status,'voting');
 assert.equal(await referencePhotoValid(api,product,photo),true);
 assert.equal(await referencePhotoValid(api,product,{...photo,imageUrls:['/x.webp']}),false);
 await saveFeedReference(api,product,sanitizeFeedReference({...r,listing,seller:'Loja B'},product),300);
 assert.equal(await referencePhotoValid(api,product,photo),false);
});
test('endpoint bloqueia produção e payload de origem externa',async()=>{
 const production='https://meccartplace.pages.dev/admin/shopee-reference';
 const preview='https://feature-control-theme.meccartplace.pages.dev/admin/shopee-reference';
 assert.equal((await onRequestGet({request:new Request(production),env:{}})).status,404);
 assert.equal((await onRequestPost({request:new Request(preview,{method:'POST',headers:{Origin:'https://another.example','Content-Type':'application/json'}}),env:{}})).status,403);
});
