import assert from 'node:assert/strict';
import test from 'node:test';
import { initialSite } from '../lib/defaults.js';
import { productReference, referenceContext } from '../lib/reference-pilot.js';
const preview='https://feature-control-theme.meccartplace.pages.dev';
const mock={MAYA_ORGANIC_PREVIEW:'1',MELI_OAUTH_ORIGIN:preview};
const redmi=initialSite.products.find(p=>p.id==='redmi-buds-6-play');
const asad=initialSite.products.find(p=>p.id==='lattafa-asad');

test('memória só alimenta Preview e apenas variantes exatas, visíveis e conhecidas',()=>{
 const expected=[asad.id,redmi.id];
 assert.deepEqual(referenceContext(mock,initialSite.products).entries.map(r=>r.productId),expected);
 assert.equal(referenceContext({...mock,MELI_OAUTH_ORIGIN:'https://meccartplace.pages.dev'},initialSite.products),undefined);
 assert.equal(referenceContext({},initialSite.products),undefined);
 assert.equal(productReference({...redmi,name:'Redmi Buds 6 Pro'}),null);
 assert.equal(productReference({...asad,name:'Lattafa Asad Zanzibar EDP 100 ml'}),null);
 assert.equal(productReference({...asad,visible:false}),null);
 assert.equal(productReference({...redmi,id:'outro'}),null);
});
test('marcas CC0 são identidade; cada fato tem fonte do fabricante e não transfere selo comercial',()=>{
 const pack=referenceContext(mock,[redmi,asad]);
 for(const entry of pack.entries){
  assert.equal(entry.brand.license,'CC0-1.0');
  assert.equal(entry.facts.length,3);
  for(const f of entry.facts){
   assert.equal(f.productId,entry.productId);
   assert.equal(f.sourceType,'manufacturer');
   assert.ok(['www.mi.com','lattafa.com'].includes(new URL(f.source).hostname));
   assert.match(f.checkedOn,/^\d{4}-\d\d-\d\d$/);
   assert.equal(f.price,undefined);
   assert.equal(f.affiliateLink,undefined);
  }
 }
 const finding=pack.entries[0].facts.find(x=>x.key==='ruido');
 assert.match(finding.source,/KA-309446/);
 assert.match(finding.statement,/apenas para chamadas/);
 finding.statement='Alterada localmente';
 assert.notEqual(productReference(redmi).facts.find(x=>x.key==='ruido').statement,finding.statement);
});
