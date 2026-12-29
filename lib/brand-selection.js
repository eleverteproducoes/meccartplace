import { administrativeReceipt, administrativeReceiptBatch, requireAdministrativeReceipts } from './administrative-receipts.js';
import { shopeeProductUrl, shopeeShortUrl } from './shopee-links.js';
import { extractMlbId } from './site.js';

export const SELECTION_REVIEW='Marca ou produto ainda não liberado em Seleção de marcas e produtos.';
const brands=[
 ['lattafa','Lattafa','https://lattafa.com/','Gabriel e Lívia','Marca piloto. A ficha do fabricante orienta a curadoria; a afiliação depende do anúncio no marketplace.'],
 ['afnan','Afnan','https://br.afnan.com/','Gabriel e Lívia','Segunda marca candidata. Canal afiliado e anúncio ainda precisam ser conferidos.'],
];
const products=[
 ['lattafa-asad','lattafa','Asad tradicional 100 ml','lattafa-asad','https://lattafa.com/product/asad/','Prioridade piloto. Já houve geração manual de link Shopee; isso não confirma o destino atual.'],
 ['lattafa-yara','lattafa','Yara rosa 100 ml','lattafa-yara','https://lattafa.com/product/yara/','Reusar o cadastro existente. Conferir a versão rosa e não misturar variantes.'],
 ['lattafa-khamrah','lattafa','Khamrah tradicional 100 ml','','https://lattafa.com/product/khamrah/','Reserva para pesquisa. O Khamrah Qahwa é outro produto.'],
 ['afnan-9pm','afnan','9 PM EDP 100 ml','','https://br.afnan.com/products/9-pm','Candidato para pesquisa. Sem anúncio afiliado e comissão confirmados.'],
];
const initial=async db=>{
 const present=await db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='catalog_selection_ready'").first();
 if(present)return;
 await db.batch([
  db.prepare(`CREATE TABLE IF NOT EXISTS catalog_brand_selection (
   id TEXT PRIMARY KEY,name TEXT NOT NULL,source TEXT NOT NULL,owner TEXT NOT NULL,note TEXT NOT NULL,
   status TEXT NOT NULL DEFAULT 'candidate',version INTEGER NOT NULL DEFAULT 1,
   channel TEXT NOT NULL DEFAULT '',decided_at INTEGER NOT NULL DEFAULT 0)`),
  db.prepare(`CREATE TABLE IF NOT EXISTS catalog_product_selection (
   id TEXT PRIMARY KEY,brand_id TEXT NOT NULL,name TEXT NOT NULL,catalog_id TEXT NOT NULL,source TEXT NOT NULL,note TEXT NOT NULL,
   status TEXT NOT NULL DEFAULT 'candidate',version INTEGER NOT NULL DEFAULT 1,decided_at INTEGER NOT NULL DEFAULT 0,brand_version INTEGER NOT NULL DEFAULT 0,
   partner TEXT NOT NULL DEFAULT '',seller TEXT NOT NULL DEFAULT '',listing TEXT NOT NULL DEFAULT '',affiliate TEXT NOT NULL DEFAULT '')`),
  db.prepare(`CREATE TABLE IF NOT EXISTS catalog_selection_decisions (
   seq INTEGER PRIMARY KEY AUTOINCREMENT,kind TEXT NOT NULL,item_id TEXT NOT NULL,status TEXT NOT NULL,reviewed_at INTEGER NOT NULL,
   rationale TEXT NOT NULL)`),
  ...brands.map(row=>db.prepare('INSERT OR IGNORE INTO catalog_brand_selection(id,name,source,owner,note) VALUES(?,?,?,?,?)').bind(...row)),
  ...products.map(row=>db.prepare('INSERT OR IGNORE INTO catalog_product_selection(id,brand_id,name,catalog_id,source,note) VALUES(?,?,?,?,?,?)').bind(...row)),
  db.prepare('CREATE TABLE IF NOT EXISTS catalog_selection_ready (id INTEGER PRIMARY KEY)'),
 ]);
};
export const ensureBrandSelection=initial;
const decisionSome=x=>['approved','rejected'].includes(x);
const text=(v,min,max)=>typeof v==='string'&&v.trim().length>=min&&v.trim().length<=max?v.trim():'';
const safeUrl=input=>{
 const v=text(input,8,500),u=URL.parse(v);
 return u?.protocol==='https:'&&!u.username&&!u.password&&!u.port&&!/[\s\\]/u.test(v)?u:null;
};
const mlHost=u=>u&&['mercadolivre.com.br','www.mercadolivre.com.br','produto.mercadolivre.com.br'].includes(u.hostname);
function evidence(body){
 const seller=text(body.seller,3,80),p=safeUrl(body.listing),a=safeUrl(body.affiliate);
 if(!seller||!p||!a||body.variantConfirmed!==true||body.rightsConfirmed!==true||body.accountConfirmed!==true)return null;
 if(body.partner==='shopee'){
  const listing=shopeeProductUrl(p.href),affiliate=shopeeShortUrl(a.href);
  return listing&&affiliate?{seller,listing,affiliate,partner:'shopee'}:null;
 }
 if(body.partner==='mercadolivre'&&mlHost(p)&&extractMlbId(p.pathname)&&(
  a.hostname==='meli.la'&&/^\/[a-z0-9]+$/i.test(a.pathname)&&!a.search&&!a.hash||
  mlHost(a)&&extractMlbId(a.pathname)===extractMlbId(p.pathname)&&['matt_tool','matt_word','ref'].some(k=>a.searchParams.get(k))
 )){
  return {seller,listing:p.origin+p.pathname,affiliate:a.href,partner:'mercadolivre'};
 }
 return null;
}
export async function decideBrandSelection(db,body,now=Date.now(),{actor=null}={}){
 const action=body?.decision,id=body?.id,version=body?.version,kind=body?.kind;
 const note=text(body?.rationale,5,240);
 if(!['brand','product'].includes(kind)||!decisionSome(action)||!note||
  !(typeof id==='string'&&/^[a-z0-9-]{2,50}$/.test(id))||!Number.isSafeInteger(version)||version<1)return 'invalid';
 await initial(db);
 const table=kind==='brand'?'catalog_brand_selection':'catalog_product_selection';
 let current=null,brand=null,next=null,auditEvidence={rationale:note},cas='',casArgs=[];
 if(actor){
  await requireAdministrativeReceipts(db);
  current=await db.prepare(`SELECT * FROM ${table} WHERE id=?`).bind(id).first();
  if(!current||current.version!==version)return 'stale';
  next={...current,status:action,decided_at:now,version:version+1};
  // Match every persisted field, not merely version; include the brand context
  // presented to the operator for product approvals.
  const keys=Object.keys(current);
  cas=' AND '+keys.map(k=>k+' IS ?').join(' AND ');casArgs=keys.map(k=>current[k]??null);
  if(kind==='product'){
   brand=await db.prepare('SELECT * FROM catalog_brand_selection WHERE id=?').bind(current.brand_id).first();
   if(!brand||body.brandVersion!==brand.version)return 'stale';
   const fields=Object.keys(brand);
   cas+=' AND EXISTS(SELECT 1 FROM catalog_brand_selection b WHERE '+fields.map(k=>'b.'+k+' IS ?').join(' AND ')+')';
   casArgs.push(...fields.map(k=>brand[k]??null));
   auditEvidence.brand=brand;
  }
 }
 let select;
 if(action==='approved'&&kind==='brand'){
  if(body.sourceConfirmed!==true||!['shopee','mercadolivre'].includes(body.channel))return 'evidence';
  if(next){next.channel=body.channel;auditEvidence.sourceConfirmed=true;}
  select=db.prepare(`UPDATE ${table} SET status=?,channel=?,version=version+1,decided_at=? WHERE id=? AND version=? AND status<>?${cas}`)
   .bind(action,body.channel,now,id,version,action,...casArgs);
 }else if(action==='approved'){
  const e=evidence(body);
  if(!e)return 'evidence';
  if(next){Object.assign(next,e,{brand_version:brand.version});Object.assign(auditEvidence,{variantConfirmed:true,rightsConfirmed:true,accountConfirmed:true});}
  select=db.prepare(`UPDATE ${table} SET status=?,partner=?,seller=?,listing=?,affiliate=?,version=version+1,decided_at=?,
    brand_version=(SELECT version FROM catalog_brand_selection b WHERE b.id=brand_id)
   WHERE id=? AND version=? AND (status<>? OR brand_version<>(SELECT version FROM catalog_brand_selection b WHERE b.id=brand_id))
   AND EXISTS(SELECT 1 FROM catalog_brand_selection b WHERE b.id=brand_id AND b.status='approved')${cas}`)
   .bind(action,e.partner,e.seller,e.listing,e.affiliate,now,id,version,action,...casArgs);
 }else{
  select=db.prepare(`UPDATE ${table} SET status=?,version=version+1,decided_at=? WHERE id=? AND version=? AND status<>?${cas}`)
   .bind(action,now,id,version,action,...casArgs);
 }
 const receipt=actor?await administrativeReceipt({kind,subjectId:id,baseVersion:version,action,actor,now,before:current,after:next,evidence:auditEvidence}):null;
 const legacyInsert=db.prepare(`INSERT INTO catalog_selection_decisions(kind,item_id,status,reviewed_at,rationale)
  SELECT ?,?,?,?,? WHERE changes()=1`).bind(kind,id,action,now,note);
 const batch=receipt?administrativeReceiptBatch(db,[receipt],{after:[legacyInsert],requireAfterChanges:1}):[legacyInsert];
 const result=await db.batch([select,...batch]);
 return result[0].meta.changes&&(!actor||result[2].meta.changes===1&&result[3].meta.changes===1)?'saved':'stale';
}
export async function selectionData(db){
 await initial(db);
 const records=await db.batch([
  db.prepare('SELECT * FROM catalog_brand_selection ORDER BY rowid'),
  db.prepare(`SELECT p.*,b.status AS brandStatus,b.version AS currentBrandVersion,(p.brand_version=b.version) AS brandVersionMatches FROM catalog_product_selection p
   JOIN catalog_brand_selection b ON b.id=p.brand_id ORDER BY p.rowid`),
  db.prepare('SELECT kind,item_id,status,reviewed_at,rationale FROM catalog_selection_decisions ORDER BY seq DESC LIMIT 24'),
 ]);
 return {brands:records[0].results||[],products:records[1].results||[],decisions:records[2].results||[]};
}
const norm=v=>String(v||'').normalize('NFD').replace(/\p{Diacritic}/gu,'').toLowerCase();
export function selectionKey(product){
 if(!product)return '';
 const n=norm(product.name);
 if(products.some(p=>p[3]&&p[3]===product.id))return product.id;
 if(/\blattafa\b/.test(n)&&/\bkhamrah\b/.test(n)&&!/qahwa|dukhan|\b25\s*ml\b/.test(n))return 'lattafa-khamrah';
 if(/\bafnan\b/.test(n)&&/\b9\s*pm\b/.test(n)&&!/rebel|pour femme|\b25\s*ml\b/.test(n))return 'afnan-9pm';
 return '';
}
export async function selectionHolds(db,products){
 const ids=products.map(p=>[p.id,selectionKey(p)]).filter(([,id])=>id);
 if(!ids.length)return new Map();
 const installed=await db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='catalog_selection_ready'").first();
 if(!installed)return new Map();
 const {results}=await db.prepare(`SELECT p.id,p.status,b.status AS brand_status,(p.brand_version=b.version) AS brand_version_matches FROM catalog_product_selection p
  JOIN catalog_brand_selection b ON b.id=p.brand_id`).all();
 const state=new Map((results||[]).map(r=>[r.id,r]));
 return new Map(ids.filter(([,id])=>state.get(id)?.status!=='approved'||state.get(id)?.brand_status!=='approved'||!state.get(id)?.brand_version_matches));
}
