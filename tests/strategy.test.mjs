import test from 'node:test';
import assert from 'node:assert/strict';
import {advice,subject,cleanNote} from '../assets/strategy.js';
const d={title:'Teste',row:{key:'a'}};
const m={month:'2026-01',subject:subject(d),choice:'test',note:'Motivo'};
test('Ignora outro alvo e meses futuros',()=>{
 assert.equal(advice([m],d,'2025-12').text,'');
 assert.equal(advice([m],{...d,row:{key:'b'}},'2026-02').text,'');
});
test('Protege a decisão atual e lembra pendências',()=>{
 assert.equal(advice([m],d,m.month).current,m);
 assert.match(advice([m],d,'2026-02').text,/Conclua/);
});
test('Adapta orientação conforme avaliação e recusa',()=>{
 for(const [outcome,pattern] of [['good',/pequena escala/],['bad',/Reformule/],['neutral',/indicador/]])
 assert.match(advice([{...m,outcome}],d,'2026-02').text,pattern);
 assert.match(advice([{...m,choice:'reject'}],d,'2026-02').text,/Motivo/);
});
test('Exige justificativa curta',()=>{for(const v of [null,'  ', 'a'.repeat(401)])assert.equal(cleanNote(v),false)});
