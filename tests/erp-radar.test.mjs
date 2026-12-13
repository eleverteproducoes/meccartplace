import test from 'node:test';
import assert from 'node:assert/strict';
import {evaluateStoreTrust,partnerOf} from '../lib/erp.js';
import {radarFor} from '../lib/radar.js';
const p={id:'test',visible:true,link:'https://meli.la/abc'},now=1800000000000;
const rows=Array.from({length:8},(_,i)=>({product_id:p.id,affiliate_link:p.link,amount:10000+i*100,checked_at:now-i*86400000,source:'mercadolivre',observation_id:'obs'+i}));
test('Fornecedor pelo domínio, sem assumir Mercado Livre',()=>{
 assert.equal(partnerOf(p.link),'mercadolivre');
 assert.equal(partnerOf('https://example.org/?magalu'),null);
 assert.equal(partnerOf('https://www.magazineluiza.com.br/p'),'magalu');
});
test('Sem reputação implícita ou selo a partir de strings',()=>{
 assert.equal(evaluateStoreTrust(null,'magalu').score,null);
 assert.equal(evaluateStoreTrust({storeName:'A',inStock:true,isOfficial:'false'},'magalu').score,null);
 assert.equal(evaluateStoreTrust({storeName:'A',inStock:false,isOfficial:true},'magalu').score,0);
});
test('Separa links, fontes e média anterior',()=>{
 assert.equal(radarFor(p,rows,null,now).mean,10400);
 assert.equal(radarFor({...p,link:'x'},rows,null,now),null);
 assert.equal(radarFor(p,[{...rows[0],source:'manual'},...rows.slice(1)],null,now).mean,null);
});
test('Reputação restrita à mesma observação válida',()=>{
 const audit={store_url:p.link,partner:'mercadolivre',checked_at:now,observation:'obs0',trust_level:'alta',trust_score:85};
 assert.equal(radarFor(p,rows,audit,now).trust.score,85);
 assert.equal(radarFor(p,rows,audit,now+86400000).trust,null);
 assert.equal(radarFor(p,rows,{...audit,observation:'old'},now).trust,null);
});
