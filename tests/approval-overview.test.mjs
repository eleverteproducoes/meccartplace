import test from 'node:test';
import assert from 'node:assert/strict';
import {buildApprovalOverview,filterApprovalRows} from '../assets/approval-overview-model.js';
import {onRequestGet as approvals} from '../functions/admin/aprovacoes.js';
import {onRequestGet as reviews} from '../functions/admin/revisoes.js';
import {PANEL_PREVIEW as base} from '../assets/panel-navigation-model.js';
const now=Date.UTC(2026,11,27,12);
const p=(id,kind='update_product',extra={})=>({id,kind,title:'Produto Áudio '+id,actionable:true,status:'awaiting_review',created_at:now-1000,reviewFingerprint:'fp-'+id,payload:{},preview:{result:{label:'Pendente'},changes:[{label:'Descrição',before:'Antes',after:'Depois'}]},...extra});
const data=()=>({reviews:{items:[p('1'),p('duplicate','update_product',{reviewFingerprint:'fp-1'}),p('done','update_product',{status:'reviewed'})],held:[p('2','campaign_draft',{actionable:false,liveEvidence:{ready:false,reason:'Preço não confirmado',checks:[]}})],alerts:[{id:'agent',name:'Agente',status:'error'}]},
 erp:{serverTime:now,policies:[{policy_key:'price_max_age_hours',policy_value:'6'}],products:[{id:'prod',name:'Produto ERP',link:'https://meli.la/teste'}],decisions:[{id:'erp-1',reference_id:'prod',input_summary:'https://meli.la/teste',department:'pricing',outcome_status:'pending',created_at:'2026-12-27 10:00:00',decision_json:JSON.stringify({amount:10000,source:'mercadolivre',collector:'win-collector',trustLabel:'Sinais favoráveis'})}]},
 ceo:{proposals:[p('1','update_product',{status:'executive_review'}),p('ceo','council_decision',{status:'executive_review'})]},
 council:{items:[{productId:'prod',productName:'Produto ERP',actions:[{kind:'paid',status:'hold',reason:'Sem comissões'}]}],checkedAt:now},
 packages:{enabled:true,items:[{id:'pack',title:'Pacote',status:'pending_review',expiresAt:now+60000,createdAt:now,mediaReady:true,releaseReady:true,affiliateUrl:'https://meli.la/abc',version:1},{id:'expired',status:'pending_review',expiresAt:now-1}]}});
test('only existing returned records, no duplicates, history and expired packages omitted',()=>{
 const out=buildApprovalOverview(data(),now);
 assert.equal(out.rows.length,7);assert.equal(out.sources.reviews.count,3);assert.equal(out.sources.ceo.count,1);
 assert.deepEqual(out.rows.map(x=>x.priority),['urgent','today','today','today','today','blocked','later']);
 assert.equal(out.rows.find(x=>x.key==='proposal:2').href,'/admin/aprovacoes?id=2&view=precheck#propostas');
 assert.equal(out.rows.find(x=>x.key==='erp:erp-1').href,'/admin/aprovacoes?aba=erp&decisao=erp-1#erp-decisions-tab');
 assert.match(out.rows.find(x=>x.key==='erp:erp-1').facts[1].value,/win-collector/);
 assert.equal(filterApprovalRows(out.rows,'product','audio').length,1);
 assert.equal(filterApprovalRows(out.rows,'creative').length,2);
});
test('ERP with changed listing or expired evidence remains in visual precheck; no action is synthesized',()=>{
 const d=data();d.erp.decisions[0].input_summary='https://meli.la/old';let r=buildApprovalOverview(d,now).rows.find(x=>x.key==='erp:erp-1');assert.equal(r.priority,'blocked');assert.match(r.reason,/classificação é visual/);d.erp.decisions[0].input_summary='https://meli.la/teste';d.erp.decisions[0].created_at='2026-12-26 12:00:00';r=buildApprovalOverview(d,now).rows.find(x=>x.key==='erp:erp-1');assert.equal(r.priority,'blocked');
});
test('unavailable and disabled are distinct from empty loaded lists',()=>{
 const out=buildApprovalOverview({reviews:{items:[],held:[],alerts:[]},erp:null,packages:{enabled:false,items:[]},ceo:{proposals:[]},council:{items:[]}},now);
 assert.equal(out.rows.length,0);assert.equal(out.sources.erp.state,'unavailable');assert.equal(out.sources.packages.state,'disabled');assert.equal(out.sources.ceo.state,'loaded');assert.equal(out.partial,true);
});
test('overview default Preview only, original anchors and explicit views remain',async()=>{
 const root=await approvals({request:new Request(base+'/admin/aprovacoes')});
 const html=await root.text();assert.match(html,/id="approval-overview"/);assert.match(html,/id="approval-legacy"/);assert.match(html,/id="review-list"/);assert.match(html,/id="ocorrencias"/);
 for(const path of ['/admin/aprovacoes?id=test&view=pending','/admin/aprovacoes?view=history','/admin/aprovacoes?view=precheck','/admin/aprovacoes?aba=erp','/admin/aprovacoes?aba=pacotes']){
  const res=await approvals({request:new Request(base+path)});assert.doesNotMatch(await res.text(),/id="approval-overview"/,path);
 }
 assert.doesNotMatch(await (await reviews({request:new Request('https://meccartplace.pages.dev/admin/revisoes')})).text(),/id="approval-overview"/);
});
