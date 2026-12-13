export const types={title:'Título',description:'Descrição',image:'Imagem',placement:'Posição na vitrine',cta:'Chamada para ação'};
export function compatible(a,b){
 return !!a&&!!b&&a.id!==b.id&&['channel','medium','target','date'].every(k=>a[k]===b[k]);
}
export function fresh(c){
 return c.status==='planned'&&!c.views&&!c.clicks&&!c.entries;
}
export function baseline(c){
 return JSON.stringify([c.target,c.medium,c.channel,c.date,c.caption]);
}
export function assess(t,a,b){
 if(!compatible(a,b)||baseline(a)!==t.base_a||baseline(b)!==t.base_b)return 'Campanhas alteradas. Interrompa e revise as variantes.';
 if([a,b].some(c=>c.status!=='finished'))return 'Acompanhar até encerrar as duas campanhas.';
 if(a.pending||b.pending)return 'Conferir repasses e despesas pendentes.';
 if([a,b].some(c=>c.views<100||c.clicks<20||c.receipts<3))return 'Amostra insuficiente para orientar novos testes.';
 if(Math.max(a.views,b.views)>2*Math.min(a.views,b.views))return 'Exposição desigual. Repetir em condições semelhantes.';
 const x=(a.received-a.paid)/a.views,y=(b.received-b.paid)/b.views;
 if(Math.max(x,y)<=0)return 'Rever custos antes de repetir.';
 if(Math.abs(x-y)<0.1*Math.max(x,y))return 'Diferença pequena. Sem preferência.';
 return y>x?'B':'A';
}
export function signal(t,a,b){
 const result=assess(t,a,b);
 return {result,stamp:JSON.stringify([a,b].map(c=>c&&[c.views,c.clicks,c.receipts,c.received,c.paid,c.pending,c.entries,c.version]))};
}
export function learn(tests,agent,kind){
 const valid=tests.filter(t=>t.agent===agent&&t.kind===kind&&t.state==='accepted'&&t.stamp===t.current.stamp&&['A','B'].includes(t.current.result));
 const n=valid.length,wins=valid.filter(t=>t.current.result==='B').length;
 const score=(wins+1)/(n+2);
 return {n,wins,score,tip:n<3?'Coletar mais comparações.':score>=0.75?'Testar outra variação desta categoria.':score<=0.25?'Rever a hipótese antes de substituir o controle.':'Resultados mistos. Variar apenas um elemento.'};
}