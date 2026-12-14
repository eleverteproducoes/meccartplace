import test from 'node:test';
import assert from 'node:assert/strict';
import { flowBoard } from '../lib/marketing-flow.js';
import { onRequestGet } from '../functions/admin/marketing-flow.js';
const now=1760000000000;
const product={id:'lattafa-asad',name:'Asad',description:'EDP 100ml',category:'Perfume',visible:true,link:'https://meli.la/Asad123'};
const make=(id,status='planned',caption='Publicidade | Link de afiliado.')=>({id:'c-'+id.repeat(24),channel:'instagram',name:id.toUpperCase(),target:product.id,status,caption});
const [one,two,three,four,five]=[make('a'),make('b'),make('c','active'),make('d'),make('e','finished')];
const snapshot=JSON.stringify([product.name,product.category,product.description,product.link]);
const catalog={scope:'catalog',key:product.id,product_id:product.id,snapshot,verified_at:now,link:product.link,listing:'https://produto.mercadolivre.com.br/MLB-123456789-asad'};
const creative={id:'story-reel-'+one.id,kind:'social_creative',status:'awaiting_review',campaign:one.id,title:'Story do Asad'};
const editorial={id:'og-'+'f'.repeat(32),kind:'organic_editorial',status:'awaiting_review',title:'Editorial Asad'};
test('one next step per campaign, with accurate link blocker and distinction between active and posted',()=>{
 const board=flowBoard({campaigns:[one,two,three,four,five],proposals:[creative,editorial],products:[product],
  jobs:[{campaign_id:two.id,product_id:product.id,state:'queued'}],proofs:[catalog],now});
 assert.deepEqual(Object.fromEntries(Object.entries(board).filter(([k])=>k!=='audit').map(([k,v])=>[k,v.count])),{review:2,blocked:1,ready:1,active:1});
 const campaign=board.review.items.find(x=>x.id===one.id);
 assert.match(campaign.href,/^\/admin\/revisoes\?id=story-reel-/);
 assert.equal(board.blocked.items[0].id,two.id);
 assert.deepEqual(board.audit,{checked:4,editorial:4,price:0,hold:0});
 assert.match(board.blocked.items[0].href,/#links-shopee$/);
 assert.match(board.active.items[0].note,/não confirma postagem/);
});
test('an incompatible caption and unverified finished Shopee link remain blocked',()=>{
 const wrong=make('a','planned','Confira na Shopee.');
 const board=flowBoard({campaigns:[wrong,two],proposals:[],products:[product],proofs:[catalog],now,focus:two.id,
  jobs:[{campaign_id:two.id,product_id:product.id,state:'generated',origin_url:'https://shopee.com.br/product/123/456',short_url:'https://s.shopee.com.br/Asad123'}]});
 assert.equal(board.ready.count,0);
 assert.equal(board.blocked.items[0].id,two.id);
 assert.match(board.blocked.items[0].href,/#links-afiliado$/);
 assert.equal(board.blocked.items[1].action,'Abrir campanha');
});
test('workflow endpoint is not available in production',async()=>{
 const r=await onRequestGet({request:new Request('https://meccartplace.pages.dev/admin/marketing-flow')});
 assert.equal(r.status,404);
});

test('unverifiable commercial text is flagged even for an active campaign',()=>{
 const active=make('e','active','Em estoque com frete grátis.');
 const b=flowBoard({campaigns:[active],proposals:[],products:[product],proofs:[catalog],jobs:[],now});
 assert.equal(b.active.count,0);
 assert.equal(b.blocked.items[0].label,'Informações para reconferir');
 assert.deepEqual(b.audit,{checked:1,editorial:0,price:0,hold:1});
});
