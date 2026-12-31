import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {internalTrafficHref,trafficContext,trafficPayload} from '../assets/traffic-source.js';
const products={
 'redmi-buds-6-play':{id:'redmi-buds-6-play',links:['https://meli.la/2sUpm2o','https://meli.la/2idUdme']},
 'apple-usbc-20w':{id:'apple-usb-c-20w',links:['https://meli.la/2YYDww2']},
 'samsung-windfree':{id:'p-80593129784501047200',links:['https://meli.la/1U7jKsB']}
};
const origin='https://example.invalid';
const campaign='c-0123456789abcdef01234567';
for(const [slug,product] of Object.entries(products))test(slug+' hero CTA is native and preserves source, offer disclosures and exact affiliates',async()=>{
 const html=await readFile(new URL('../produto/'+slug+'.html',import.meta.url),'utf8');
 const hero=html.match(/<section class="hero">([\s\S]*?)<\/section>/)?.[1];
 assert.ok(hero);
 assert.equal((hero.match(/<a class="hero-offer" href="#oferta">Ver opções e preço<\/a>/g)||[]).length,1);
 assert.ok(hero.indexOf('class="hero-offer"')<hero.indexOf('<figure>'));
 assert.ok(hero.includes('<a class="jump" href="#recursos">'));
 assert.equal((html.match(/id="oferta"/g)||[]).length,1);
 const offer=html.match(/<section class="wrap section" id="oferta">([\s\S]*?)<\/section>/)?.[1];
 assert.ok(offer);
 const links=[...offer.matchAll(/<a class="cta(?: cta-white)?" data-traffic-product="([^"]+)" href="([^"]+)" rel="sponsored nofollow noopener" target="_blank">/g)];
 assert.deepEqual(links.map(m=>m[2]),product.links);
 assert.ok(links.every(m=>m[1]===product.id));
 assert.match(offer,/Publicidade:.*pode receber comissão/);
 assert.match(offer,/preço/i);
 assert.doesNotMatch(offer,/R\$\s*\d/);
 assert.ok(html.includes('<script type="module" src="/assets/traffic.js"></script>'));
 const base=origin+'/produto/'+slug+'?src=ig_reels&mc_campaign='+campaign+'&utm_source=instagram&utm_medium=reels';
 assert.equal(new URL('#oferta',base).search,new URL(base).search);
 const context=trafficContext(base);
 assert.equal(context.src,'ig_reels');
 for(const m of links){assert.equal(internalTrafficHref(m[2],base,context),m[2]);assert.equal(trafficPayload(m[1],context),product.id+'|'+campaign+'|src_ig_reels');}
 for(const other of Object.keys(products).filter(p=>p!==slug)){
  assert.ok(html.includes('href="/produto/'+other+'"'));
  const target=new URL(internalTrafficHref('/produto/'+other,base,context),origin);
  for(const [k,v] of new URL(base).searchParams)assert.equal(target.searchParams.get(k),v);
 }
 const css=await readFile(new URL('../assets/product-pages/'+slug+'.css',import.meta.url),'utf8');
 assert.match(css,/\.hero-offer,\.jump\{min-width:44px;min-height:44px/);
 assert.match(css,/\.faq summary\{min-height:44px/);
 assert.match(css,/\.cta\{min-width:44px;min-height:44px/);
});
