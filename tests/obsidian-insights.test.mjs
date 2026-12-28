import test from 'node:test';
import assert from 'node:assert/strict';
import {normalize,adminPath,timestamp,attributionHealth,linkAlerts,prioritize,completedSince} from '../assets/obsidian-insights-model.js';

test('busca ignora acentos e caixa',()=>assert.equal(normalize('  AÇÃO  '),'acao'));
test('somente destinos administrativos locais',()=>{
 assert.equal(adminPath('/admin/marketing?x=1#links-afiliado'),'/admin/marketing?x=1#links-afiliado');
 for(const u of ['//evil.test/admin','/administrator','/admin/../../outside','https://evil.test/admin'])assert.equal(adminPath(u),'');
});
test('atribuição distingue ausência de dados de zero',()=>{
 assert.equal(attributionHealth({status:'unavailable',total:0}),null);
 assert.equal(attributionHealth({status:'available',total:5,attributed:4,unattributed:2}),null);
 assert.deepEqual(attributionHealth({status:'available',total:0,attributed:0,unattributed:0}),{total:0,attributed:0,unattributed:0,ratio:null});
 assert.equal(attributionHealth({status:'available',total:10,attributed:8,unattributed:2}).ratio,.8);
});
test('alertas de vínculo respeitam vencimento e bloqueio',()=>{
 const now=1700000000000;
 const result=linkAlerts([{name:'A',confirmed:true,expiresAt:now-1},{name:'B',blocked:true},{name:'C',confirmed:true,expiresAt:now+86400000},{name:'D',confirmed:true,expiresAt:now+4*86400000},{name:'E'}],now);
 assert.deepEqual(result.map(x=>[x.title,x.reason,x.urgent]),[['A','Conferência vencida',true],['B','Vínculo bloqueado',true],['C','Conferência vence em até 3 dias',false],['E','Conferência pendente',false]]);
});
test('prioridades descartam duplicatas e destinos externos',()=>{
 const a={title:'A',url:'/admin/erp',rank:2},b={title:'B',url:'/admin/aprovacoes',rank:0};
 assert.deepEqual(prioritize([a,b,a,{title:'X',url:'https://evil.test',rank:0}]),[b,a]);
});
test('resumo conta somente envios com data posterior conhecida',()=>{
 assert.equal(completedSince(null,100),null);
 assert.equal(completedSince([{state:'recorded',recordedAt:101},{state:'ready',recordedAt:102},{state:'recorded',recordedAt:100},{state:'recorded'}],100),1);
 assert.equal(timestamp('invalid'),null);
});

