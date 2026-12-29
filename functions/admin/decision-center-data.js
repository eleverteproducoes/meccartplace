import {proposalOutsideSQL,visibleProductIds,scopeWhere,visibleQueueScope} from '../../lib/review-product-scope.js';
import { REVIEW_PREVIEW } from '../../lib/review-dedupe.js';
import { selectOnlyDb } from '../../lib/operator-queue.js';
import { loadReviewQueue } from '../../lib/review-preview.js';
import { ensurePriceReview, priceReviewRows } from '../../lib/erp-price-review.js';

const attempt=async fn=>{try{return await fn()}catch{return null}};
const bounded=async(db,sql)=>(await db.prepare(sql).all()).results;
const utf8=new TextEncoder();
const fits=(value,bytes)=>utf8.encode(JSON.stringify(value)).length<=bytes;
const meta=(available,partial,limit,reason)=>({state:!available?'unavailable':partial?'partial':'loaded',limit,...(reason?{reason}:{})});

function slimQuotation(input){
 try{const {amount,condition,listingId}=JSON.parse(input);return JSON.stringify({amount,condition,listingId});}catch{return '{}'}
}
async function siteSnapshot(db) {
 const row=await db.prepare('SELECT revision,content FROM site_versions ORDER BY revision DESC LIMIT 1').first();
 if(!row||!Number.isSafeInteger(row.revision)||row.revision<0||typeof row.content!=='string'||row.content.length>400000)throw Error();
 const content=JSON.parse(row.content);
 if(!Array.isArray(content.products)||content.products.length>100||!content.fields||typeof content.fields!=='object')throw Error();
 const seen=new Set();
 for(const p of content.products){
  if(typeof p?.id!=='string'||seen.has(p.id)||typeof p.name!=='string'||typeof p.link!=='string'||typeof p.visible!=='boolean')throw Error();
  seen.add(p.id);
 }
 return {revision:row.revision,fields:content.fields,products:content.products};
}

// Existing admin middleware authenticates this view; no actions or schema repair.
export async function onRequest({request,env}) {
 const headers={'Cache-Control':'no-store','X-Robots-Tag':'noindex, nofollow'};
 const origin=new URL(request.url).origin,caller=request.headers.get('Origin');
 if(origin!==REVIEW_PREVIEW)return Response.json({error:'Não disponível.'},{status:404,headers});
 if((caller&&caller!==origin)||request.headers.get('Sec-Fetch-Site')==='cross-site')return Response.json({error:'Origem inválida.'},{status:403,headers});
 if(request.method!=='GET')return Response.json({error:'Método não permitido.'},{status:405,headers:{...headers,Allow:'GET'}});
 if(!env.TRAFFIC_DB)return Response.json({error:'Banco indisponível.'},{status:503,headers});
 let queries=0;
 const raw=selectOnlyDb(env.TRAFFIC_DB);
 const db={prepare(sql){
  if(++queries>20)throw Error('Limite de leitura.');
  const statement=raw.prepare(/\bLIMIT\s+\d+\s*$/i.test(sql)?sql:sql+' LIMIT 201');
  const protect=q=>({bind:(...args)=>protect(q.bind(...args)),first:()=>q.first(),all:async()=>{
   const rows=await q.all();
   if(!Array.isArray(rows?.results)||rows.results.length>200||JSON.stringify(rows.results).length>1800000)throw Error('Recorte excedido.');
   return rows;
  }});
  return protect(statement);
 }},now=Date.now();
 const site=await attempt(()=>siteSnapshot(db));
 const visibility=visibleQueueScope(new URL(request.url).searchParams.get('vitrine'));
 const executiveRestriction=site&&visibility!=='all'?' AND '+scopeWhere(proposalOutsideSQL(),visibility):'';
 const [items,alerts,decisions,proposals]=await Promise.all([
  site||visibility==='all'?attempt(()=>loadReviewQueue(db,'',{dedupe:true,view:'pending',readOnly:true,currentSite:site,now,visibility})):null,
  attempt(()=>bounded(db,"SELECT id,substr(name,1,120) AS name,status,last_run FROM ai_agents WHERE enabled=1 AND status IN ('error','blocked') ORDER BY name,id LIMIT 31")),
  site?attempt(async()=>{await ensurePriceReview(db);return priceReviewRows(db,site,now,null,{readOnly:true,salesReview:true,requireOfficialIdentity:true,visibility})}):null,
  site||visibility==='all'?attempt(async()=>{const stmt=db.prepare("SELECT id,kind,substr(title,1,180) AS title,status,created_at FROM ai_proposals WHERE status='executive_review'"+executiveRestriction+" ORDER BY created_at,id LIMIT 31");return (await (executiveRestriction?stmt.bind(visibleProductIds(site)):stmt).all()).results;}):null
 ]);
 const reviewPartial=!items||!alerts||items?.length>40||alerts?.length>30||items?.some(x=>!x.reviewFingerprint||!x.centralPriceAvailable||(!site&&x.kind!=='social_reply'));
 let reviews=items||alerts?{items:items?.slice(0,40).map(({id,kind,title,status,created_at,author_id,reviewFingerprint,versionGroup,actionable,ceoSupported,preview,centralPriceDependent,centralPriceAvailable,centralPriceExact,payload})=>({
  id,kind,title,status,created_at,author_id,reviewFingerprint,versionGroup,actionable,ceoSupported,preview:{revision:preview.revision,alerts:preview.alerts,changes:preview.changes,product:preview.product?{title:preview.product.title,price:preview.product.price,listing:preview.product.listing}:null},centralPriceDependent,centralPriceAvailable,centralPriceExact,
  ...(kind==='update_product'&&(payload?.changes||payload?.product)?.price!==undefined?{payload:{changes:{price:true}}}:{})
 }))??null,alerts:alerts?.slice(0,30)??null}:null;
 let erp=decisions?{decisions:decisions.map(({id,department,reference_id,decision_json,input_summary,outcome_status,created_at,priceReview,salesReview})=>({id,department,reference_id,decision_json:slimQuotation(decision_json),input_summary,outcome_status,created_at,priceReview,salesReview})),products:site.products.map(({id,name,link,visible})=>({id,name,link,visible})),siteRevision:site.revision,serverTime:now}:null;
 let ceo=proposals?{proposals:proposals.slice(0,30)}:null;
 const oversize={
  reviews:!fits(reviews,118000),erp:!fits(erp,24000),ceo:!fits(ceo,12000)
 };
 if(oversize.reviews)reviews=null;
 if(oversize.erp)erp=null;
 if(oversize.ceo)ceo=null;
 const sourceMeta={
  reviews:meta(Boolean(reviews),reviewPartial,'Até 40 versões e 30 agentes',oversize.reviews?'Recorte excedeu o limite de leitura segura.':reviewPartial?'Cobertura limitada ou fonte de evidência indisponível.':null),
  erp:meta(Boolean(erp),decisions?.length>=30,'Últimos 30 registros do ERP',oversize.erp?'Recorte excedeu o limite de leitura segura.':decisions?.length>=30?'Pode haver registros fora do recorte.':!erp?'Catálogo ou proteção de revisão indisponível.':null),
  ceo:meta(Boolean(ceo),proposals?.length>30,'Até 30 deliberações',oversize.ceo?'Recorte excedeu o limite de leitura segura.':proposals?.length>30?'Há deliberações fora do recorte.':null)
 };
 const response={now,visibility,reviews,erp,ceo,sourceMeta};
 if(!fits(response,160000))return Response.json({error:'Recorte excedeu o limite de leitura segura.'},{status:503,headers});
 return Response.json(response,{headers});
}
