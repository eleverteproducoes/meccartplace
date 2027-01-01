import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {hydrateSite} from '../lib/site.js';
import {initialSite} from '../lib/defaults.js';
import {pendingQuoteLabel} from '../assets/quote-presentation.js';
import {contrast} from '../assets/brand-model.js';
const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
const publicFiles=['index.html','functions/guia.js','lib/editorial/redmi-guide.js','produto/apple-usbc-20w.html','produto/redmi-buds-6-play.html','produto/samsung-windfree.html','termos.html','privacidade.html'];
test('contact is the commercial mailbox on every public surface, including existing legacy D1 snapshots',()=>{
 for(const file of publicFiles){
  const text=read(file);assert.ok(text.includes('mailto:eleverteproducoes@gmail.com'),file);
  assert.doesNotMatch(text,/contato@meccartplace\.com|@hotmail\.com/i,file);
  assert.ok(text.includes('© 2027 MECCARTPLACE'),file);
 }
 assert.equal(initialSite.fields.email,'eleverteproducoes@gmail.com');
 const legacy=hydrateSite(1,{fields:{email:'contato@meccartplace.com'},products:[]});
 assert.equal(legacy.fields.email,'eleverteproducoes@gmail.com');
 assert.deepEqual(legacy.products,[]);
 assert.equal(hydrateSite(2,{fields:{email:'different@example.org'}}).fields.email,'different@example.org');
});
test('Kit Mobilidade is independently discoverable; exact affiliate links, no unverified quotes, exact labeled original illustrations',()=>{
 const html=read('index.html');
 const kit=html.match(/<div class="mobility-kit"[^>]*>[\s\S]*?(?=<details class="catalog-methodology")/)?.[0];
 assert.ok(kit);assert.match(html,/href="#kit-mobilidade"/);
 assert.equal((kit.match(/class="product-card kit-card"/g)||[]).length,3);
 const links=[...kit.matchAll(/href="(https:\/\/meli\.la\/[^"]+)"/g)].map(m=>m[1]);
 assert.deepEqual(links,['https://meli.la/2LHnsCa','https://meli.la/1EMFgFw','https://meli.la/31GB8X3']);
 assert.equal((kit.match(/rel="noopener sponsored"/g)||[]).length,3);
 assert.equal((kit.match(/Publicidade · link de afiliado/g)||[]).length,3);
 assert.match(kit,/vendidos separadamente/);assert.match(kit,/USB-C para USB-C/);
 assert.match(kit,/preço, o estoque/);assert.doesNotMatch(kit,/R\$|data-product="/);
 assert.match(kit,/As ilustrações representam os modelos e foram geradas por IA; não são fotos oficiais/);
 const expectedImages=[
  ['i2go-probat017.webp','5bf76cca3705e43ab6f206cd01a8f3d7f6fcc15a869f48207c2701d7ab2847a5'],
  ['redmi-buds-6-play.webp','6c39a4c3243c733521bf34af60c4809bdc82f6c3e729f641846576a8fe299ef9'],
  ['geonav-superpower-25w.webp','191b0d4cc7d99831cff87d76944bbe6fde11dffef180c994a9f3c39f0b1dc773']
 ];
 const imgs=[...kit.matchAll(/<img src="([^"]+)" width="960" height="720" loading="lazy" decoding="async" alt="([^"]+)">/g)];
 assert.deepEqual(imgs.map(m=>m[1]),expectedImages.map(([name])=>'/assets/produtos/kit-mobilidade/'+name));
 assert.ok(imgs.every(m=>m[2].startsWith('Ilustração')));
 assert.equal((kit.match(/Ilustração original \(IA\) · não é foto oficial/g)||[]).length,3);
 for(const [name,hash] of expectedImages){const bytes=readFileSync(new URL('../assets/produtos/kit-mobilidade/'+name,import.meta.url)); assert.equal(bytes.subarray(0,4).toString(),'RIFF');assert.equal(bytes.subarray(8,12).toString(),'WEBP');assert.equal(createHash('sha256').update(bytes).digest('hex'),hash);}
 assert.doesNotMatch(kit,/kit-card-symbol|https?:[^" ]+\.(?:jpg|png|webp)/i);
 assert.ok(contrast('#725319','#f7f6f3')>=4.5);assert.match(read('assets/storefront.css'),/\.mobility-kit \.text-link[^\{]*\{color:#725319;min-height:44px/);
 assert.match(read('assets/storefront.css'),/@media\(max-width:760px\)\{\.kit-grid\{grid-template-columns:minmax\(0,1fr\)/);
 assert.match(html,/id="novidades"/);assert.ok(html.indexOf('id="novidades"')<html.indexOf('id="kit-mobilidade"'));
});
test('site and social privacy disclosure is factual; the contact is commercial, not the private account',()=>{
 const privacy=read('privacidade.html');
 assert.match(privacy,/palavra KIT/);assert.match(privacy,/Facebook ou Instagram/);
 assert.match(privacy,/ferramenta nativa da Meta/);assert.match(privacy,/https:\/\/www.facebook.com\/privacy\/policy\//);
 assert.match(privacy,/Não envie senhas, dados bancários ou documentos/);
 assert.doesNotMatch(privacy,/@hotmail\.com/);
});
test('quote messaging distinguishes stale exact identity from a pending assessment without approving prices',()=>{
 const link='https://meli.la/fixture',now=86400000*2,validity=86400000;
 const quote={link,checked:now-validity,changed:false};
 assert.equal(pendingQuoteLabel(quote,link,now,validity),'Cotação a atualizar');
 assert.equal(pendingQuoteLabel({...quote,checked:now-validity+1},link,now,validity),'Em análise');
 assert.equal(pendingQuoteLabel({...quote,changed:true,link:'https://meli.la/other'},link,now,validity),'Em análise');
 assert.equal(pendingQuoteLabel({...quote,changed:true,checked:now},link,now,validity),'Cotação a atualizar');
 assert.equal(pendingQuoteLabel(undefined,link,now,validity),'Em análise');
 assert.match(read('functions/index.js'),/#categorias > \.catalog-heading h2/);
 assert.doesNotMatch(read('functions/index.js'),/['"]#categorias h2['"]/);
});