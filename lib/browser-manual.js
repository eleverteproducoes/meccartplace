import {readSite} from './site.js';
import {missingTable} from './collection-attempts.js';
import {collectorUrl,listingIdentity,sameListing,productIdentity} from './collector-evidence.js';
import {ensureErp,partnerOf,priceStatements,evaluateStoreTrust} from './erp.js';
import {requireTransactionInvariants,transactionInvariantStatement} from './transaction-invariants.js';
import {canonicalMercadoLivreListing,verifiedMercadoLivreInput,catalogLinkObservation,linkAuditReady,saveReleaseLinkProof} from './affiliate-link-guard.js';
import {ensurePriceReview,priceReviewRows} from './erp-price-review.js';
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
 try{await db.prepare('SELECT id,executor,actor FROM browser_manual_checks LIMIT 1').all();
 const schema=await db.prepare("SELECT COUNT(*) n FROM sqlite_master WHERE (type='table' AND name='affiliate_release_links') OR (type='trigger' AND name IN ('browser_manual_current_v1','browser_manual_pending_source_v1','browser_manual_receipt_v1','browser_manual_stale_review_v1','browser_manual_link_update_v1','browser_manual_link_delete_v1','browser_manual_link_insert_v1','browser_manual_verified_link_v2','browser_manual_verified_review_v2'))").first();return schema?.n===10;}
 catch(e){if(missingTable(e,'browser_manual_checks'))return false;throw e;}
}
async function catalog(db){
 const site=await readSite(db),active=site.products.filter(p=>p.visible&&collectorUrl(p.link)&&partnerOf(p.link));
 const proofs=(await db.prepare("SELECT * FROM affiliate_release_links WHERE scope='catalog'").all()).results||[];
 const now=Date.now();
 const products=active.map(p=>{const proof=proofs.find(x=>x.key===p.id&&x.product_id===p.id&&x.link===p.link&&x.verified_at>0&&x.verified_at<=now&&x.verified_at>now-30*86400000&&x.snapshot===JSON.stringify([p.name,p.category,p.description,p.link]));const listing=proof?safeListing(proof.listing):'';return {...p,expectedListing:listing?proof.listing:'',listing,storedProof:proofs.find(x=>x.key===p.id)||null};});
 return {site,products};
}
export async function browserManualList(db,{requireLinkAudit=false}={}){
 if(!await browserManualReady(db))return {ready:false,products:[]};
 const {site,products}=await catalog(db);
 const {results=[]}=await db.prepare(`SELECT c.*,d.outcome_status FROM browser_manual_checks c LEFT JOIN decision_logs d ON d.id=c.id
  WHERE c.id=(SELECT newer.id FROM browser_manual_checks newer WHERE newer.product_id=c.product_id AND newer.affiliate_link=c.affiliate_link ORDER BY newer.checked_at DESC,newer.id DESC LIMIT 1)`).all();
 const decisions=await priceReviewRows(db,site);
 const auditReady=requireLinkAudit?await linkAuditReady(db):false;
 return {ready:true,revision:site.revision,...(requireLinkAudit?{linkAuditReady:auditReady}:{}),products:await Promise.all(products.map(async p=>{
  const last=results.find(x=>x.product_id===p.id&&x.affiliate_link===p.link&&x.listing_id===exactListing(p.listing)?.identity&&x.reference_listing===(p.expectedListing||p.link));
  const decision=last?.outcome_status==='pending'?(decisions.find(x=>x.id===last.id)||(await priceReviewRows(db,site,Date.now(),last.id))[0]):null;
  const original=site.products.find(x=>x.id===p.id);
  return {id:p.id,name:p.name,link:p.link,listing:p.listing,...(requireLinkAudit?{linkObservation:auditReady?await catalogLinkObservation(site,original,p.storedProof):null}:{}),blockedReason:p.listing?'':'Vínculo do anúncio não conferido ou vencido. Confira o link e a variante antes de cotar.',condition:last?.condition||'regular',availability:last?.availability||'available',
   seller:last?.seller||'',variant:last?.variant||'',last:last?{id:last.id,condition:last.condition,reviewable:!!decision?.priceReview?.eligible,reason:decision?.priceReview?.reason||'',at:last.checked_at,status:last.outcome_status||last.availability}:null};
 }))};
}
const result=(status,error,extra={})=>({status,body:{...(error?{error}:{ok:true}),...extra}});
export async function saveBrowserManual(db,input,actor,now=Date.now(),{requireInvariant=false}={}){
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
 if(!p.expectedListing||!p.listing)return result(409,'Vínculo não conferido. Confirme o anúncio antes de registrar.');
 const expected=exactListing(p.listing),actual=exactListing(input.listingUrl);
 if(!expected||!actual||!sameListing(expected,actual))return result(409,'Anúncio ou vendedor não coincide com a referência cadastrada.');
 if(variant&&productIdentity(p.name,p.name,variant))return result(400,'Variante não corresponde ao produto cadastrado.');
 const listing=safeListing(input.listingUrl);
 const prior=await db.prepare('SELECT c.*,d.outcome_status FROM browser_manual_checks c LEFT JOIN decision_logs d ON d.id=c.id WHERE c.request_id=?').bind(input.requestId).first();
 if(prior){
  if(prior.actor!==actor||prior.product_id!==p.id||prior.affiliate_link!==p.link||prior.listing_id!==actual.identity||prior.amount!==amount||prior.condition!==input.condition||prior.availability!==input.availability||prior.seller!==seller||prior.variant!==variant||prior.evidence!==evidence)return result(409,'Registro já utilizado. Atualize a fila.');
  const fresh=prior.outcome_status==='pending'?(await priceReviewRows(db,site,now,prior.id).catch(()=>[]))[0]:null;
  return result(200,null,{duplicate:true,id:prior.id,pending:prior.outcome_status==='pending',state:prior.outcome_status||prior.availability,reviewable:!!fresh?.priceReview?.eligible,reason:fresh?.priceReview?.reason||(prior.outcome_status==='pending'&&!fresh?'Registro recebido; atualize a fila para consultar a decisão.':'')});
 }
 if(requireInvariant)await requireTransactionInvariants(db);
 await ensureErp(db);await ensurePriceReview(db);
 const id=crypto.randomUUID(),meta={executor:browserManualExecutor,listingId:actual.identity,listingUrl:listing,evidenceMethod:'human_confirmation',condition:input.condition,actor,seller,variant,evidence,...(requireInvariant?{productSnapshot:JSON.stringify([p.name,p.category,p.description,p.link]),referenceListing:p.expectedListing,proofVerifiedAt:p.storedProof?.verified_at}:{})};
 const columns=['id','request_id','product_id','affiliate_link','listing_id','listing_url','reference_listing','site_revision','executor','actor','checked_at','availability','condition','amount','seller','variant','evidence'];
 const values=[id,input.requestId,p.id,p.link,actual.identity,listing,p.expectedListing||p.link,site.revision,browserManualExecutor,actor,now,input.availability,input.condition,amount,seller,variant,evidence];
 const insert=db.prepare(`INSERT INTO browser_manual_checks(${columns.join(',')}) VALUES(${columns.map(()=>'?').join(',')})`).bind(...values);
 try{
  const rows=[insert],source=partnerOf(p.link);
  if(amount!==null)rows.push(...priceStatements(db,p,amount,source,'browser-manual',now,undefined,true,id,meta));
  if(requireInvariant){
   // The final assertion runs in the same D1 transaction. A silently ignored
   // INSERT/UPDATE is not a saved quote; missing or mismatched evidence rolls
   // back the observation, source, decision and any task completion together.
   let sql=`NOT EXISTS(SELECT 1 FROM browser_manual_checks WHERE ${columns.map(k=>k+' IS ?').join(' AND ')})
    OR COALESCE((SELECT MAX(revision) FROM site_versions),0)<>?
    OR NOT EXISTS(SELECT 1 FROM affiliate_release_links WHERE scope='catalog' AND key=? AND product_id=? AND link=? AND listing=? AND snapshot=? AND verified_at=? AND verified_at>? AND verified_at<=?)
    OR EXISTS(SELECT 1 FROM erp_price_review_audit WHERE decision_id=?)`;
   const args=[...values,site.revision,p.id,p.id,p.link,p.expectedListing||p.link,JSON.stringify([p.name,p.category,p.description,p.link]),p.storedProof?.verified_at,now-2592000000,now,id];
   if(amount===null){
    sql+=' OR EXISTS(SELECT 1 FROM offer_price_history WHERE observation_id=?) OR EXISTS(SELECT 1 FROM offer_price_sources WHERE observation_id=?) OR EXISTS(SELECT 1 FROM decision_logs WHERE id=?)';
    args.push(id,id,id);
   }else{
    const trust=evaluateStoreTrust(undefined,source);
    const decision=JSON.stringify({amount,source,observation:id,collector:'browser-manual',storeName:trust.storeName,trustLabel:trust.label,...meta});
    sql+=` OR NOT EXISTS(SELECT 1 FROM offer_price_history WHERE observation_id=? AND product_id=? AND affiliate_link=? AND amount=? AND checked_at=?)
     OR NOT EXISTS(SELECT 1 FROM offer_price_sources WHERE observation_id=? AND source=? AND reference_url='' AND note='browser-manual' AND updated_at=?)
     OR NOT EXISTS(SELECT 1 FROM decision_logs WHERE id=? AND agent_name='priceintel' AND department='pricing' AND reference_id=? AND input_summary=? AND decision_json=? AND confidence_score=? AND outcome_status='pending')`;
    args.push(id,p.id,p.link,amount,now,id,source,now,id,p.id,p.link,decision,(trust.score||0)/100);
   }
   rows.push(transactionInvariantStatement(db,{sql,args}));
  }
  await db.batch(rows);
  const fresh=amount!==null?(await priceReviewRows(db,site,now,id).catch(()=>[]))[0]:null;
  return result(200,null,{id,pending:amount!==null,reviewable:!!fresh?.priceReview?.eligible,reason:fresh?.priceReview?.reason||(amount===null?'Tentativa sem preço válido; validade não renovada.':!fresh?'Cotação registrada; atualize a fila para consultar a decisão.':'')});
 }catch(e){
  if(/BROWSER_MANUAL_STALE_OR_DUPLICATE|UNIQUE constraint failed: browser_manual_checks/i.test(String(e)))return result(409,'Já existe esta cotação pendente ou o catálogo mudou. Atualize a fila.');
  throw e;
 }
}

// Explicit human link attestation only, never a quote or approval. No runtime DDL.
export async function verifyBrowserManualLink(db,input,actor,now=Date.now(),{requireAudit=false}={}){
 if(!actorOk(actor))return result(403,'Sessão administrativa necessária.');
 if(!await browserManualReady(db))return result(409,'Migration 004 pendente.');
 if(input?.confirmed!==true||!Number.isSafeInteger(input.revision))return result(400,'Confirme o anúncio e a variante.');
 const site=await readSite(db),p=site.products.find(x=>x.visible&&x.id===input.productId&&x.link===input.link);
 if(!p||site.revision!==input.revision)return result(409,'Produto ou versão mudou.');
 const direct=canonicalMercadoLivreListing(input.listingUrl);
 if(!direct||!exactListing(direct)||!verifiedMercadoLivreInput(p.link,input.listingUrl))return result(400,'Informe o endereço direto exato do anúncio Mercado Livre que abriu pelo seu link.');
 if(requireAudit){
  const saved=await saveReleaseLinkProof(db,{scope:'catalog',productId:p.id,link:p.link,listing:input.listingUrl,
   confirmed:true,observation:input.observation},{now,actor,requireAudit:true,method:'browser_manual'});
  return saved==='saved'?result(200,null,{verified:true}):result(409,saved==='audit_unavailable'?'Migration 010 pendente. Nenhum vínculo alterado.':'A versão do vínculo mudou ou já foi utilizada. Atualize a fila.');
 }
 const signature=JSON.stringify([p.name,p.category,p.description,p.link]);
 const row=await db.prepare("INSERT INTO affiliate_release_links(scope,key,product_id,snapshot,link,listing,verified_at) SELECT 'catalog',?,?,?,?,?,? WHERE COALESCE((SELECT MAX(revision) FROM site_versions),0)=? ON CONFLICT(scope,key) DO UPDATE SET product_id=excluded.product_id,snapshot=excluded.snapshot,link=excluded.link,listing=excluded.listing,verified_at=excluded.verified_at")
 .bind(p.id,p.id,signature,p.link,direct,now,site.revision).run();
 return row.meta.changes===1?result(200,null,{verified:true}):result(409,'Catálogo mudou. Atualize a fila.');
}
