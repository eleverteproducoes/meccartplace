import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { selectionData, decideBrandSelection, selectionHolds } from '../lib/brand-selection.js';
import { onRequestGet } from '../functions/admin/brand-selection.js';
import { onRequestGet as partners } from '../functions/admin/parceiros.js';
import { operationFinder, operationRail } from '../lib/operation-nav.js';
function fixture(){
 const sql=new DatabaseSync(':memory:');
 return {prepare(q){let p=[];const stmt={bind(...values){p=values;return stmt;},async first(){return sql.prepare(q).get(...p);},
  async all(){return /^\s*SELECT\b/i.test(q)?{results:sql.prepare(q).all(...p)}:{meta:{changes:Number(sql.prepare(q).run(...p).changes)}};}};return stmt;},
  async batch(stmts){sql.exec('BEGIN');try{const rows=[];for(const x of stmts)rows.push(await x.all());sql.exec('COMMIT');return rows;}
  catch(e){sql.exec('ROLLBACK');throw e;}}};
}
const asad={id:'lattafa-asad',name:'Asad tradicional 100 ml'};
const approveBrand={kind:'brand',id:'lattafa',decision:'approved',version:1,channel:'shopee',sourceConfirmed:true,rationale:'Confirmei fabricante e canal para o piloto.'};
const approveProduct={kind:'product',id:asad.id,decision:'approved',version:1,partner:'shopee',seller:'Vendedor verificado',
 listing:'https://shopee.com.br/product/381108935/22693489648',affiliate:'https://s.shopee.com.br/TestLink123',
 variantConfirmed:true,rightsConfirmed:true,accountConfirmed:true,rationale:'Conferi anúncio e variante na conta de afiliados.'};
test('brand and exact product need independent approvals; a suspension blocks future release',async()=>{
 const db=fixture();
 const initial=await selectionData(db);
 assert.deepEqual(initial.brands.map(r=>r.id),['lattafa','afnan']);
 assert.equal(initial.products.length,4);
 assert.ok([...initial.brands,...initial.products].every(x=>x.status==='candidate'));
 assert.equal(initial.decisions.length,0);
 assert.equal((await selectionHolds(db,[asad])).has(asad.id),true);
 assert.equal(await decideBrandSelection(db,approveProduct),'stale');
 assert.equal(await decideBrandSelection(db,{...approveBrand,sourceConfirmed:false}),'evidence');
 assert.equal(await decideBrandSelection(db,approveBrand),'saved');
 assert.equal((await selectionHolds(db,[asad])).has(asad.id),true);
 assert.equal(await decideBrandSelection(db,{...approveProduct,rightsConfirmed:false}),'evidence');
 assert.equal(await decideBrandSelection(db,{...approveProduct,listing:'https://shopee.com.br.evil.test/product/1/2'}),'evidence');
 assert.equal(await decideBrandSelection(db,approveProduct),'saved');
 assert.equal(await decideBrandSelection(db,approveProduct),'stale');
 assert.equal((await selectionHolds(db,[asad])).has(asad.id),false);
 assert.equal(await decideBrandSelection(db,{...approveBrand,decision:'rejected',version:2}),'saved');
 assert.equal((await selectionHolds(db,[asad,{id:'other',name:'Fone Bluetooth'}])).has(asad.id),true);
 assert.equal(await decideBrandSelection(db,{...approveBrand,version:3}),'saved');
 assert.equal((await selectionHolds(db,[asad])).has(asad.id),true);
 assert.equal(await decideBrandSelection(db,{...approveProduct,version:2}),'saved');
 assert.equal((await selectionHolds(db,[asad])).has(asad.id),false);
 assert.equal((await selectionData(db)).decisions.length,5);
});
test('one route registry serves the work rail and search, and the queue is Preview-only',async()=>{
 const a=operationRail('decision'),b=operationFinder();
 assert.match(a,/Etapa 02/);assert.match(a,/aria-current="step"/);
 assert.match(a,/href="\/admin\/parceiros#selecao"/);
 assert.match(b,/data-op-url="\/admin\/parceiros#selecao"/);
 const prod='https://meccartplace.pages.dev';
 assert.equal((await onRequestGet({request:new Request(prod+'/admin/brand-selection')})).status,404);
 assert.doesNotMatch(await partners({request:new Request(prod+'/admin/parceiros')}).text(),/id="selecao"/);
});
