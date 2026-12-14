import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { ensureBrandSelection } from '../lib/brand-selection.js';
import { ensureMarketing } from '../lib/marketing.js';
import { ensureShopeeLinks } from '../lib/shopee-links.js';
import { confirmReleaseLink, releaseDestination, guardedCampaign, guardedCreative, canonicalMercadoLivreListing, verifiedMercadoLivreInput, LINK_GUARD_PREVIEW } from '../lib/affiliate-link-guard.js';
import { onRequestPost as marketing } from '../functions/admin/marketing-data.js';
import { onRequestPost as release } from '../functions/admin/affiliate-link-guard.js';
const live=Date.now();
const product={id:'lattafa-asad',name:'Asad 100 ml',category:'Perfume',description:'EDP tradicional 100 ml',link:'https://meli.la/test123',visible:true};
const campaignId='c-8b7e73f832d7fee5099a3cc6', listing='https://produto.mercadolivre.com.br/MLB-123456789-asad';
const ml={scope:'catalog',productId:product.id,link:product.link,listing,confirmed:true};
const sh={scope:'shopee',productId:product.id,campaignId,link:'https://s.shopee.com.br/TestLink123',listing:'https://shopee.com.br/product/123/456',confirmed:true};
async function fixture(){
 const sql=new DatabaseSync(':memory:');
 const db={
  prepare(query){let p=[];const o={bind(...a){p=a;return o;},
   async run(){return {meta:{changes:Number(sql.prepare(query).run(...p).changes)}};},async first(){return sql.prepare(query).get(...p);},
   async all(){return /^\s*(SELECT|WITH)\b/i.test(query)?{results:sql.prepare(query).all(...p)}:o.run();}};return o;},
  async batch(s){const out=[];for(const x of s)out.push(await x.all());return out;}
 };
 await ensureMarketing(db);
 await ensureShopeeLinks(db);
 sql.exec('CREATE TABLE site_versions (revision INTEGER PRIMARY KEY,content TEXT)');
 const version=p=>sql.prepare('INSERT INTO site_versions(content) VALUES (?)').run(JSON.stringify({products:[p],fields:{}}));
 version(product);
 await ensureBrandSelection(db);
 sql.exec("UPDATE catalog_brand_selection SET status='approved' WHERE id='lattafa';UPDATE catalog_product_selection SET status='approved',brand_version=1 WHERE id='lattafa-asad'");
 const c={id:campaignId,target:product.id,status:'planned',name:'Editorial Asad',channel:'instagram',medium:'social',date:'2026-12-14',caption:'Publicidade | Link de afiliado.'};
 sql.prepare('INSERT INTO marketing_campaigns VALUES (?,?,?,?,?,?,?,?,?,?,?)').run(c.id,c.name,c.channel,c.medium,c.status,c.date,c.caption,c.target,live,live,1);
 return {sql,db,version,c};
}
const request=(path,payload,origin=LINK_GUARD_PREVIEW)=>{
 const body=JSON.stringify(payload);
 return new Request(origin+path,{method:'POST',headers:{Origin:origin,'Content-Type':'application/json','Content-Length':String(Buffer.byteLength(body))},body});
};
test('direct links require same Mercado Livre listing and affiliate marker; spoofed domains fail',()=>{
 assert.equal(verifiedMercadoLivreInput(ml.link,listing),true);
 assert.equal(verifiedMercadoLivreInput('https://meli.la.invalid/TestLink',listing),false);
 assert.equal(verifiedMercadoLivreInput(listing,listing),false);
 assert.equal(verifiedMercadoLivreInput(listing+'?matt_tool=123',listing),true);
 assert.equal(verifiedMercadoLivreInput(listing+'?matt_tool=123',listing.replace('123456789','987654321')),false);
});
test('blocks release and activation without verification, then permits exact checked link only',async()=>{
 const {db,version,c}=await fixture(), env={TRAFFIC_DB:db};
 const activate=()=>marketing({env,request:request('/admin/marketing-data',{campaign:{...c,status:'active'},version:1})});
 assert.equal((await activate()).status,409);
 assert.equal((await release({env,request:request('/admin/affiliate-link-guard',{action:'campaign',id:campaignId})})).status,409);
 assert.equal(await confirmReleaseLink(db,{...ml,confirmed:false}),false);
 assert.equal(await confirmReleaseLink(db,ml),true);
 const ready=await release({env,request:request('/admin/affiliate-link-guard',{action:'campaign',id:campaignId})});
 assert.deepEqual(await ready.json(),{url:ml.link,caption:c.caption});
 assert.equal((await activate()).status,200);
 assert.equal(await releaseDestination(db,{productId:product.id,now:live+31*86400000}),null);
 version({...product,description:'Agora a variante é de 25 ml'});
 assert.equal(await guardedCampaign(db,LINK_GUARD_PREVIEW,campaignId),null);
});
test('Shopee job blocks fallback; only exact ready link works and other merchant copy fails',async()=>{
 const {db,sql}=await fixture();
 await confirmReleaseLink(db,ml);
 sql.prepare('INSERT INTO shopee_link_jobs VALUES (?,?,?,?,?,?,?,?)').run(campaignId,product.id,sh.listing,'test','', 'queued',live,live);
 assert.equal(await guardedCampaign(db,LINK_GUARD_PREVIEW,campaignId),null);
 assert.equal(await confirmReleaseLink(db,sh),false);
 sql.prepare("UPDATE shopee_link_jobs SET state='generated',short_url=?").run(sh.link);
 assert.equal(await confirmReleaseLink(db,{...sh,link:'https://s.shopee.com.br/OutroLink'}),false);
 assert.equal(await guardedCampaign(db,LINK_GUARD_PREVIEW,campaignId),null);
 assert.equal(await confirmReleaseLink(db,sh),true);
 assert.equal((await guardedCampaign(db,LINK_GUARD_PREVIEW,campaignId)).url,sh.link);
 const creative={campaign_id:campaignId,product_id:product.id,reelScript:{affiliateLink:ml.link},caption:'Confira no Mercado Livre.'};
 assert.equal(await guardedCreative(db,creative),null);
 sql.exec("UPDATE marketing_campaigns SET caption='Confira no Mercado Livre.'");
 assert.equal(await guardedCampaign(db,LINK_GUARD_PREVIEW,campaignId),null);
});
test('confirma Shopee pelo anúncio canônico, avisa se escolheu a vitrine errada e não libera campanha',async()=>{
 const {db,sql}=await fixture(), env={TRAFFIC_DB:db};
 const verify=input=>release({env,request:request('/admin/affiliate-link-guard',{action:'verify',...input})});
 const wrong=await verify({...ml,listing:sh.listing});
 assert.equal(wrong.status,400);assert.equal((await wrong.json()).code,'wrong_partner');
 const noJob=await verify(sh);
 assert.equal(noJob.status,400);assert.equal((await noJob.json()).code,'shopee_pending');
 sql.prepare('INSERT INTO shopee_link_jobs VALUES (?,?,?,?,?,?,?,?)').run(campaignId,product.id,sh.listing,'test',sh.link,'manual',live,live);
 const other=await verify({...sh,listing:'https://shopee.com.br/product/124/456'});
 assert.equal(other.status,400);assert.equal((await other.json()).code,'listing_changed');
 const ok=await verify({...sh,listing:'https://www.shopee.com.br/Asad-i.123.456?tracking=old'});
 assert.equal(ok.status,200);assert.equal((await ok.json()).shopee.find(row=>row.id===campaignId).confirmed,true);
 assert.equal(sql.prepare('SELECT status FROM marketing_campaigns WHERE id=?').get(campaignId).status,'planned');
});

test('MLBU copy identifies the seller item by wid, not the store catalog or deal ID',async()=>{
 const up='https://www.mercadolivre.com.br/asad-100ml/up/MLBU3063059862?pdp_filters=deal%3AMLB1578289-1#polycard_client=affiliates&wid=MLB3998743869&sid=affiliates';
 const direct='https://produto.mercadolivre.com.br/MLB-3998743869';
 assert.equal(canonicalMercadoLivreListing(up),direct);
 assert.equal(canonicalMercadoLivreListing(up.split('#')[0]),'');
 assert.equal(canonicalMercadoLivreListing(up.replace('www.mercadolivre.com.br','www.mercadolivre.com.br.invalid')),'');
 assert.equal(canonicalMercadoLivreListing(up+'&wid=MLB987654321'),'');
 assert.equal(canonicalMercadoLivreListing(up.replace('#','&wid=MLB987654321#')),'');
 assert.equal(canonicalMercadoLivreListing(direct+'#wid=MLB987654321'),'');
 assert.equal(canonicalMercadoLivreListing('https://www.mercadolivre.com.br/social/campaign#wid=MLB3998743869'),'');
 assert.equal(verifiedMercadoLivreInput(direct+'?matt_tool=999',up),true);
 const {db,sql}=await fixture();
 const response=await release({env:{TRAFFIC_DB:db},request:request('/admin/affiliate-link-guard',{action:'verify',...ml,listing:up})});
 assert.equal(response.status,200);
 assert.equal((await response.json()).products.find(x=>x.id===product.id).confirmed,true);
 assert.equal(sql.prepare('SELECT listing FROM affiliate_release_links').get().listing,direct);
});
