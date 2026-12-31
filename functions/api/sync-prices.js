import {collectorHostDenied} from '../../lib/public-host.js';
import {readSite} from '../../lib/site.js';
import {collectorPaused} from '../../lib/automatic-price-control.js';
import {ERP_REVIEW_PREVIEW,ensurePriceReview} from '../../lib/erp-price-review.js';
import {syncEvent,ensureErp,partnerOf,priceStatements} from '../../lib/erp.js';
import {collectorExecutors,collectorErrors,cleanAudit,validateCollectorEvidence} from '../../lib/collector-evidence.js';
import {collectorProducts,collectionSchemaReady,attemptStatement} from '../../lib/collection-attempts.js';
const reply=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'no-store'}});
const active=async db=>(await readSite(db)).products.filter(p=>p.visible&&partnerOf(p.link));
const pausedReply=()=>reply({error:'Verificação automática de preços pausada.',paused:true},409);
async function robust({env,request,body}){
 const db=env.TRAFFIC_DB;
 if(!collectorExecutors.has(body.executor)||!Array.isArray(body.items)||!body.items.length||body.items.length>15)return reply({error:'Confira executor e lote de 1 a 15 produtos.'},400);
 if(!await collectionSchemaReady(db))return reply({error:'Migration de saúde da coleta ainda não instalada no Preview. Nenhuma cotação gravada.'},409);
 await ensureErp(db);await ensurePriceReview(db);
 const outcomes=[],duplicate=new Set();
 const counts=new Map();for(const i of body.items)counts.set(i?.id,(counts.get(i?.id)||0)+1);
 for(const item of body.items){
  if(await collectorPaused(env,request))return reply({error:'Verificação pausada. Lotes anteriores já recebidos permanecem registrados.',paused:true,
   saved:outcomes.filter(x=>x.status==='ok').length,failed:outcomes.filter(x=>x.status==='error').length,results:outcomes},409);
  const products=await collectorProducts(db,await active(db));
  const p=products.find(x=>x.id===item?.id&&x.link===item?.link);
  // Never store an error under a hidden, foreign or stale catalog link.
  if(!p||counts.get(item?.id)!==1){
   if(!duplicate.has(item?.id)){duplicate.add(item?.id);outcomes.push({id:typeof item?.id==='string'?item.id.slice(0,80):'',status:'error',code:'invalid_item',recorded:false});}
   continue;
  }
  const now=Date.now(),code=item.error!==undefined?
   (typeof item.error==='string'&&collectorErrors.has(item.error)?item.error:'invalid_item'):validateCollectorEvidence(p,item);
  try{
   if(code){await attemptStatement(db,p,body.executor,now,{error:code}).run();outcomes.push({id:p.id,status:'error',code,recorded:true});continue;}
   const observation=crypto.randomUUID(),rows=priceStatements(db,p,item.amount,partnerOf(p.link),'win-collector',now,cleanAudit(item.storeAudit,partnerOf(p.link)),true,observation,{executor:body.executor,listingId:item.evidence.listingId,evidenceMethod:item.evidence.method});
   // Recheck pause and exact current catalog before a successful quote is committed.
   if(await collectorPaused(env,request))return reply({error:'Verificação pausada. Lotes anteriores já recebidos permanecem registrados.',paused:true,
    saved:outcomes.filter(x=>x.status==='ok').length,failed:outcomes.filter(x=>x.status==='error').length,results:outcomes},409);
   const latest=(await collectorProducts(db,await active(db))).find(x=>x.id===p.id&&x.link===p.link);
   if(!latest||validateCollectorEvidence(latest,item)){
    outcomes.push({id:p.id,status:'error',code:'listing_changed',recorded:false});continue;
   }
   await db.batch([...rows,attemptStatement(db,p,body.executor,now,{observation,listingId:item.evidence.listingId})]);
   outcomes.push({id:p.id,status:'ok',observation,recorded:true});
  }catch{
   // Atomic D1 batch means a failed price write cannot advance the last-valid timestamp.
   let recorded=false;try{await attemptStatement(db,p,body.executor,now,{error:'save_failed'}).run();recorded=true;}catch{}
   outcomes.push({id:p.id,status:'error',code:'save_failed',recorded});
  }
 }
 const saved=outcomes.filter(x=>x.status==='ok').length,failed=outcomes.filter(x=>x.status==='error').length;
 try{await syncEvent(db,body.executor,saved,failed?(saved?'partial':'error'):'ok').run();}catch{/* Per-item receipts are authoritative. */}
 return reply({ok:true,saved,failed,results:outcomes,executor:body.executor});
}
async function handle({env,request}){
 if(collectorHostDenied(request))return reply({error:'Não encontrado.'},404);
 if(!env.SYNC_PRICE_KEY||request.headers.get('x-sync-key')!==env.SYNC_PRICE_KEY)return reply({error:'Não autorizado.'},401);
 try{
 const db=env.TRAFFIC_DB,preview=new URL(request.url).origin===ERP_REVIEW_PREVIEW;
 if(await collectorPaused(env,request))return request.method==='GET'?reply({products:[],paused:true}):pausedReply();
 const catalog=await active(db),products=catalog.map(({id,name,link})=>({id,name,link}));
 if(request.method==='GET'){
  if(preview&&request.headers.get('x-price-sync-protocol')==='2'){
   if(!await collectionSchemaReady(db))return reply({error:'Migration de saúde da coleta ainda não instalada no Preview.'},409);
   return reply({products:await collectorProducts(db,catalog),protocol:2});
  }
  return reply({products});
 }
 const raw=await request.text();
 if(raw.length>65536)return reply({},413);
 const body=JSON.parse(raw);
 if(body?.protocol===2)return preview?await robust({env,request,body}):reply({error:'Coletor robusto disponível apenas no Preview.'},404);
 if(body?.protocol!==undefined)return reply({error:'Versão de coletor inválida.'},400);
 // Existing protocol retained to avoid breaking installed collectors. In Preview this
 // still creates pending observations; without exact approval it does not count as valid health.
 const items=body?.items;
 if(!Array.isArray(items)||!items.length||items.length>15)return reply({error:'Envie de 1 a 15 produtos.'},400);
 const now=Date.now(),seen=new Set(),rows=[];
 for(const i of items){
  const p=products.find(p=>p.id===i?.id&&p.link===i.link);
  const a=i?.storeAudit;
  if(!p||seen.has(p.id)||!Number.isSafeInteger(i.amount)||i.amount<1||i.amount>100000000||
    (a!=null&&(typeof a!=='object'||Array.isArray(a)||a.partner&&a.partner!==partnerOf(p.link))))return reply({error:'Confira produto, link, parceiro e preço em centavos.'},400);
  seen.add(p.id);
  rows.push(...priceStatements(db,p,i.amount,partnerOf(p.link),'win-collector',now,a,true));
 }
 await ensureErp(db);
 await ensurePriceReview(db);
 if(await collectorPaused(env,request))return pausedReply();
 await db.batch([...rows,syncEvent(db,"windows",items.length)]);
 return reply({ok:true,saved:items.length});
 }catch(e){return reply({error:'Não foi possível sincronizar o lote.'},e instanceof SyntaxError?400:503)}
}
export {handle as onRequestGet,handle as onRequestPost};
