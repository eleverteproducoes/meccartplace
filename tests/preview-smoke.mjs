import assert from 'node:assert/strict';
import { chromium } from 'playwright';
const origin=process.env.PREVIEW_URL;
assert.match(origin||'',/^https:\/\/[a-z0-9-]+\.meccartplace\.pages\.dev$/i,'Only an isolated Pages preview is permitted');
const get=(path,options={})=>fetch(origin+path,{redirect:'manual',signal:AbortSignal.timeout(20000),...options});
for(const p of ['/','/privacidade','/termos']){
 const r=await get(p);assert.equal(r.status,200,p);assert.match(r.headers.get('content-type')||'',/text\/html/);assert.match(r.headers.get('x-robots-tag')||'',/noindex/i);assert.match(r.headers.get('content-security-policy')||'',/nonce-/);assert.equal(r.headers.get('x-content-type-options'),'nosniff');
 console.log('OK public page',p);
}
for(const p of ['/lib/defaults.js','/wrangler.toml','/infra/001-foundation.sql','/automation-worker/wrangler.toml','/index-backup.html','/tests/integration.test.js','/.github/workflows/validate.yml']){
 const r=await get(p);assert.equal(r.status,404,'Repository path must not be public: '+p);
}
for(const p of ['/admin','/admin/inteligencia','/admin/editor','/admin/ofertas','/admin/equipe','/admin/revisoes','/admin/criativos','/admin/publicacao','/admin/vitrine-criativos','/admin/team-data','/admin/recomendacoes','/admin/sala','/admin/marketing','/admin/conexoes','/admin/financeiro','/admin/automacoes','/admin/seguranca','/admin/infraestrutura','/admin/site','/admin/jobs','/admin/finance-data','/admin/intelligence-data','/admin/marketing-data','/admin/backup']){
 const r=await get(p);assert.equal(r.status,401,'Admin must challenge unauthenticated visitors: '+p);assert.match(r.headers.get('cache-control')||'',/no-store/);
}
const bio=await get('/links');
assert.equal(bio.status,200);
assert.match(bio.headers.get('content-security-policy')||'', /frame-ancestors 'none'/);
assert.match(bio.headers.get('x-robots-tag')||'', /noindex/i);
const sitemap=await get('/sitemap.xml');
assert.equal(sitemap.status,200);
assert.match(sitemap.headers.get('content-type')||'',/xml/);
assert.match(sitemap.headers.get('x-robots-tag')||'',/noindex/i);
assert.ok((await sitemap.text()).includes('https://meccartplace.com.br/guia'),'Dynamic sitemap should point to the canonical public origin');
const absentGuide=await get('/guia?slug=__preview-smoke-missing__');
assert.equal(absentGuide.status,404);
const old=await get('/privacidade.html');assert.ok([301,302,307,308].includes(old.status));assert.equal(new URL(old.headers.get('location'),origin).pathname,'/privacidade');
const offers=await get('/api/offers');assert.equal(offers.status,200);assert.equal(typeof (await offers.json()).offers,'object');
const rejected=await get('/api/traffic',{method:'POST',body:'view'});assert.equal(rejected.status,400);
console.log('OK protected routes, headers, legacy redirect and public API');
const browser=await chromium.launch({headless:true});
try{
 const page=await browser.newPage({viewport:{width:390,height:844}});
 const errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.addInitScript(()=>{window.__cspErrors=[];document.addEventListener('securitypolicyviolation',e=>window.__cspErrors.push(e.violatedDirective+': '+e.blockedURI))});
 // Avoid external image/font network variability, and do not follow affiliate links or generate test click events.
 await page.route('**/*',route=>new URL(route.request().url()).origin!==origin||new URL(route.request().url()).pathname==='/api/traffic'?route.abort():route.continue());
 const response=await page.goto(origin+'/',{waitUntil:'domcontentloaded',timeout:30000});assert.equal(response.status(),200);
 await page.locator('#catalog-search').waitFor({state:'visible'});
 assert.ok(await page.locator('[data-product]').count()>0,'Visible catalog is required before launch');
 const card=page.locator('[data-product]').first(),title=await card.locator('h3').innerText();
 const links=await page.locator('[data-product] .product-button').evaluateAll(links=>links.map(a=>({
  href:a.href,rel:a.rel,name:a.getAttribute('aria-label'),product:a.closest('[data-product]').querySelector('h3').textContent,
 })));
 assert.ok(links.length>0);
 for(const l of links){
  assert.match(l.href,/^https:\/\/(?:meli\.la\/[A-Za-z0-9]+|(?:www\.|produto\.)?mercadolivre\.com\.br\/[^\s]+)$/);
  assert.match(l.rel,/\bsponsored\b/);
  assert.match(l.rel,/\bnoopener\b/);
  assert.ok(l.name?.includes(l.product),'An offer must identify its product');
 }
 assert.equal(await page.locator('h1').count(),1);
 assert.equal(await page.locator('link[rel=canonical]').getAttribute('href'),'https://meccartplace.com.br/');
 assert.match(await page.locator('meta[property="og:image"]').getAttribute('content'),/^https:\/\//);
 const banner=page.locator('.hero-photo img');
 assert.equal(await banner.getAttribute('fetchpriority'),'high');
 if((await banner.getAttribute('src')).startsWith('https://images.unsplash.com/'))
  assert.match(await banner.getAttribute('srcset'),/480w.*800w.*1100w/);
 for(const width of [320,390,1280]){
  await page.setViewportSize({width,height:844});
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth),'Horizontal overflow at '+width+'px');
 }
 await page.setViewportSize({width:390,height:844});
 console.log('OK launch QA: canonical, sharing image, responsive banner, offer names and no horizontal overflow at 320, 390 and 1280 px');
 await page.locator('#catalog-search').fill('zzzz-sem-produto-qa-987654321');
 await page.locator('#catalog-empty').waitFor({state:'visible'});
 await page.locator('#catalog-search').fill(title);
 await card.waitFor({state:'visible'});
 await card.locator('.save-product').click();
 await page.locator('#catalog-saved').click();assert.equal(await page.locator('[data-product]:visible').count(),1);
 await page.locator('#catalog-reset').click();
 const category=await card.getAttribute('data-category');await page.locator('#catalog-category').selectOption(category);
 const visible=await page.locator('[data-product]:visible').evaluateAll(cards=>cards.map(c=>c.dataset.category));assert.ok(visible.length&&visible.every(x=>x===category));
 await page.locator('#catalog-reset').click();
 await page.locator('#menuToggle').click();assert.equal(await page.locator('#menuToggle').getAttribute('aria-expanded'),'true');await page.keyboard.press('Escape');assert.equal(await page.locator('#menuToggle').getAttribute('aria-expanded'),'false');
 assert.deepEqual(errors,[],'JavaScript runtime errors');
 assert.deepEqual(await page.evaluate(()=>window.__cspErrors),[],'Content security policy violations');
 console.log('OK Chromium mobile: search, empty state, saved products, category filters, menu and affiliate link format');
}finally{await browser.close()}
