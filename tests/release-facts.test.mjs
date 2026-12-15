import test from 'node:test';
import assert from 'node:assert/strict';
import { releaseClaims, releaseFacts, evaluateReleaseFacts, creativeFactSegments, PREVIEW_FACTS_WINDOW_MS } from '../lib/release-facts.js';
import { instagramOffer } from '../assets/marketing-model.js';
const product={id:'lattafa-asad',name:'Asad 100 ml',visible:true,link:'https://meli.la/Example'};
const now=Date.parse('2026-12-14T16:10:00Z');
const quote={amount:24990,product,source:'official',checkedAt:now-30000};
test('a price from the template is checked in cents, exact URL, timestamp and date',()=>{
 const c=releaseClaims(instagramOffer(product,'249,90','2026-12-14').caption);
 assert.deepEqual(c,{unsupported:false,amounts:[24990],dates:['2026-12-14']});
 assert.equal(evaluateReleaseFacts(c,quote,product.link,now).ok,true);
 assert.equal(evaluateReleaseFacts(c,{...quote,amount:24900},product.link,now).ok,false);
 assert.equal(evaluateReleaseFacts(c,quote,'https://s.shopee.com.br/Different',now).ok,false);
 assert.equal(evaluateReleaseFacts(c,{...quote,source:'manual'},product.link,now).ok,false);
 assert.equal(evaluateReleaseFacts(c,{...quote,checkedAt:now-PREVIEW_FACTS_WINDOW_MS},product.link,now).ok,false);
 assert.equal(evaluateReleaseFacts(c,{...quote,checkedAt:now+1},product.link,now).ok,false);
 assert.equal(evaluateReleaseFacts({...c, dates:['2026-12-13']},quote,product.link,now).ok,false);
});
test('commercial terms are not justified by matching price; neutral prompts stay available',()=>{
 const snippets=['R$ 249,90 com 20% OFF','Em estoque por R$ 249,90','Cupom NATAL confirmado','Frete grátis','Por 249 reais','Só por 249','Pronta entrega','R$ 249,90 ou R$ 299,90'];
 for(const snippet of snippets)assert.equal(evaluateReleaseFacts(releaseClaims(snippet),quote,product.link,now).ok,false,snippet);
 for(const snippet of ['Asad 100 ml. Confira no anúncio.','Toque no link do Story para abrir a vitrine e confira preço, frete e disponibilidade no Mercado Livre.',
  'Asad EDP. Consulte preço, frete e estoque no Mercado Livre.','Confira a disponibilidade na Shopee.','Publicidade | Podemos receber comissão pelo link de afiliado.']){
  assert.deepEqual(evaluateReleaseFacts(releaseClaims(snippet),null,product.link,now),{ok:true,kind:'editorial'},snippet);
 }
});
test('creative gate checks the visible price, scene text and voice; missing quote fails closed',async()=>{
 const creative={story_headline:'Asad 100ml',price_label:'R$ 249,90',reelScript:{videoPlan:{scenes:[{screenText:'Só hoje',voice:'Asad em estoque'}]}}};
 assert.equal(releaseClaims(creativeFactSegments(creative)).unsupported,true);
 assert.equal((await releaseFacts(null,{productId:product.id,destination:product.link,segments:['R$ 249,90'],quotes:[],now})).ok,false);
 assert.equal((await releaseFacts(null,{productId:product.id,destination:product.link,segments:['R$ 249,90'],quotes:[quote],now})).ok,true);
 assert.equal((await releaseFacts(null,{productId:'other',destination:product.link,segments:['R$ 249,90'],quotes:[quote],now})).ok,false);
});
