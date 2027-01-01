import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {onRequestGet} from '../functions/index.js';
import {publishedProducts} from '../assets/published-catalog.js';
import {contrast} from '../assets/brand-model.js';
const file=name=>readFileSync(new URL('../'+name,import.meta.url),'utf8');
const html=file('index.html'),css=file('assets/storefront.css'),catalog=file('assets/catalog.js');
async function fixture(products,fields={}){
 const output=new Map(),attrs=new Map(),original=globalThis.HTMLRewriter;
 class Capture{
  on(selector,callback){this.handlers??=[];this.handlers.push([selector,callback]);return this;}
  transform(response){for(const [selector,callback] of this.handlers){callback.element?.({
    setInnerContent(value){output.set(selector,value);},setAttribute(key,value){attrs.set(selector+':'+key,value);},append(){},prepend(){},remove(){output.set(selector,'REMOVED');}});}return response;}
 }
 globalThis.HTMLRewriter=Capture;
 try{
  const db={prepare(sql){return {bind(){return this;},async first(){if(sql.includes('site_versions'))return {revision:1,content:JSON.stringify({fields,products})};return null;},async all(){return {results:[]};},async run(){throw Error('READ_ONLY_FIXTURE');}};}};
  const result=await onRequestGet({env:{ASSETS:{fetch:async()=>new Response(html)},TRAFFIC_DB:db},request:new Request('https://fixture.invalid/')});
  assert.equal(result.status,200);
  return {cards:output.get('#novidades'),chips:output.get('nav.categories'),attrs,output};
 }finally{globalThis.HTMLRewriter=original;}
}
const productCards=cards=>[...cards.matchAll(/<article class="product-card"[^>]+data-product="([^"]+)"[\s\S]*?<\/article>/g)].map(match=>({id:match[1],html:match[0]}));
test('home fixture prioritises exact Redmi, preserves all visible links and known factual benefits; hidden remains hidden',async()=>{
 const unknown={...publishedProducts[1],id:'p-a0000000000000000000',name:'Fone de teste',link:'https://meli.la/FixtureA',description:'Descrição independente'};
 const hidden={...publishedProducts[2],id:'p-b0000000000000000000',link:'https://meli.la/FixtureB',visible:false};
 const custom={...publishedProducts[0],description:'Descrição personalizada aprovada'};
 const rendered=await fixture([custom,unknown,publishedProducts[1],publishedProducts[2],hidden]);
 const cards=productCards(rendered.cards);assert.deepEqual(cards.map(x=>x.id),[publishedProducts[1].id,custom.id,unknown.id,publishedProducts[2].id]);
 for(const item of [custom,unknown,publishedProducts[1],publishedProducts[2]]){
   const card=cards.find(c=>c.id===item.id).html;
   assert.ok(card.includes('href="'+item.link+'" target="_blank" rel="noopener sponsored"'));
   assert.equal((card.match(/class="product-button"/g)||[]).length,1);
   assert.match(card,/class="offer-detail" aria-live="polite" hidden/);assert.match(card,/class="offer-proof" hidden/);
   assert.match(card,/Preço a confirmar na loja\./);assert.match(card,/Link de afiliado: podemos receber comissão/);
   assert.ok(card.indexOf('product-button')<card.indexOf('radar-box'));
   if(item===unknown){assert.doesNotMatch(card,/product-benefits|Bluetooth 5\.4|36 h/);assert.ok(card.includes(item.description));}
   else{assert.equal((card.match(/<li>/g)||[]).length,2);assert.ok(card.indexOf('product-button')<card.indexOf('product-detail-link'));}
 }
 assert.ok(cards[1].html.includes(custom.description));assert.doesNotMatch(rendered.cards,/FixtureB/);
 assert.match(rendered.chips,/data-filter="" role="button" aria-pressed="true"/);assert.doesNotMatch(rendered.chips,/<img/);
});
test('hidden exact Redmi is never restored; editor banner remains custom',async()=>{
 const products=publishedProducts.map(p=>({...p,visible:p.slug!=='redmi-buds-6-play'}));
 const banner='https://images.unsplash.com/photo-1234567890123-abcd';
 const r=await fixture(products,{banner});assert.equal(productCards(r.cards).length,2);assert.doesNotMatch(r.cards,/data-product="redmi-buds-6-play"/);
 assert.equal(r.attrs.get('.hero-photo img:src'),banner);
});
test('mobile shortcut, chips, accessible control sizes and neutral AA palette preserve filter/alert primitives',()=>{
 assert.match(html,/data-catalog-action="search"/);assert.match(html,/class="mobile-catalog-nav"/);
 assert.match(html,/data-catalog-action="offers">Ofertas/);assert.match(html,/data-catalog-action="saved" aria-pressed="false">Salvos/);
 for(const id of ['catalog-search','catalog-category','catalog-sort','catalog-saved','catalog-reset','price-alerts','price-dialog'])assert.ok(html.includes('id="'+id+'"'));
 assert.match(catalog,/localStorage\.setItem\(storageKey/);assert.match(catalog,/event\.key === ' '/);assert.match(catalog,/search\.focus\(\)/);
 assert.match(css,/\.product-thumb\{width:44px;height:44px/);assert.match(css,/\.header-main \.menu-toggle\{min-height:44px;min-width:44px/);
 assert.match(css,/\.offer-detail:not\(\[hidden\]\)~\.quote-unavailable\{display:none\}/);
 for(const pair of [['#171719','#D6B66B'],['#54545a','#ffffff'],['#57545b','#ffffff'],['#725319','#ffffff'],['#30230c','#f3e6c7'],['#4c5260','#ffffff'],['#29251c','#ffffff']])assert.ok(contrast(...pair)>=4.5,pair.join('/'));
});

test('resting cards group secondary actions and filter controls without removing hooks; custom hero text remains exact',async()=>{
 const standard=await fixture(publishedProducts),custom=await fixture(publishedProducts,{headline:'Minha vitrine',accent:'personalizada.',intro:'Texto próprio do editor.'});
 assert.equal(standard.output.get('.hero h1'),'Descubra boas <span>escolhas.</span>');
 assert.equal(custom.output.get('.hero h1'),'Minha vitrine <span>personalizada.</span>');
 assert.equal(custom.output.get('.hero-copy'),'Texto próprio do editor.');
 for(const {html:card} of productCards(standard.cards)){
  assert.match(card,/<details class="product-secondary">\s*<summary>Alertas e radar<\/summary>\s*<div class="product-secondary-actions">/);
  assert.ok(card.indexOf('product-button')<card.indexOf('<details class="product-secondary">'));
  assert.ok(card.indexOf('card-disclosure')<card.indexOf('<details class="product-secondary">'));
  assert.ok(card.indexOf('product-detail-link')<card.indexOf('<details class="product-secondary">')); // intentionally visible before expandable alerts/radar
  assert.ok(card.indexOf('<details class="product-secondary">')<card.indexOf('radar-box'));
 }
 assert.match(html,/<details class="catalog-extra">[\s\S]*?<div class="catalog-actions">[\s\S]*?id="catalog-reset"[\s\S]*?<\/details>\s*<div class="catalog-summary">/);
 const alerts=file('assets/price-alerts.js');
 assert.match(alerts,/card\.querySelector\('\.product-secondary-actions'\)/);
 assert.match(alerts,/if\(actions\)actions\.prepend\(trigger\);else btn\.after\(trigger\)/);
 assert.match(alerts,/if\(actions\)actions\.open=true/);
 assert.match(css,/\.product-secondary>summary\{min-height:44px/);
});

test('fallback variant renders original illustrated assets directly, no official photo or credit flash',async()=>{
 const r=await fixture(publishedProducts);
 for(const {id,html:card} of productCards(r.cards)){
  const p=publishedProducts.find(x=>x.id===id);assert.ok(p);
  assert.ok(card.includes('src="'+p.image+'"'));
  assert.match(card,/Ilustração por IA/);
  assert.doesNotMatch(card,/assets\/produtos\/|data-editorial-fallback|Imagem: divulgação/);
  assert.ok(card.includes('href="'+p.link+'" target="_blank" rel="noopener sponsored"'));
 }
});
