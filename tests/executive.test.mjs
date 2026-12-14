import test from 'node:test';
import assert from 'node:assert/strict';
import {summary} from '../assets/executive.js';
const d={now:2000000,autopilot:{},offers:{},reviews:{},agents:{},executive:{heartbeat:{checked:1900000},team:{good:2,runs:3,agents:2},cash:{movements:0},open:{},trials:{}}};
test('Não confunde lacunas com operação saudável',()=>{
 const s=summary({now:100});
 assert.equal(s.cards[0][1],'Sem sinal');assert.equal(s.cards[3][1],'—');assert.ok(s.alerts.some(a=>a[0]==='Resumo parcial'));
});
test('Sem lançamentos não significa saldo negativo',()=>{
 const s=summary(d);assert.equal(s.cards[3][1],'Sem registros');assert.match(s.alerts[0][0],/Sem alertas/);
});
test('Freio e atraso vêm antes de pendências financeiras',()=>{
 const s=summary({...d,autopilot:{emergency_stop:true},executive:{...d.executive,heartbeat:{checked:100},cash:{movements:1,net:-100},open:{total:2}}});
 assert.match(s.alerts[0][0],/Freio/);assert.match(s.alerts[1][0],/agendador/);assert.match(s.next[0][0],/Avaliar/);
});