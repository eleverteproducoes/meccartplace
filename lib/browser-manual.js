import {readSite} from './site.js';
import {collectorProducts,missingTable} from './collection-attempts.js';
import {collectorUrl,listingIdentity,sameListing,productIdentity} from './collector-evidence.js';
import {ensureErp,partnerOf,priceStatements} from './erp.js';
import {ensurePriceReview} from './erp-price-review.js';
import {MAX_CENTS} from '../assets/finance-model.js';
export const browserManualExecutor='browser_manual';
const actorOk=actor=>/^admin-session:[a-f0-9]{64}$/.test(actor||'');
const uuidOk=v=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
const text=(value,max)=>typeof value==='string'&&value.length<=max&&!/[\u0000-\u001f\u007f<>]/u.test(value)?value.trim():null;
function exactListing(url){
 const id=listingIdentity(url);
 return id&&(id.partner!=='mercadolivre'||id.seller)?id:null;
}
function safeListing(url){
 const entry=collectorUrl(url),id=exactListing(url);
 if(!entry||!id)return '';
 const u=new URL(entry.url.origin+entry.url.pathname);
 if(id.partner==='mercadolivre'&&id.product&&id.seller)u.searchParams.set('wid','MLB'+id.seller);
 return u.href;
}
export function manualAmount(value){
 if(typeof value!=='string'||!/^\d{1,7}(?:[,.]\d{1,2})?$/.test(value.trim()))return null;
 const [whole,decimal='']=value.trim().replace(',','.').split('.');
 const n=Number(whole)*100+Number(decimal.padEnd(2,'0'));
 return Number.isSafeInteger(n)&&n>0&&n<=MAX_CENTS?n:null;
}
export async function browserManualReady(db){
 try{await db.prepare('SELECT id,executor,actor FROM browser_manual_checks LIMIT 1').all();return true;}
 catch(e){if(missingTable(e,'browser_manual_checks'))return false;throw e;}
}
async function catalog(db){
 const site=await readSite(db),active=site.products.filter(p=>p.visible&&collectorUrl(p.link)&&partnerOf(p.link));
 const products=await collectorProducts(db,active);
 return {site,products:products.map(p=>({...p,listing:safeListing(p.expectedListing||p.link)}))};
}
export async function browserManualList(db){
 if(!await browserManualReady(db))return {ready:false,products:[]};
 const {site,products}=await catalog(db);
 const {results=[]}=await db.prepare(`SELECT c.*,d.outcome_status FROM browser_manual_checks c LEFT JOIN decision_logs d ON d.id=c.id
  WHERE c.id=(SELECT newer.id FROM browser_manual_checks newer WHERE newer.product_id=c.product_id AND newer.affiliate_link=c.affiliate_link ORDER BY newer.checked_at DESC,newer.id DESC LIMIT 1)`).all();
 return {ready:true,revision:site.revision,products:products.map(p=>{
  const last=results.find(x=>x.product_id===p.id&&x.affiliate_link===p.link&&x.listing_id===exactListing(p.listing)?.identity&&x.reference_listing===(p.expectedListing||p.link));
  return {id:p.id,name:p.name,link:p.link,listing:p.listing,condition:last?.condition||'regular',availability:last?.availability||'available',
   seller:last?.seller||'',variant:last?.variant||'',last:last?{at:last.checked_at,status:last.outcome_status||last.availability}:null};
 })};
}
const result=(status,error,extra={})=>({status,body:{...(error?{error}:{ok:true}),...extra}});
export async function saveBrowserManual(db,input,actor,now=Date.now()){
 if(!actorOk(actor))return result(403,'Entre com sua sessão administrativa.');
 if(!await browserManualReady(db))return result(409,'Migration 004 pendente. Nada registrado.');
 if(!input||input.confirmed!==true||!uuidOk(input.requestId)||!Number.isSafeInteger(input.revision)||
 !['available','unavailable','unconfirmed'].includes(input.availability)||!['regular','pix'].includes(input.condition))return result(400,'Confira os dados e confirme o anúncio.');
 const seller=text(input.seller??'',100),variant=text(input.variant??'',100),evidence=text(input.evidence??'',240);
 if([seller,variant,evidence].includes(null))return result(400,'Confira os campos opcionais.');
 const amount=input.availability==='available'?manualAmount(input.price):null;
 if(input.availability==='available'&&!amount||input.availability!=='available'&&String(input.price??'').trim())return result(400,'Informe um preço válido e sem cupom, ou marque indisponível sem preço.');
 const {site,products}=await catalog(db);
 const p=products.find(p=>p.id===input.productId&&p.link===input.link);
 if(!p||site.revision!==input.revision)return result(409,'Produto ou versão mudou. Atualize a fila.');
 const expected=exactListing(p.listing),actual=exactListing(input.listingUrl);
 if(!expected||!actual||!sameListing(expected,actual))return result(409,'Anúncio ou vendedor não coincide com a referência cadastrada.');
 if(variant&&productIdentity(p.name,p.name,variant))return result(400,'Variante não corresponde ao produto cadastrado.');
 const listing=safeListing(input.listingUrl);
 const prior=await db.prepare('SELECT c.*,d.outcome_status FROM browser_manual_checks c LEFT JOIN decision_logs d ON d.id=c.id WHERE c.request_id=?').bind(input.requestId).first();
 if(prior){
  if(prior.actor!==actor||prior.product_id!==p.id||prior.affiliate_link!==p.link||prior.listing_id!==actual.identity||prior.amount!==amount||prior.condition!==input.condition||prior.availability!==input.availability||prior.seller!==seller||prior.variant!==variant||prior.evidence!==evidence)return result(409,'Registro já utilizado. Atualize a fila.');
  return result(200,null,{duplicate:true,id:prior.id,pending:prior.outcome_status==='pending',state:prior.outcome_status||prior.availability});
 }
 await ensureErp(db);await ensurePriceReview(db);
 const id=crypto.randomUUID(),meta={executor:browserManualExecutor,listingId:actual.identity,listingUrl:listing,evidenceMethod:'human_confirmation',condition:input.condition,actor,seller,variant,evidence};
 const insert=db.prepare(`INSERT INTO browser_manual_checks(id,request_id,product_id,affiliate_link,listing_id,listing_url,reference_listing,site_revision,executor,actor,checked_at,availability,condition,amount,seller,variant,evidence)
 VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).bind(id,input.requestId,p.id,p.link,actual.identity,listing,p.expectedListing||p.link,site.revision,browserManualExecutor,actor,now,input.availability,input.condition,amount,seller,variant,evidence);
 try{
  const rows=[insert];
  if(amount!==null)rows.push(...priceStatements(db,p,amount,partnerOf(p.link),'browser-manual',now,undefined,true,id,meta));
  await db.batch(rows);
  return result(200,null,{id,pending:amount!==null});
 }catch(e){
  if(/BROWSER_MANUAL_STALE_OR_DUPLICATE|UNIQUE constraint failed: browser_manual_checks/i.test(String(e)))return result(409,'Já existe esta cotação pendente ou o catálogo mudou. Atualize a fila.');
  throw e;
 }
}
