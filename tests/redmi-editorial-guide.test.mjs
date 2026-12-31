import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { renderRedmiGuide } from '../lib/editorial/redmi-guide.js';
import { contrast } from '../assets/brand-model.js';
import { redmiPhotos, photoCredit, loadRedmiPhotos } from '../assets/produtos/redmi-guide-photos.js';
import { onRequestGet as sitemap } from '../functions/sitemap.xml.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { onRequestGet } from '../functions/guia.js';
import { trafficContext, trafficPayload } from '../assets/traffic-source.js';
const base='https://feature-control-theme.meccartplace.pages.dev/guia';
const slug='redmi-buds-6-play-vale-a-pena-onibus-trabalho';
const route=base+'?slug='+slug;
const blocked={get TRAFFIC_DB(){throw new Error('Não acessar D1 no guia editorial');}};
async function read(url=route,env=blocked){
 const response=await onRequestGet({env,request:new Request(url)});
 return {response,html:await response.text()};
}
test('guia editorial: resposta sem D1, conteúdo verificado, dois CTAs exatos com divulgação e CSP',async()=>{
 const {response,html}=await read();
 assert.equal(response.status,200);
 assert.match(html,/<h1>Redmi Buds 6 Play: aguenta a ida e volta do trabalho de ônibus\?<\/h1>/);
 for(const fact of ['7,5 horas por carga','36 horas totais','57 mAh','600 mAh','3,6 g','Bluetooth 5.4','M2420E1','XM812PRE','IPX4','Xiaomi Earbuds','ANC','cabo USB-C','Publicidade · link de afiliado'])
  assert.ok(html.includes(fact),fact);
 assert.equal((html.match(/data-traffic-product=/g)||[]).length,2);
 assert.match(html,/href="https:\/\/meli\.la\/1Fj9gQk" target="_blank" rel="sponsored nofollow noopener"/);
 assert.doesNotMatch(html,/R\$\s*\d|aggregateRating|"offers"/);
 const nonce=response.headers.get('Content-Security-Policy').match(/nonce-([a-f0-9]+)/)[1];
 assert.ok(html.includes('nonce="'+nonce+'"'));
 assert.match(html,/<script src="\/assets\/traffic.js" type="module"/);
});
test('JSON-LD Article, Product e FAQPage coerentes com o conteúdo visible',async()=>{
 const {html}=await read();
 const data=JSON.parse(html.match(/<script type="application\/ld\+json" nonce="[^"]+">([^]*?)<\/script>/)[1]);
 assert.deepEqual(data['@graph'].map(x=>x['@type']),['Article','Product','FAQPage']);
 const product=data['@graph'][1];
 assert.equal(product.model,'M2420E1');
 assert.equal(product.color,'Preto');
 assert.equal(product.offers,undefined);
 assert.equal(data['@graph'][2].mainEntity.length,5);
 for(const item of data['@graph'][2].mainEntity) assert.ok(html.includes(item.name));
 assert.match(html,/rel="canonical" href="https:\/\/meccartplace\.com\.br\/guia\?slug=redmi-buds-6-play-vale-a-pena-onibus-trabalho"/);
});
test('atribuição guia por padrão, preservando origem explícita e URL de afiliado exata',async()=>{
 assert.equal(trafficContext(route).src,'guia');
 assert.equal(trafficPayload('redmi-buds-6-play',trafficContext(route)),'redmi-buds-6-play||src_guia');
 const {html}=await read(route+'&src=ig_reels');
 assert.match(html,/href="\/guia\?src=ig_reels"/);
 assert.match(html,/href="https:\/\/meli\.la\/1Fj9gQk"/);
 assert.equal(trafficContext(route+'&src=ig_reels').src,'ig_reels');
});
test('índice descobre guia e rota desconhecida mantém 404',async()=>{
 const index=await read(base,{});
 assert.equal(index.response.status,200);
 assert.ok(index.html.includes(slug));
 const unknown=await read(base+'?slug=nao-existe',{});
 assert.equal(unknown.response.status,404);
});

test('sitemap editorial: canonical production, preview consistent, no duplicate database slug', async()=>{
 const prod='https://meccartplace.com.br';
 const path='/guia?slug='+slug;
 const count=(text,needle)=>text.split(needle).length-1;
 const offline=await sitemap({env:{},request:new Request(prod+'/sitemap.xml')});
 assert.equal(count(await offline.text(),prod+path),1);
 const staticXml=await readFile(new URL('../sitemap.xml',import.meta.url),'utf8');
 assert.equal(count(staticXml,prod+path),1);
 const db={prepare(sql){
  assert.match(sql,/^SELECT /);
  return {all:async()=>({results:[{slug,updated_at:Date.now()},{slug:'guia-antigo',updated_at:Date.now()}]})};
 }};
 const previewOrigin=new URL(base).origin;
 const withDb=await sitemap({env:{TRAFFIC_DB:db},request:new Request(previewOrigin+'/sitemap.xml')});
 const xml=await withDb.text();
 assert.equal(count(xml,prod+path),1);
 assert.ok(xml.includes(prod+'/guia?slug=guia-antigo'));
});
test('scaffold lista 15 nomes previstos, sem dependência de imagem ou CTA novo',async()=>{
 const expected={
  'redmi-buds-6-play':['01-hero-estojo-aberto.webp','02-fones-detalhe-sem-haste.webp','03-estojo-fechado-preto.webp','04-entrada-usb-c.webp','05-uso-encaixe-orelha.webp'],
  'apple-20w-usbc':['01-hero-frente.webp','02-angulo-lateral-pinos.webp','03-detalhe-porta-usbc.webp','04-caixa-original-frente.webp','05-selos-anatel-detalhe.webp'],
  'samsung-windfree':['01-hero-unidade-interna.webp','02-ambiente-sala-instalado.webp','03-detalhe-microfuros.webp','04-controle-remoto.webp','05-unidade-externa-condensadora.webp'],
 };
 for(const [folder,names] of Object.entries(expected)){
  const doc=await readFile(new URL('../assets/produtos/'+folder+'/README.md',import.meta.url),'utf8');
  assert.deepEqual([...doc.matchAll(/^- (\S+\.webp)$/gm)].map(x=>x[1]),names);
 }
 assert.deepEqual(redmiPhotos.map(p=>p.file),expected['redmi-buds-6-play']);
 assert.ok(redmiPhotos.every(p=>p.alt.length>12));
 const {html,response}=await read();
 assert.equal((html.match(/data-redmi-photos="(?:hero|details|fit)" hidden/g)||[]).length,3);
 assert.match(html,/<p class="verdict">[^]*?<\/p>\s*<section class="offer offer-quick"[^]*?<\/section>\s*<p class="note">[^]*?<\/p>\s*<div class="guide-photos" data-redmi-photos="hero" hidden>/);
 assert.doesNotMatch(html.match(/<article>[^]*?<\/article>/)[0],/<img\b/);
 assert.match(html,/src="\/assets\/produtos\/redmi-guide-photos.js" type="module" nonce=/);
 assert.match(response.headers.get('Content-Security-Policy'),/img-src 'self';/);
 assert.equal((html.match(/data-traffic-product=/g)||[]).length,2);
});
function photoFixture(available){
 const attempts=[],slots=Object.fromEntries(['hero','details','fit'].map(k=>[k,{hidden:true,children:[],replaceChildren(...nodes){this.children=nodes;}}]));
 const doc={querySelector(s){const key=s.match(/="([^"]+)"/)?.[1];return slots[key];},createElement(tag){return {tag,children:[],append(...nodes){this.children.push(...nodes);}};}};
 const createImage=()=>({naturalWidth:0,naturalHeight:0,async decode(){attempts.push(this.src);if(!available.has(this.src.split('/').at(-1)))throw Error('missing or invalid');this.naturalWidth=640;this.naturalHeight=480;}});
 return {slots,attempts,doc,createImage};
}
test('conjunto ausente ou inválido deixa as áreas ocultas, sem placeholders visuais',async()=>{
 const f=photoFixture(new Set());await loadRedmiPhotos({...f,enabledPhotos:redmiPhotos.map(p=>'/assets/produtos/redmi-buds-6-play/'+p.file)});
 assert.equal(f.attempts.length,5);
 assert.ok(f.attempts.every(p=>p.startsWith('/assets/produtos/redmi-buds-6-play/')&&!p.includes('://')));
 for(const slot of Object.values(f.slots)){assert.equal(slot.hidden,true);assert.equal(slot.children.length,0);}
});
test('imagens locais simuladas disponíveis entram na ordem prevista, com alt e crédito oficiais',async()=>{
 const names=[redmiPhotos[0].file,redmiPhotos[2].file,redmiPhotos[3].file];
 const f=photoFixture(new Set(names));await loadRedmiPhotos({...f,enabledPhotos:redmiPhotos.map(p=>'/assets/produtos/redmi-buds-6-play/'+p.file)});
 assert.equal(f.slots.hero.hidden,false);assert.equal(f.slots.details.hidden,false);assert.equal(f.slots.fit.hidden,true);
 const figures=[...f.slots.hero.children,...f.slots.details.children];
 assert.deepEqual(figures.map(x=>x.children[0].src.split('/').at(-1)),names);
 for(const fig of figures){assert.equal(fig.tag,'figure');assert.ok(fig.children[0].alt.length>12);assert.equal(fig.children[1].textContent,photoCredit);}
 assert.equal(photoCredit,'Imagem: divulgação/Xiaomi');
});

test('oferta direta depois do veredito: divulgação logo após ambos CTAs, link e atribuição preservados',async()=>{
 for(const source of ['', '&src=ig_reels']){
  const {html}=await read(route+source);
  const quick=html.match(/<section class="offer offer-quick"[^]*?<\/section>/)?.[0];
  const final=html.match(/<section class="offer"[^]*?<\/section>/)?.[0];
  assert.ok(quick&&final);
  const verdictEnd=html.indexOf('</p>',html.indexOf('<p class="verdict">'))+4;
  assert.equal(html.slice(verdictEnd,html.indexOf(quick)).trim(),'');
  assert.ok(html.indexOf(quick)<html.indexOf('<div class="guide-photos" data-redmi-photos="hero" hidden>'));
  assert.ok(html.indexOf(final)>html.indexOf('Checklist para comprar'));
  for(const section of [quick,final]){
   assert.ok(section.indexOf('Publicidade · link de afiliado')>section.indexOf('</a>'));
   assert.match(section,/data-traffic-product="redmi-buds-6-play" href="https:\/\/meli\.la\/1Fj9gQk" target="_blank" rel="sponsored nofollow noopener"/);
  }
  assert.equal((html.match(/href="https:\/\/meli\.la\/1Fj9gQk"/g)||[]).length,2);
  const css=await readFile(new URL('../assets/editorial-guide.css',import.meta.url),'utf8');
  assert.match(css,/\.btn\{[^}]*min-height:48px[^}]*font-size:16px/);
  assert.match(css,/details summary\{[^}]*min-height:44px/);
  assert.match(css,/\.note\{font-size:15px;color:#54545a/);
  assert.match(html,/href="\/assets\/storefront.css"/);
  assert.match(html,/class="mobile-catalog-nav"/);
  assert.match(html,/id="menuToggle"[^>]*aria-controls="mainNav"/);
  assert.doesNotMatch(html,/R\$\s*\d|aggregateRating|"offers"/);
 }
});

test('fallback variant does not request any unlicensed photo and keeps all gallery slots hidden',async()=>{
 const f=photoFixture(new Set(redmiPhotos.map(p=>p.file)));await loadRedmiPhotos(f);
 assert.deepEqual(f.attempts,[]);
 for(const slot of Object.values(f.slots)){assert.equal(slot.hidden,true);assert.equal(slot.children.length,0);}
});

test('base 5c2afb8: artigo factual, SEO, JSON-LD, CTA e fontes preservados byte a byte exceto ordem da divulgação e identidade pública',async()=>{
 const html=await renderRedmiGuide(new Request(route),'fixture').text();
 const article=html.match(/<article>[^]*?<\/article>/)[0].replace(/(<a class="btn"[^]*?<\/a>)(<p>[^]*?<\/p>)(<\/section>)/g,'$2$1$3');
 const head=html.match(/<title>[^]*?<script type="application\/ld\+json" nonce="fixture">[^]*?<\/script>/)[0];
 const hash=s=>createHash('sha256').update(s).digest('hex');
 assert.equal(hash(article),'88ca02c29120fc3216848a52fdf2283ff76cfa4afb9ad4eb0e4da3359cfed605');
 const legacyHead=head.replaceAll('https://meccartplace.com.br','https://meccartplace.pages.dev').replace(/<meta property="og:(?:url|type|title|description)" content="[^"]*">/g,'');
 assert.equal(hash(legacyHead),'3b509b37c3d02d9f41e0691e0d721f9f0666af45522281857be193e2d456c391');
});

test('guia usa pares de contraste WCAG AA da identidade MECCARTPLACE',()=>{
 for(const pair of [['#171719','#D6B66B'],['#30271B','#F5EDDA'],['#725319','#F5EDDA'],['#54545A','#ffffff'],['#57545b','#FAF7EF'],['#40382A','#F7F6F3'],['#45454c','#F7F6F3'],['#30230c','#F3E6C7'],['#aaaaaa','#111113']])
  assert.ok(contrast(...pair)>=4.5,pair.join('/'));
});
