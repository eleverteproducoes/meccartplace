import test from 'node:test';
import assert from 'node:assert/strict';
import {newRun,taskState,startTask,makePrompt,recordResult,restoreRun,reviewPilot,summarizePilot,PILOT_ORIGIN} from '../assets/multiagent-pilot-model.js';
import {runLocalQwen} from '../scripts/multiagent-qwen.mjs';
import {onRequestGet as teamPage} from '../functions/admin/equipe.js';
import {onRequest as adminAuth} from '../functions/admin/_middleware.js';
const initial=()=>newRun('Teste público: 13s, 3s médios; cliques ausentes.',1000,'test-12345678');
const fill=(r,id,t=1100)=>recordResult(startTask(r,id,t),id,{result:'Resultado fictício de teste: sem preço.',now:t+100});
test('três tarefas paralelas, Claude espera todas e preserva resultado anterior',()=>{
 let r=initial();assert.equal(taskState(r,'claude'),'aguardando');assert.throws(()=>makePrompt(r,'claude'));assert.throws(()=>startTask(r,'claude',1100));
 for(const id of ['gpt','muse','qwen'])assert.equal(taskState(r,id),'pronto');
 r=fill(r,'gpt');r=fill(r,'qwen');assert.equal(taskState(r,'claude'),'aguardando');
 r=fill(r,'muse');assert.equal(taskState(r,'claude'),'pronto');assert.match(makePrompt(r,'claude'),/ENTREGAS ANTERIORES/);assert.match(makePrompt(r,'claude'),/Resultado fictício/);
 assert.throws(()=>startTask(r,'claude',1150));assert.throws(()=>recordResult(r,'gpt',{result:'overwrite',now:1500}));
});
test('revisão humana só após quatro entregas, sem aprovação comercial',()=>{
 let r=initial();assert.throws(()=>reviewPilot(r,'util',1100));
 for(const id of ['gpt','muse','qwen'])r=fill(r,id);r=fill(r,'claude',1300);assert.equal(summarizePilot(r).readyForHuman,true);r=reviewPilot(r,'util',1500);assert.equal(r.review.scope,'laboratorio-sem-publicacao');
 assert.deepEqual(restoreRun(JSON.stringify(r)),r);assert.throws(()=>reviewPilot(r,'util',1600));
});
test('bloqueia credencial, origem externa, campo de modelo e dado inválido',()=>{
 assert.throws(()=>newRun('senha: segredo123456',1000,'test-12345678'));
 const r=startTask(initial(),'gpt',1100);assert.throws(()=>recordResult(r,'gpt',{result:'',now:1200}));assert.throws(()=>recordResult(r,'gpt',{result:'ok',source:'arquivo-local',now:1200}));
 assert.throws(()=>recordResult(r,'gpt',{result:'ok',now:1000}));assert.throws(()=>recordResult(r,'gpt',{result:'ok',rating:9,now:1200}));
 assert.throws(()=>restoreRun(JSON.stringify({...r,environment:'production'})));assert.throws(()=>restoreRun(JSON.stringify({...r,tasks:{provider:{}}})));
});
test('Qwen somente endereço privado local, sem GPU, sem download, saída identificada',async()=>{
 const calls=[];const fetcher=async(url,opts)=>{calls.push({url,opts});return Response.json(url.endsWith('/tags')?{models:[{name:'qwen3.5:4b',size:1}]}:{model:'qwen3.5:4b',done:true,message:{content:'Resultado fictício local'}})};
 const r=await runLocalQwen(initial(),'qwen3.5:4b',{fetcher,clock:()=>1200});assert.equal(r.tasks.qwen.source,'arquivo-local');
 assert.deepEqual(calls.map(x=>x.url),['http://127.0.0.1:11434/api/tags','http://127.0.0.1:11434/api/chat']);assert.equal(JSON.parse(calls[1].opts.body).options.num_gpu,0);
 await assert.rejects(runLocalQwen(initial(),'qwen:cloud',{fetcher}));await assert.rejects(runLocalQwen(initial(),'qwen3.5:4b',{fetcher:async()=>Response.json({models:[]})}));
});
test('painel só aparece na origem Preview; produção conserva a tela',async()=>{
 const prev=await teamPage({request:new Request(PILOT_ORIGIN+'/admin/equipe')});assert.equal(prev.status,200);const html=await prev.text();assert.match(html,/id="multiagent-pilot"/);assert.match(html,/multiagent-pilot.js/);
 const prod=await teamPage({request:new Request('https://meccartplace.pages.dev/admin/equipe')});const production=await prod.text();assert.doesNotMatch(production,/multiagent-pilot/);
});

test('rota continua sob login administrativo',async()=>{
 const res=await adminAuth({request:new Request(PILOT_ORIGIN+'/admin/equipe'),env:{ADMIN_PASSWORD:'fictional-test-password-over-32-characters'},data:{},next:()=>{throw Error('não pode alcançar a página');}});
 assert.equal(res.status,401);assert.doesNotMatch(await res.text(),/id=\"multiagent-pilot\"/);
});

import {RULESET,PILOT_RULES,auditDelivery,computeMetrics} from '../assets/multiagent-pilot-rules.js';
test('regras aprendidas entram nos quatro prompts, sem modificar as entregas',()=>{
 let r=initial();for(const id of ['gpt','muse','qwen'])assert.match(makePrompt(r,id),/REGRAS PERMANENTES DO LABORATÓRIO/);
 for(const id of ['gpt','muse','qwen'])r=fill(r,id);
 assert.match(makePrompt(r,'claude'),/CTR por impressões/);assert.equal(PILOT_RULES.length,10);
});
test('erros reais reproduzidos são sinalizados por regras distintas e revisão útil bloqueada',()=>{
 let r=newRun('Redmi Buds 6 Play',1000,'test-guard-1234');
 r=fill(r,'gpt');
 r=recordResult(startTask(r,'muse',1100),'muse',{result:'Teste com 50% de volume e SBC.',now:1200});
 const bad=[ 'A relação entre 36h totais e 7,5h por carga indica a eficiência energética do produto; isso é apenas o tempo de recarga do estojo.',
 'Tempo Médio Assistido: (Soma dos segundos assistidos / Total de plays) × 1000',
 'Cliques (CTR): (Cliques no link da bio / Visualizações) × 100',
 'Compras Confirmadas: Vendas atribuídas via pixel.',
 'Comparar com benchmarks da categoria.'].join('\n');
 r=recordResult(startTask(r,'qwen',1100),'qwen',{result:bad,now:1200});
 r=recordResult(startTask(r,'claude',1300),'claude',{result:'A frase incorreta auditada foi “Compras Confirmadas: Vendas atribuídas via pixel”.',now:1400});
 const summary=summarizePilot(r);assert.equal(summary.alerts.length,8);assert.equal(summary.alerts.filter(a=>a.level==='block').length,6);
 assert.equal(summary.blocked,true);assert.equal(summary.rulesVersion,RULESET);assert.equal(summary.readyForHuman,true);
 assert.throws(()=>reviewPilot(r,'util',1500),/erros objetivos/);assert.equal(r.tasks.qwen.result,bad);
 assert.equal(reviewPilot(r,'refazer',1500).review.verdict,'refazer');
 assert.deepEqual(restoreRun(JSON.stringify(r)),r);
});
test('correções e citações de erro pelo auditor não são tratadas como nova afirmação',()=>{
 const good='Redmi Buds 6 Play: 7,5h de reprodução por carga, 36h com estojo. A razão 36/7,5 não mede eficiência energética. Teste 50% de volume, redução de ruído desligada, SBC. Tempo médio em segundos = segundos ÷ reproduções, sem ×1000. Cliques na bio sem atribuição; CTR por impressões. Compras confirmadas apenas no relatório oficial de afiliados.';
 assert.deepEqual(auditDelivery(good,{role:'qwen'}),[]);
 assert.deepEqual(auditDelivery('Tempo médio: segundos / reproduções × 1000',{role:'claude'}),[]);
});
test('histórico de revisão v1 permanece histórico sem gerar aprovação comercial',()=>{
 let r=initial();for(const id of ['gpt','muse','qwen'])r=fill(r,id);r=fill(r,'claude',1300);r.review={verdict:'util',at:1500,scope:'laboratorio-sem-publicacao'};
 assert.deepEqual(restoreRun(JSON.stringify(r)),r);
});
const metricBase={postId:'reel-1',from:'2026-12-28T19:00:00-03:00',to:'2026-12-30T19:00:00-03:00',durationSeconds:13,plays:10,watchSeconds:35,watchScope:'same_plays',impressions:20};
test('calculadora usa segundos, denominadores certos, origem e relatório exatos',()=>{
 const {postId,from,to}=metricBase;
 const x={...metricBase,clicks:{postId,from,to,count:2,source:'exclusive_link',linkId:'reel-1-link'},affiliate:{postId,from,to,source:'affiliate_report',confirmed:true,linkId:'reel-1-link',confirmedOrders:1,paidCommissionCents:500}};
 const got=computeMetrics(x);assert.equal(got.averageWatchSeconds,3.5);assert.equal(got.averageDurationPercent,3.5/13*100);assert.equal(got.attributedClicks,2);assert.equal(got.clicksPer100Views,20);assert.equal(got.ctrByImpressionsPercent,10);assert.equal(got.confirmedOrders,1);assert.equal(got.paidCommissionCents,500);
 for(const change of [{source:'bio'},{postId:'reel-2'},{to:'2026-12-29T19:00:00-03:00'}]){
  const result=computeMetrics({...x,clicks:{...x.clicks,...change}});assert.equal(result.attributedClicks,null);assert.equal(result.unattributedClicks,2);assert.equal(result.ctrByImpressionsPercent,null);assert.equal(result.confirmedOrders,null);
 }
 assert.equal(computeMetrics({...x,affiliate:{...x.affiliate,source:'pixel'}}).confirmedOrders,null);
 assert.equal(computeMetrics({...x,affiliate:{...x.affiliate,linkId:'outro'}}).paidCommissionCents,null);
 assert.equal(computeMetrics({...x,watchScope:'different'}).averageWatchSeconds,null);
});
test('calculadora não inventa zero, rejeita entradas inválidas e não divide por zero',()=>{
 const base={postId:'reel-1',from:metricBase.from,to:metricBase.to};
 const noData=computeMetrics(base);assert.equal(noData.plays,null);assert.equal(noData.averageWatchSeconds,null);assert.equal(noData.confirmedOrders,null);
 const zero=computeMetrics({...base,plays:0,watchSeconds:0,watchScope:'same_plays'});assert.equal(zero.plays,0);assert.equal(zero.averageWatchSeconds,null);
 assert.throws(()=>computeMetrics({...base,plays:-1}));assert.throws(()=>computeMetrics({...base,plays:0,watchSeconds:1}));assert.throws(()=>computeMetrics({...base,from:'errado'}));
});
test('referências privadas conhecidas não saem no handoff de auditoria',()=>{
 let r=initial();
 r=recordResult(startTask(r,'gpt',1100),'gpt',{result:'Relato público https://www.mi.com/br/product/redmi-buds-6-play/; registro https://muse.ai/thread/private-id e https://meccartplace.pages.dev/admin/equipe?teste=1',now:1200});
 r=fill(r,'muse');r=fill(r,'qwen');
 const prompt=makePrompt(r,'claude');assert.match(prompt,/referência privada omitida/);assert.match(prompt,/www\.mi\.com/);assert.doesNotMatch(prompt,/private-id|pages\.dev\/admin/);
 assert.match(r.tasks.gpt.result,/private-id/);
});
