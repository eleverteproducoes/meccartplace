import {readSite} from '../../lib/site.js';
import {collectorPaused} from '../../lib/automatic-price-control.js';
import {ERP_REVIEW_PREVIEW,ensurePriceReview} from '../../lib/erp-price-review.js';
import {syncEvent,ensureErp,partnerOf,priceStatements} from '../../lib/erp.js';
const reply=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'no-store'}});
async function handle({env,request}){
 if(!env.SYNC_PRICE_KEY||request.headers.get('x-sync-key')!==env.SYNC_PRICE_KEY)return reply({error:'Não autorizado.'},401);
 try{
 const db=env.TRAFFIC_DB,strict=new URL(request.url).origin===ERP_REVIEW_PREVIEW;
 if(await collectorPaused(env,request))return request.method==='GET'?reply({products:[],paused:true}):
  reply({error:'Verificação automática de preços pausada.',paused:true},409);
 const products=(await readSite(db)).products.filter(p=>p.visible&&partnerOf(p.link)).map(({id,name,link})=>({id,name,link}));
 if(request.method==='GET')return reply({products});
 const raw=await request.text();
 if(raw.length>65536)return reply({},413);
 const items=JSON.parse(raw)?.items;
 if(!Array.isArray(items)||!items.length||items.length>15)return reply({error:'Envie de 1 a 15 produtos.'},400);
 const now=Date.now(),seen=new Set(),rows=[];
 for(const i of items){
  const p=products.find(p=>p.id===i?.id&&p.link===i.link);
  const a=i?.storeAudit;
  if(!p||seen.has(p.id)||!Number.isSafeInteger(i.amount)||i.amount<1||i.amount>100000000||
    (a!=null&&(typeof a!=='object'||Array.isArray(a)||a.partner&&a.partner!==partnerOf(p.link))))return reply({error:'Confira produto, link, parceiro e preço em centavos.'},400);
  seen.add(p.id);
  rows.push(...priceStatements(db,p,i.amount,partnerOf(p.link),'win-collector',now,a,strict));
 }
 await ensureErp(db);
 if(strict)await ensurePriceReview(db);
 if(await collectorPaused(env,request))return reply({error:'Verificação automática de preços pausada.',paused:true},409);
 await db.batch([...rows,syncEvent(db,"windows",items.length)]);
 return reply({ok:true,saved:items.length});
 }catch(e){return reply({error:'Não foi possível sincronizar o lote.'},e instanceof SyntaxError?400:503)}
}
export {handle as onRequestGet,handle as onRequestPost};
