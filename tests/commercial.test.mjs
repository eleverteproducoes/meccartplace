import test from 'node:test';
import assert from 'node:assert/strict';
import {commercialReport} from '../assets/commercial-model.js';
const month='2026-12';
const income={kind:'commission',category:'Magalu',status:'received',cash_date:'2026-12-03',amount:5000,campaign_id:'a'};
const cost={kind:'expense',expense_partner:'Magalu',status:'paid',cash_date:'2026-12-09',amount:1500,campaign_id:'a'};
const data={month,products:[{id:'p',name:'Produto'}],campaigns:[{id:'a',name:'Direta',target:'p'},{id:'b',name:'Geral',target:'catalog'}],
 entries:[income,cost,{...income,campaign_id:'b',amount:300},{...cost,campaign_id:null,expense_partner:null,amount:100},
 {...income,status:'estimated'},{...income,status:'approved'},{...cost,status:'pending'},{...income,status:'cancelled'},{...income,cash_date:'2026-11-29'}],
 metrics:[{campaign:'a',event:'p',clicks:5},{campaign:'b',event:'p',clicks:3},{campaign:'a',event:'view',clicks:50}]};
test('Todas as dimensões conciliam com o caixa e não duplicam gastos',()=>{
 for(const d of ['product','campaign','partner']){
 const report=commercialReport(data,d);
 assert.equal(report.rows.reduce((s,r)=>s+r.net,0),3700);
 assert.equal(report.unassigned.paid,100);
 }
});
test('Campanhas de catálogo atribuem cliques, sem atribuição automática da comissão ao produto',()=>{
 const {rows,unassigned}=commercialReport(data,'product');
 assert.equal(rows[0].clicks,8);
 assert.equal(rows[0].epc,625);
 assert.equal(rows[0].margin,70);
 assert.equal(unassigned.received,300);
 assert.equal(commercialReport(data,'partner').rows[0].epc,null);
});
test('Ausência de dados, denominadores nulos e resultado negativo',()=>{
 const report=commercialReport({...data,entries:[cost],metrics:null},'campaign');
 assert.equal(report.rows[0].net,-1500);
 assert.equal(report.rows[0].margin,null);
 assert.equal(report.rows[0].epc,null);
 assert.equal(commercialReport({...data,entries:[],metrics:[]},'product').rows.length,0);
});