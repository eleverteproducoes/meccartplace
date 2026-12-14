import { ensureMarketing } from '../../lib/marketing.js';
import { saveStrategy, assignExpense, financeData, ensureFinance, createEntry, transitionEntry, setGoal, reconcileCommission } from '../../lib/finance.js';
import { today, validMonth, validEntry, summarize } from '../../assets/finance-model.js';
const fail=(error,status)=>Response.json({error},{status});
export async function onRequestGet({env,request}){
 const month=new URL(request.url).searchParams.get('month')||today().slice(0,7);
 if(!validMonth(month))return fail('Mês inválido.',400);
 try{const data=await financeData(env.TRAFFIC_DB,month);return Response.json({...data,month,today:today(),summary:summarize(data.entries,month)})}catch{return fail('Financeiro indisponível.',503)}
}
export async function onRequestPost({env,request}){
 if(request.headers.get('Origin')!==new URL(request.url).origin||request.headers.get('Content-Type')!=='application/json')return fail('Origem ou formato inválido.',403);
 const length=Number(request.headers.get('Content-Length'));if(!Number.isInteger(length)||length<1||length>4000)return fail('Solicitação inválida.',400);
 const b=await request.json().catch(()=>null);if(!b)return fail('Dados inválidos.',400);
 try{
  const db=env.TRAFFIC_DB;await ensureFinance(db);let ok=false;
  if(b.action==='strategy'||b.action==='review'){
   ok=await saveStrategy(db,b,new URL(request.url).searchParams.get('month'));
   if(!ok)return fail('Confira a justificativa e atualize os dados. A recomendação ou a decisão pode ter mudado.',409);
  }else if(b.action==='create'){
   if(!validEntry(b.entry))return fail('Confira valor, categoria, situação e datas.',400);
   ok=await createEntry(db,b.entry,b.id);
  }else if(b.action==='transition'){
   if(typeof b.id!=='string'||!Number.isSafeInteger(b.version))return fail('Registro inválido.',400);
   ok=await transitionEntry(db,b.id,b.version,b.status,b.date);
  }else if(b.action==='reconcile'){
   await ensureMarketing(db);
   ok=await reconcileCommission(db,b.id,b.version,b.reference,b.campaign,b.sourceVersion);
   if(!ok)return fail('Confira a referência, a campanha e se o lançamento mudou ou se a referência já está em uso.',409);
  }else if(b.action==='allocate'){
   await ensureMarketing(db);
   ok=await assignExpense(db,b);
   if(!ok)return fail('Confira a campanha e a plataforma ou atualize a página antes de tentar de novo.',409);
  }else if(b.action==='goal')ok=await setGoal(db,b.month,b.amount);
  else return fail('Ação inválida.',400);
  if(!ok)return fail('Operação não aplicada. Confira o limite, a situação e se o registro já foi atualizado.',409);
  return onRequestGet({env,request});
 }catch{return fail('Não foi possível salvar. Atualize a página antes de tentar novamente.',503)}
}