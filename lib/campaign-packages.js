import { PACE_PREVIEW, ensureCampaignPace, paceLevels, WEEK } from './campaign-pace.js';
import { readSite, extractMlbId } from './site.js';
import { ensureErp } from './erp.js';
import { sameProductIds } from './product-identity.js';
import { releaseDestination, compatibleReleaseText } from './affiliate-link-guard.js';
import { releaseClaims } from './release-facts.js';
import { liveDestinations, readLiveReviewChecks, refreshSingleReview, reviewLiveEvidence } from './review-live-gate.js';

export const PACKAGE_PREVIEW=PACE_PREVIEW;
const DAY=86400000, HOUR=3600000, ttl=7*DAY, uploadWindow=2*HOUR, grace=5*60000, cap=100_000_000;
export const packageKinds=['feed','reel','story'];
export const packageId=id=>typeof id==='string'&&/^pkg-[a-f0-9]{32}$/.test(id);
const shaRx=/^[a-f0-9]{64}$/;
const active="('pending_review','approved')";
const json=(x,fallback=null)=>{try{return JSON.parse(x);}catch{return fallback;}};
const enc=new TextEncoder();
const hash=async x=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',enc.encode(JSON.stringify(x)))),b=>b.toString(16).padStart(2,'0')).join('');
const clean=(v,max)=>typeof v==='string'&&v.length<=max&&!/[<>\x00-\x08\x0b-\x1f]/.test(v)?v.trim():'';
export class PackageError extends Error{
 constructor(message,status=409){super(message);this.status=status;}
}
const envText=(env,k)=>typeof env?.[k]==='string'?env[k].trim():'';
export function campaignEnvironmentIssues(env){
 const checks={
  CAMPAIGN_PACKAGES_ENABLED:v=>v==='1',
  SUPABASE_URL:v=>/^https:\/\/[a-z0-9]{20}\.supabase\.co\/?$/.test(v),
  SUPABASE_STORAGE_BUCKET:v=>/^[a-z0-9][a-z0-9-]{0,62}$/.test(v),
  SUPABASE_SECRET_KEY:v=>/^sb_secret_[A-Za-z0-9_-]{12,}$/.test(v),
 };
 const issues=Object.entries(checks).flatMap(([name,ok])=>{
  const v=envText(env,name);
  return ok(v)?[]:[{name,status:v?'invalid':'missing'}];
 });
 if(!env?.TRAFFIC_DB)issues.push({name:'TRAFFIC_DB',status:'missing'});
 return issues;
}
export const packageEnabled=env=>campaignEnvironmentIssues(env).length===0;
export async function ensureCampaignPackages(db){
 await db.batch([
  db.prepare(`CREATE TABLE IF NOT EXISTS campaign_package_uploads(
   id TEXT PRIMARY KEY,local_ref TEXT NOT NULL,product_id TEXT NOT NULL,identity_key TEXT NOT NULL,
   offer_ref TEXT NOT NULL,content_hash TEXT NOT NULL,snapshot TEXT NOT NULL,files TEXT NOT NULL,
   bytes INTEGER NOT NULL,state TEXT NOT NULL CHECK(state IN ('reserved','finalized','expired')),
   created_at INTEGER NOT NULL,expires_at INTEGER NOT NULL,grant_until INTEGER NOT NULL DEFAULT 0,
   cleanup_after INTEGER NOT NULL DEFAULT 0,cleaned_at INTEGER)`),
  db.prepare("CREATE UNIQUE INDEX IF NOT EXISTS campaign_upload_identity ON campaign_package_uploads(identity_key) WHERE state='reserved'"),
  db.prepare(`CREATE TABLE IF NOT EXISTS campaign_packages(
   id TEXT PRIMARY KEY,product_id TEXT NOT NULL,identity_key TEXT NOT NULL,offer_ref TEXT NOT NULL,
   title TEXT NOT NULL,price_snapshot TEXT NOT NULL,trust_badge TEXT NOT NULL,seller_key TEXT NOT NULL,
   ig_caption TEXT NOT NULL,whatsapp_copy TEXT NOT NULL,affiliate_url TEXT NOT NULL,listing_url TEXT NOT NULL,
   storage_paths TEXT NOT NULL,local_ref TEXT NOT NULL,bytes INTEGER NOT NULL,version INTEGER NOT NULL DEFAULT 1,
   status TEXT NOT NULL CHECK(status IN ('pending_review','approved','rejected','published','expired')),
   created_at INTEGER NOT NULL,decided_at INTEGER,published_at INTEGER,expires_at INTEGER NOT NULL,
   receipt_url TEXT UNIQUE,cleanup_after INTEGER NOT NULL,cleaned_at INTEGER)`),
  db.prepare(`CREATE UNIQUE INDEX IF NOT EXISTS campaign_package_identity ON campaign_packages(identity_key) WHERE status IN ${active}`),
  db.prepare('CREATE INDEX IF NOT EXISTS campaign_package_lifecycle ON campaign_packages(status,expires_at,cleanup_after)'),
  db.prepare('CREATE INDEX IF NOT EXISTS campaign_upload_lifecycle ON campaign_package_uploads(state,expires_at,cleanup_after)'),
 ]);
}

const verifiedQuote=(check,link)=>check&&Number.isSafeInteger(check.amount)&&check.amount>0&&check.affiliate===link;
const comparable=(one,two)=>one&&two&&one.productId===two.productId&&one.offerRef===two.offerRef&&
 one.title===two.title&&one.price.amount===two.price.amount&&one.sellerKey===two.sellerKey&&
 one.affiliateUrl===two.affiliateUrl&&one.listingUrl===two.listingUrl;
const failOffer=()=>new PackageError('A oferta, o preço ou o link de afiliado não está mais confirmado. Gere uma nova versão após verificar o anúncio.');
const checkoutAge=6*HOUR;
const marketBlocks=`NOT EXISTS(SELECT 1 FROM marketing_campaigns WHERE target IN (SELECT value FROM json_each(?))
 AND status IN ('planned','active','paused'))`;
const panelBlocks=`NOT EXISTS(SELECT 1 FROM campaign_packages WHERE identity_key=? AND status IN ${active})`;
const capReady=async db=>{
 const planned=await db.prepare("SELECT COUNT(*) AS n FROM marketing_campaigns WHERE status='planned'").first();
 const own=await db.prepare("SELECT COUNT(*) AS n FROM campaign_packages WHERE status='approved'").first();
 return Number(planned?.n||0)+Number(own?.n||0)<3;
};

// Pricing approval in the ERP is not itself an official quote. Match both records to the
// same listing, exact price and seller. Do not infer Shopee live stock from feeds.
export async function eligiblePackageOffers(env,{now=Date.now(),productId='',refresh=false,exclude=false}={}){
 const db=env.TRAFFIC_DB;
 await ensureErp(db);await ensureCampaignPace(db);
 const site=await readSite(db);
 const picks=(site.products||[]).filter(p=>p.visible&&p.link&&(!productId||p.id===productId)).slice(0,100);
 if(!picks.length)return [];
 const {results: approvals}=await db.prepare(`SELECT id,reference_id,input_summary,decision_json,created_at FROM decision_logs
  WHERE department='pricing' AND outcome_status='approved' AND json_valid(decision_json)
   AND reference_id IN (SELECT value FROM json_each(?)) AND created_at>=datetime(?/1000,'unixepoch')
  ORDER BY created_at DESC,id DESC LIMIT 200`).bind(JSON.stringify(picks.map(p=>p.id)),now-checkoutAge).all();
 if(!approvals?.length)return [];
 const cache=await readLiveReviewChecks(db,picks),output=[];let remoteChecks=0;
 for(const p of picks){
  if(output.length>=8)break;
  const approval=approvals.find(a=>a.reference_id===p.id&&a.input_summary===p.link);
  if(!approval)continue;
  const amount=json(approval.decision_json)?.amount;
  if(!Number.isSafeInteger(amount)||amount<1)continue;
  const d=await releaseDestination(db,{productId:p.id,site,now,includeListing:true});
  if(!d||d.partner!=='mercadolivre'||d.url!==p.link)continue;
  const listing=extractMlbId(d.listing);if(!listing)continue;
  const item={id:'package-'+p.id,kind:'organic_editorial',title:'',payload:{productId:p.id,link:p.link,amount}};
  const dest=await liveDestinations(db,[item]);
  const cached=cache.get(JSON.stringify([p.id,p.link,p.name]));
  const recheck=refresh||exclude&&(!cached||cached.checkedAt<=now-5*60000)&&remoteChecks<3;
  if(recheck)remoteChecks++;
  const evidence=recheck?await refreshSingleReview(env,item,site):reviewLiveEvidence(item,site,cache,now,dest);
  const check=evidence?.checks?.[0];
  if(!evidence?.ready||!verifiedQuote(check,p.link)||check.amount!==amount||check.itemId!==listing||!check.seller)continue;
  const aliases=sameProductIds(site.products,p).sort(),identity=aliases[0]||p.id;
  if(exclude&&(!await db.prepare('SELECT 1 WHERE '+marketBlocks+' AND '+panelBlocks).bind(JSON.stringify(aliases),identity).first()))continue;
  // Display a score only if the saved audit refers to the exact listing, not a shortlink or a whole store.
  const audit=await db.prepare('SELECT trust_level,checked_at,store_url FROM store_trust_audits WHERE product_id=?').bind(p.id).first();
  const exactAudit=audit&&extractMlbId(audit.store_url)===listing&&audit.checked_at<=now&&audit.checked_at>now-DAY;
  const levels={alta:'Sinais favoráveis',media:'Sinais moderados',atencao:'Atenção'};
  const state=exactAudit&&Object.hasOwn(levels,audit.trust_level)?audit.trust_level:'pendente';
  const offerRef=await hash([approval.id,p.id,p.name,amount,d.url,d.listing,check.seller]);
  output.push({productId:p.id,offerRef,title:p.name,identityKey:identity,aliases,sellerKey:String(check.seller),
   price:{amount,currency:'BRL',checkedAt:check.checkedAt,source:'official'},trust:{state,label:levels[state]||'Reputação pendente'},
   affiliateUrl:d.url,listingUrl:d.listing});
 }
 return output;
}
const reveal=({productId,offerRef,title,price,trust,affiliateUrl,listingUrl})=>({productId,offerRef,title,price,trust,affiliateUrl,listingUrl});
export async function listPackageOffers(env,deps={}){
 await ensureCampaignPackages(env.TRAFFIC_DB);
 return (await (deps.offers||eligiblePackageOffers)(env,{exclude:true})).map(reveal);
}

function parseFiles(files,id){
 if(!files||Object.keys(files).sort().join(',')!=='feed,reel,story')throw new PackageError('Envie capa, Reel e Story.',400);
 return Object.fromEntries(packageKinds.map(kind=>{
  const f=files[kind],type=f?.type,ext=kind==='feed'?({'image/jpeg':'jpg','image/png':'png'})[type]:type==='video/mp4'?'mp4':'';
  if(!ext||!Number.isSafeInteger(f.size)||f.size<1||f.size>(kind==='feed'?1_000_000:6_000_000)||!shaRx.test(f.sha256||''))
   throw new PackageError('Confira formato, hash e tamanho dos três arquivos.',400);
  return [kind,{size:f.size,sha256:f.sha256,type,path:'packages/'+id+'/'+kind+'.'+ext}];
 }));
}
function checkCopy(item,ig,whatsapp){
 const words=[ig,whatsapp],claims=releaseClaims(words);
 if(words.some(text=>!/(afiliad|comiss[aã]o)/iu.test(text)||!compatibleReleaseText(text,{url:item.affiliateUrl,partner:'mercadolivre'}))||
  claims.unsupported||claims.amounts.some(x=>x!==item.price.amount)||claims.dates.length)
  throw new PackageError('Confira o aviso de afiliação, preço e destino nos dois textos.',400);
}
const rawFields=({price,trust,seller_key:sellerKey,offer_ref:offerRef,product_id:productId,title,affiliate_url:affiliateUrl,listing_url:listingUrl,price_snapshot})=>
 ({productId,offerRef,title,sellerKey,affiliateUrl,listingUrl,price:price||json(price_snapshot),trust});
const ttlHold='A prova ao vivo não coincide mais. Refaça ou atualize o pacote.';
export async function reservePackage(env,body,{storage,now=Date.now(),offers=eligiblePackageOffers}){
 const db=env.TRAFFIC_DB;
 await ensureCampaignPackages(db);await ensureCampaignPace(db);
 const localRef=clean(body?.localRef,100),igCaption=clean(body?.igCaption,2200),whatsappCopy=clean(body?.whatsappCopy,1600);
 const requested=clean(body?.productId,120);
 if(!requested||!/^[A-Za-z0-9_-]{8,100}$/.test(localRef)||!igCaption||!whatsappCopy||!shaRx.test(body?.offerRef||''))
  throw new PackageError('Confira a referência local, a oferta e os textos.',400);
 const provided=parseFiles(body.files,'pending');
 const contentHash=await hash([requested,body.offerRef,localRef,igCaption,whatsappCopy,provided]);
 const previous=await db.prepare('SELECT id,status FROM campaign_packages WHERE product_id=? AND local_ref=? AND offer_ref=? ORDER BY created_at DESC LIMIT 1')
  .bind(requested,localRef,body.offerRef).first();
 if(previous){
  const uploaded=await db.prepare('SELECT content_hash FROM campaign_package_uploads WHERE id=?').bind(previous.id).first();
  if(uploaded?.content_hash!==contentHash)throw new PackageError('O conteúdo mudou. Gere uma nova referência local.');
  return {...previous,uploads:{}};
 }
 const [offer]=await offers(env,{now,productId:requested});
 if(!offer||offer.offerRef!==body.offerRef)throw failOffer();
 checkCopy(offer,igCaption,whatsappCopy);
 const bytes=Object.values(provided).reduce((n,f)=>n+f.size,0);
 const id='pkg-'+crypto.randomUUID().replaceAll('-','');
 const files=parseFiles(body.files,id);
 const snapshot=JSON.stringify({...offer,igCaption,whatsappCopy});
 const storedAliases=JSON.stringify(offer.aliases||[requested]);
 // Active rows and uncollected terminal media count toward quota until deletion is confirmed.
 const inserted=await db.prepare(`INSERT OR IGNORE INTO campaign_package_uploads
  (id,local_ref,product_id,identity_key,offer_ref,content_hash,snapshot,files,bytes,state,created_at,expires_at)
  SELECT ?,?,?,?,?,?,?,?,?,'reserved',?,? WHERE ${marketBlocks} AND ${panelBlocks}
   AND ((SELECT COUNT(*) FROM campaign_packages WHERE status IN ${active})+
        (SELECT COUNT(*) FROM campaign_package_uploads WHERE state='reserved'))<3
   AND ((SELECT COALESCE(SUM(bytes),0) FROM campaign_packages WHERE cleaned_at IS NULL)+
        (SELECT COALESCE(SUM(bytes),0) FROM campaign_package_uploads WHERE cleaned_at IS NULL AND state!='finalized')+?)<=?`)
  .bind(id,localRef,requested,offer.identityKey,offer.offerRef,contentHash,snapshot,JSON.stringify(files),bytes,
   now,now+uploadWindow,storedAliases,offer.identityKey,bytes,cap).run();
 const row=inserted.meta.changes?{id,files:JSON.stringify(files),expires_at:now+uploadWindow}:await db.prepare(
  "SELECT id,files,expires_at,content_hash FROM campaign_package_uploads WHERE identity_key=? AND state='reserved'").bind(offer.identityKey).first();
 if(!row||(row.content_hash&&row.content_hash!==contentHash)||row.expires_at<=now)throw new PackageError('Já há um pacote para esta oferta ou a fila atingiu o limite. Confira a Central.');
 const planned=json(row.files);
 const uploads={};
 // Record the latest possible token expiration before making any signing requests.
 const extended=await db.prepare("UPDATE campaign_package_uploads SET grant_until=MAX(grant_until,?) WHERE id=? AND state='reserved' AND expires_at>?")
  .bind(now+uploadWindow+grace,row.id,now).run();
 if(!extended.meta.changes)throw new PackageError('A reserva foi alterada. Recarregue.');
 for(const kind of packageKinds){
  const f=planned[kind];
  uploads[kind]=row.content_hash&&await storage.verify(f.path,f)?{uploaded:true}:await storage.signUpload(f.path);
 }
 return {id:row.id,expiresAt:row.expires_at,uploads};
}
export async function finalizePackage(env,id,{storage,now=Date.now(),offers=eligiblePackageOffers}){
 if(!packageId(id))throw new PackageError('Reserva inválida.',400);
 const db=env.TRAFFIC_DB;await ensureCampaignPackages(db);
 const prior=await db.prepare('SELECT id,status FROM campaign_packages WHERE id=?').bind(id).first();
 if(prior)return {...prior};
 const row=await db.prepare("SELECT * FROM campaign_package_uploads WHERE id=? AND state='reserved' AND expires_at>?").bind(id,now).first();
 if(!row)throw new PackageError('A reserva venceu ou não existe.');
 const snapshot=json(row.snapshot),files=json(row.files);
 const valid=await Promise.all(packageKinds.map(k=>storage.verify(files[k].path,files[k])));
 if(valid.some(x=>!x))throw new PackageError('Ainda não chegaram os três arquivos íntegros.');
 const [fresh]=await offers(env,{now,productId:row.product_id,refresh:true});
 if(!comparable(snapshot,fresh))throw failOffer();
 const expiry=now+ttl;
 const [saved]=await db.batch([
  db.prepare(`INSERT OR IGNORE INTO campaign_packages
   (id,product_id,identity_key,offer_ref,title,price_snapshot,trust_badge,seller_key,ig_caption,whatsapp_copy,affiliate_url,listing_url,
    storage_paths,local_ref,bytes,status,created_at,expires_at,cleanup_after)
   SELECT id,product_id,identity_key,offer_ref,?,?,?,?,?,?,?,?,files,local_ref,bytes,'pending_review',?,?,MAX(?,grant_until)
   FROM campaign_package_uploads WHERE id=? AND state='reserved' AND expires_at>? AND ${marketBlocks}`)
   .bind(fresh.title,JSON.stringify(fresh.price),JSON.stringify(fresh.trust),fresh.sellerKey,snapshot.igCaption,snapshot.whatsappCopy,
    fresh.affiliateUrl,fresh.listingUrl,now,expiry,expiry,id,now,JSON.stringify(fresh.aliases||[row.product_id])),
  db.prepare("UPDATE campaign_package_uploads SET state='finalized' WHERE id=? AND EXISTS(SELECT 1 FROM campaign_packages WHERE id=?)").bind(id,id),
 ]);
 if(!saved.meta.changes){
  const other=await db.prepare('SELECT id,status FROM campaign_packages WHERE id=?').bind(id).first();
  if(other)return {...other};
  throw new PackageError('A oferta já tem uma campanha ou a reserva expirou.');
 }
 return {id,status:'pending_review'};
}
export async function listCampaignPackages(env,{now=Date.now(),offers=eligiblePackageOffers}={}){
 const db=env.TRAFFIC_DB;await ensureCampaignPackages(db);
 await markPackageExpiry(db,now);
 const {results}=await db.prepare("SELECT * FROM campaign_packages ORDER BY (status='pending_review') DESC,(status='approved') DESC,created_at DESC LIMIT 60").all();
 const openProducts=[...new Set(results.filter(x=>['pending_review','approved'].includes(x.status)).map(x=>x.product_id))];
 const check=(await Promise.all(openProducts.map(productId=>offers(env,{now,productId})))).flat();
 return {enabled:true,items:results.map(r=>{
  const open=['pending_review','approved'].includes(r.status),fresh=check.find(x=>x.productId===r.product_id);
  const ready=open&&comparable(rawFields(r),fresh);
  return {id:r.id,version:r.version,status:r.status,title:r.title,productId:r.product_id,price:ready?fresh.price:json(r.price_snapshot),
   trust:ready?fresh.trust:json(r.trust_badge),igCaption:r.ig_caption,whatsappCopy:r.whatsapp_copy,
   affiliateUrl:r.affiliate_url,listingUrl:r.listing_url,createdAt:r.created_at,expiresAt:r.expires_at,
   mediaReady:open&&r.cleaned_at==null,releaseReady:ready,blockedReason:open&&!ready?ttlHold:undefined,
   publishedAt:r.published_at,receiptUrl:r.receipt_url};
 })};
}
export async function decidePackage(env,id,body,{storage,now=Date.now(),offers=eligiblePackageOffers}={}){
 if(!packageId(id)||!Number.isSafeInteger(body?.version)||!['approve','reject'].includes(body.action))
  throw new PackageError('Decisão ou versão inválida.',400);
 const db=env.TRAFFIC_DB;await ensureCampaignPackages(db);await ensureCampaignPace(db);
 const row=await db.prepare('SELECT * FROM campaign_packages WHERE id=? AND version=? AND expires_at>?').bind(id,body.version,now).first();
 if(!row||!['pending_review','approved'].includes(row.status))throw new PackageError('O pacote mudou ou expirou.');
 if(body.action==='reject'){
  const r=await db.prepare(`UPDATE campaign_packages SET status='rejected',decided_at=?,version=version+1,
   cleanup_after=MAX(?,COALESCE((SELECT grant_until FROM campaign_package_uploads WHERE id=?),0))
   WHERE id=? AND version=? AND status IN ${active} AND expires_at>?`).bind(now,now,id,id,body.version,now).run();
  if(!r.meta.changes)throw new PackageError('O pacote mudou ou expirou.');
  return {id,status:'rejected'};
 }
 if(row.status!=='pending_review'||!await capReady(db))throw new PackageError('A fila de campanhas está no limite.');
 const [fresh]=await offers(env,{now,productId:row.product_id,refresh:true});
 if(!comparable(rawFields(row),fresh))throw failOffer();
 const files=json(row.storage_paths);
 const media=await Promise.all(packageKinds.map(k=>storage.verify(files[k].path,files[k])));
 if(media.some(x=>!x))throw new PackageError('A mídia temporária não está completa. Refaça o pacote.');
 const r=await db.prepare(`UPDATE campaign_packages SET status='approved',decided_at=?,version=version+1
  WHERE id=? AND version=? AND status='pending_review' AND expires_at>? AND ${marketBlocks}
   AND ((SELECT COUNT(*) FROM campaign_packages WHERE status='approved')+
    (SELECT COUNT(*) FROM marketing_campaigns WHERE status='planned'))<3`)
  .bind(now,id,body.version,now,JSON.stringify(fresh.aliases||[row.product_id])).run();
 if(!r.meta.changes)throw new PackageError('A fila mudou. Atualize antes de decidir.');
 return {id,status:'approved'};
}

export async function packageMedia(env,id,kind,{storage,range='',now=Date.now(),release=false,offers=eligiblePackageOffers}={}){
 if(!packageId(id)||!packageKinds.includes(kind)||range&&!/^bytes=(?:[0-9]{1,8}-[0-9]{0,8}|-[0-9]{1,8})$/.test(range))
  throw new PackageError('Prévia inválida.',400);
 const db=env.TRAFFIC_DB;await ensureCampaignPackages(db);
 const row=await db.prepare(`SELECT * FROM campaign_packages WHERE id=? AND status IN ${active} AND expires_at>? AND cleaned_at IS NULL`).bind(id,now).first();
 if(!row)throw new PackageError('A mídia saiu da fila.',404);
 if(release){
  if(row.status!=='approved')throw new PackageError('Aprove esta versão antes de baixar.');
  await ensureCampaignPace(db);
  const pace=await db.prepare('SELECT level FROM campaign_pace WHERE id=1').first();
  const limit=paceLevels[pace?.level]||paceLevels[0];
  const counts=await db.prepare(`SELECT (SELECT COUNT(*) FROM marketing_campaigns WHERE status='active') AS active,
   (SELECT COUNT(*) FROM campaign_pace_launches WHERE at_ms>?) +
   (SELECT COUNT(*) FROM campaign_packages WHERE status='published' AND published_at>?) AS launches`).bind(now-WEEK,now-WEEK).first();
  if(counts.active>=limit.active||counts.launches>=limit.launches)
   throw new PackageError('O ritmo de campanhas está no limite. Aguarde antes de liberar outro material.');
  const [fresh]=await offers(env,{now,productId:row.product_id,refresh:true});
  if(!comparable(rawFields(row),fresh))throw failOffer();
 }
 const media=json(row.storage_paths)?.[kind];
 if(!media)throw new PackageError('A mídia não está disponível.',404);
 return {response:await storage.openRead(media.path,range||undefined),kind,type:media.type};
}

function instagramPermalink(value){
 const u=URL.parse(typeof value==='string'&&value.length<=300?value:'');
 return u?.protocol==='https:'&&!u.port&&!u.username&&!u.password&&['www.instagram.com','instagram.com'].includes(u.hostname)&&
 /^\/(reel|p)\/[A-Za-z0-9_-]{3,40}\/?$/.test(u.pathname)?'https://www.instagram.com'+u.pathname.replace(/\/?$/,'/'):'';
}
export async function confirmPackagePublication(env,id,body,{brandPosts,now=Date.now()}={}){
 const url=instagramPermalink(body?.url);
 if(!packageId(id)||!url||body?.confirmed!==true||!Number.isSafeInteger(body.version))
  throw new PackageError('Informe a URL do post e confirme o fechamento da campanha.',400);
 const db=env.TRAFFIC_DB;await ensureCampaignPackages(db);
 const row=await db.prepare("SELECT * FROM campaign_packages WHERE id=? AND version=? AND status='approved' AND expires_at>?").bind(id,body.version,now).first();
 if(!row)throw new PackageError('A versão aprovada mudou ou expirou.');
 const official=await brandPosts(env,'instagram');
 const normalized=x=>String(x||'').trim().replace(/\r\n/g,'\n').replace(/[\u00a0\u202f]/g,' ');
 const post=official?.status==='ok'&&official.posts?.find(x=>instagramPermalink(x.url)===url&&['REELS','IMAGE','VIDEO','CAROUSEL_ALBUM'].includes(x.type)&&
  normalized(x.caption)===normalized(row.ig_caption)&&Date.parse(x.date)>=row.decided_at&&Date.parse(x.date)<=now);
 if(!post)throw new PackageError('A conta conectada não confirmou esta publicação recente com a legenda aprovada.');
 const r=await db.prepare(`UPDATE OR IGNORE campaign_packages SET status='published',receipt_url=?,published_at=?,version=version+1,
  cleanup_after=MAX(?,COALESCE((SELECT grant_until FROM campaign_package_uploads WHERE id=?),0))
  WHERE id=? AND version=? AND status='approved' AND expires_at>?`).bind(url,Date.parse(post.date),now,id,id,body.version,now).run();
 if(!r.meta.changes)throw new PackageError('A versão mudou ou este post já está associado a outro pacote.');
 return {id,status:'published',url};
}

export async function markPackageExpiry(db,now){
 await db.batch([
  db.prepare(`UPDATE campaign_packages SET status='expired',version=version+1 WHERE status IN ${active} AND expires_at<=?`).bind(now),
  db.prepare("UPDATE campaign_package_uploads SET state='expired',cleanup_after=MAX(expires_at,grant_until) WHERE state='reserved' AND expires_at<=?").bind(now),
 ]);
}
export async function cleanCampaignPackages(env,storage,now=Date.now()){
 const db=env.TRAFFIC_DB;await ensureCampaignPackages(db);await markPackageExpiry(db,now);
 let changed=0;
 for(const [table,field,filter] of [['campaign_packages','storage_paths',"status IN ('published','rejected','expired')"],
  ['campaign_package_uploads','files',"state='expired'"]]){
  const {results}=await db.prepare(`SELECT id,${field} AS files FROM ${table} WHERE ${filter}
   AND cleaned_at IS NULL AND cleanup_after<=? ORDER BY cleanup_after LIMIT 5`).bind(now).all();
  for(const row of results){
   const parsed=json(row.files);
   if(!parsed||!packageKinds.every(k=>parsed[k]?.path?.startsWith('packages/'+row.id+'/')))continue;
   // Lease before network call; a failed deletion becomes eligible again on the next attempt.
   const claim=await db.prepare(`UPDATE ${table} SET cleanup_after=? WHERE id=? AND cleaned_at IS NULL AND cleanup_after<=?`)
    .bind(now+5*60000,row.id,now).run();
   if(!claim.meta.changes)continue;
   if(await storage.remove(packageKinds.map(k=>parsed[k].path)).catch(()=>false)){
    await db.prepare(`UPDATE ${table} SET cleaned_at=? WHERE id=? AND cleaned_at IS NULL`).bind(now,row.id).run();
    changed++;
   }
  }
 }
 return changed;
}
