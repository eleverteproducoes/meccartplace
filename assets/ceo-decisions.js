import { commercialReport } from './commercial-model.js';

// Each view describes the same cash flow. Never sum across views.
export function decisions(data){
 const {rows,unassigned}=commercialReport(data,'campaign');
 const products=commercialReport(data,'product');
 const out=[];
 const missing=(r)=>r && (r.received||r.paid);
 if(missing(unassigned))out.push({title:'Conferir vínculos das campanhas',row:unassigned,
 reason:'Use Conciliar nas comissões e Atribuir despesa nos pagamentos com origem conhecida. Mantenha custos gerais separados.'});
 const active=new Set(data.products.map(p=>p.id));
 const best=products.rows.find(r=>active.has(r.key)&&r.net>0);
 const worst=rows.filter(r=>r.key&&r.net<0).at(-1);
 if(worst)out.push({title:'Revisar campanha',row:worst,
 reason:'Os pagamentos superaram os recebimentos. Confira comissões a receber e datas de repasse antes de reduzir a divulgação.'});
 if(best&&!missing(products.unassigned))out.push({title:'Priorizar teste de conteúdo',row:best,
 reason:'Maior saldo positivo entre os produtos divulgados. Teste uma nova chamada sem aumentar o orçamento. O item comprado pode ser diferente.'});
 else if(!missing(unassigned)&&missing(products.unassigned))out.push({title:'Separar campanhas por produto',row:products.unassigned,
 reason:'Há valores sem produto identificado. Use links individuais no próximo teste para comparar produtos.'});
 const check=rows.filter(r=>r.key&&r.clicks>0&&!r.received&&r!==worst).sort((a,b)=>b.clicks-a.clicks)[0];
 if(check)out.push({title:'Conferir repasses',row:check,reason:'Há cliques sem recebimento registrado. Confira o extrato do parceiro. O pagamento pode ocorrer em outro mês.'});
 if(!out.length)out.push({title:rows.length?'Acompanhar o próximo fechamento':'Aguardando dados do mês',
 reason:rows.length?'Sem prioridade clara pelos critérios atuais. Confira os lançamentos antes de mudar a estratégia.':'Registre uma comissão ou despesa e vincule a campanha quando souber a origem. Também é possível selecionar outro mês.'});
 return out;
}
