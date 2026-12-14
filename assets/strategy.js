export const choices={test:'Testar',hold:'Adiar',reject:'Recusar'};
export const outcomes={good:'Positivo',bad:'Negativo',neutral:'Inconclusivo'};
export const subject=d=>JSON.stringify([d.title,d.row?.key??null]);
export const cleanNote=s=>typeof s==='string'&&s.trim().length>0&&s.length<=400;
export function advice(memory,d,month){
 const related=memory.filter(m=>m.subject===subject(d)&&m.month<=month);
 const current=related.find(m=>m.month===month);
 if(current)return {current,text:'Decisão do mês registrada. Consulte a memória abaixo.'};
 const previous=related[0];
 if(!previous)return {text:''};
 if(previous.choice==='reject')return {text:'Reavalie o motivo da última recusa antes de repetir. '+previous.month+' · '+previous.note};
 const text=previous.outcome==='bad'?'Reformule o teste antes de repetir.':
 previous.outcome==='good'?'Considere repetir em pequena escala e comparar os resultados.':
 previous.outcome==='neutral'?'Defina um indicador mais claro antes de repetir.':
 'Conclua a avaliação anterior antes de iniciar outro teste.';
 return {text:text+' '+previous.month+' · '+(previous.result||previous.note)};
}