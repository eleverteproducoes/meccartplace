export const MAX_CENTS=100000000;
export const categories={commission:['Mercado Livre','Magalu','Shopee','Outros parceiros'],expense:['Hospedagem','Domínio','Marketing','Ferramentas','Impostos','Outras despesas']};
export const statuses={commission:['estimated','approved','received','cancelled'],expense:['pending','paid','cancelled']};
export const transitions={estimated:['approved','cancelled'],approved:['received','cancelled'],received:[],pending:['paid','cancelled'],paid:[],cancelled:[]};
export function validDate(s){if(typeof s!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(s)||s<'2000-01-01'||s>'2100-12-31')return false;const t=new Date(s+'T00:00:00Z');return Number.isFinite(+t)&&t.toISOString().slice(0,10)===s}
export function validMonth(s){return typeof s==='string'&&/^\d{4}-(0[1-9]|1[0-2])$/.test(s)&&s>='2000-01'&&s<='2100-12'}
export function cents(v){if(typeof v!=='string'||!/^\d{1,7}(?:[,.]\d{1,2})?$/.test(v.trim()))return null;const [a,b='']=v.trim().replace(',','.').split('.');const n=Number(a)*100+Number(b.padEnd(2,'0'));return n>0&&n<=MAX_CENTS?n:null}
export function today(date=new Date()){const parts=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(date).map(p=>[p.type,p.value]));return parts.year+'-'+parts.month+'-'+parts.day}
export function validEntry(e,now=today()){return !!e&&Object.hasOwn(categories,e.kind)&&categories[e.kind].includes(e.category)&&typeof e.description==='string'&&e.description.trim().length>0&&e.description.length<=140&&Number.isSafeInteger(e.amount)&&e.amount>0&&e.amount<=MAX_CENTS&&statuses[e.kind].includes(e.status)&&validDate(e.event_date)&&(['received','paid'].includes(e.status)?validDate(e.cash_date)&&e.cash_date<=now&&e.cash_date>=e.event_date:e.cash_date==null)}
export function summarize(entries,month){
 const out={estimated:0,approved:0,pending:0,received:0,paid:0,net:0,allReceived:0,allPaid:0,allNet:0,expenseGroups:{},days:{}};
 for(const e of entries){
  if(e.status==='estimated')out.estimated+=e.amount;
  if(e.status==='approved')out.approved+=e.amount;
  if(e.status==='pending')out.pending+=e.amount;
  if(e.status==='received')out.allReceived+=e.amount;
  if(e.status==='paid')out.allPaid+=e.amount;
  if(!e.cash_date?.startsWith(month+'-'))continue;
  const day=Number(e.cash_date.slice(-2));const d=out.days[day]??={received:0,paid:0};
  if(e.status==='received'){out.received+=e.amount;d.received+=e.amount}
  if(e.status==='paid'){out.paid+=e.amount;d.paid+=e.amount;out.expenseGroups[e.category]=(out.expenseGroups[e.category]||0)+e.amount}
 }
 out.net=out.received-out.paid;out.allNet=out.allReceived-out.allPaid;return out;
}
export function csvCell(v){let s=String(v??'');if(/^[\s\uFEFF]*[=+\-@\t\r\n]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"'}
