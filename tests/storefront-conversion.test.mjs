import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const file=name=>readFileSync(new URL('../'+name,import.meta.url),'utf8');
const html=file('index.html'),server=file('functions/index.js'),css=file('assets/storefront.css'),offers=file('assets/offers.js');
test('methodology appears once, closed, and keeps the original score and safeguards',()=>{
 const methodology=html.match(/<details class="catalog-methodology" id="como-avaliamos">([\s\S]*?)<\/details>/)?.[1];
 assert.ok(methodology);
 assert.equal((html.match(/Como avaliamos as ofertas/g)||[]).length,1);
 assert.doesNotMatch(server,/Como avaliamos|Consideramos preço/);
 for(const text of ['preço (30%)','vendedor (25%)','avaliações do produto (20%)','entrega (15%)','garantia e suporte (10%)','A comissão não entra na nota','7 dias anteriores','10 avaliações','60 pontos','80%','3 estrelas','75 pontos'])assert.ok(methodology.includes(text),text);
 assert.ok(html.indexOf('id="novidades"')<html.indexOf('id="como-avaliamos"'));
});
test('primary offer stays linked to the exact product after the verdict and before optional history',()=>{
 const card=server.slice(server.indexOf('return `<article class="product-card"'),server.indexOf('const options ='));
 assert.ok(card.indexOf('class="buy-verdict"')<card.indexOf('class="product-button"'));
 assert.ok(card.indexOf('class="product-button"')<card.indexOf('class="radar-box"'));
 assert.match(card,/href="\$\{escape\(item\.link\)\}" target="_blank" rel="noopener sponsored"/);
 assert.equal((card.match(/class="product-button"/g)||[]).length,1);
 assert.match(card,/class="offer-proof" hidden/);
 assert.match(card,/class="buy-verdict" data-kind="pending"/);
 assert.match(offers,/title\.textContent='Cotação a atualizar'/);
});
test('guide is discoverable and hero replaces only named old banner, not Studio custom selections',()=>{
 assert.match(html,/<a href="\/guia">Guias<\/a>/);
 assert.match(html,/class="primary-btn" href="#novidades">VER PRODUTOS/);
 assert.match(server,/defaultLabel \? '#novidades' : '#categorias'/);
 assert.match(html,/class="text-link hero-guide-link" href="\/guia\?slug=redmi-buds-6-play-vale-a-pena-onibus-trabalho"/);
 assert.match(server,/if \(legacyBanner\) \{[\s\S]*?hero-technology\.svg[\s\S]*?return;[\s\S]*?element\.setAttribute\('src', fields\.banner\)/);
 assert.match(server,/banner\.origin === 'https:\/\/images\.unsplash\.com'/);
 assert.doesNotMatch(server,/assets\/produtos\//);
 assert.match(css,/\.product-info \.product-button\{margin-top:4px;min-height:44px/);
 assert.match(css,/\.catalog-methodology summary\{cursor:pointer;min-height:44px/);
 assert.match(file('assets/hero-technology.svg'),/<svg[\s\S]*<\/svg>/);
});
