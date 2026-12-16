import { today } from '../assets/finance-model.js';
import { renewReviewAccess } from './automation.js';
import { scheduledPricesAllowed } from './automatic-price-control.js';
import { creativeFactSegments, releaseClaims } from './release-facts.js';
import { checkReviewListing, previewReviewListing } from './offers.js';
import { ensureAffiliateReleaseLinks } from './affiliate-link-guard.js';
import { reviewCampaignId } from './review-publication-choice.js';
import { extractMlbId, readSite } from './site.js';
import { requiresReview } from './operator-queue.js';
import { recordOfficialCampaignQuote, pruneOfficialCampaignQuotes } from './campaign-offer-history.js';

export const LIVE_REVIEW_TTL=10*60000;
const recentFailed=5*60000;
const money=new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'});
const kinds=new Set(['create_product','update_product','update_image','add_gallery_images','campaign_draft','organic_editorial','social_creative','seo_guide']);
const messages={
  missing:'Ainda não há uma conferência recente com a fonte oficial.',
  expired:'A conferência expirou; é necessário consultar o anúncio novamente.',
  unmapped:'Este link ainda não está ligado a um anúncio exato numa integração de cotação ao vivo.',
  unavailable:'A fonte não confirmou anúncio ativo, variante, vendedor e preço em reais.',
  error:'A fonte de cotação não respondeu ou a autorização não está disponível.',
  changed:'O preço registrado na proposta difere do preço ao vivo. Corrija a proposta antes de revisar.',
  mismatch:'O anúncio, a variante ou o produto mudou desde a proposta.',
  claim:'A proposta contém condição comercial ou texto de produto que a fonte não confirmou.',
};
const list=x=>Array.isArray(x)?x:[];
const norm=s=>String(s??'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
const key=p=>JSON.stringify([p.id,p.link,p.name]);
// A cached check from before a verified binding changed is not evidence for the new listing.
const binding=p=>{
 const exact=previewReviewListing(p);
 return exact?JSON.stringify([exact.itemId,exact.catalogId,exact.sellerId]):'';
};


export function reviewTargets(item,site){
 if(!kinds.has(item.kind))return null;
 const p=item.payload||{};
 if(item.kind==='update_image'&&['banner','featuredImage'].includes(p.target))return null;
 if(item.kind==='create_product'){
  const product=p.product;
  return product?.id&&product?.link&&product?.name?[product]:[];
 }
 if(item.kind==='seo_guide'){
  const ids=Array.isArray(p.products)?p.products.map(x=>x?.id||x?.productId).filter(Boolean):[];
  if(!ids.length||ids.length>8||!site)return [];
  return ids.map(id=>site.products.find(x=>x.id===id)).filter(Boolean).length===ids.length
   ?ids.map(id=>site.products.find(x=>x.id===id)):[];
 }
 const product=site?.products.find(x=>x.id===p.productId);
 if(!product||!product.link||!product.name)return [];
 return [product];
}

export async function readLiveReviewChecks(db,targets){
 if(!targets.length)return new Map();
 try{
  const {results}=await db.prepare('SELECT * FROM review_live_checks WHERE product_key IN (SELECT value FROM json_each(?))')
   .bind(JSON.stringify([...new Set(targets.map(key))])).all();
  return new Map(results.map(r=>[r.product_key,{...JSON.parse(r.evidence),checkedAt:r.checked_at}]));
 }catch{return new Map();}
}

function claims(item,checks){
 const p=item.payload||{};
 const first=checks[0];
 if(item.kind==='campaign_draft'&&(p.amount!==first.amount||p.day!==today(new Date(first.checkedAt))))return 'changed';
 if(Object.hasOwn(p,'amount')&&p.amount!==first.amount)return 'changed';
 const commercial=releaseClaims(item.title,creativeFactSegments({...p,scenes:list(p.scenes),videoPlan:{...p.videoPlan,scenes:list(p.videoPlan?.scenes)}}),p.summary,p.description,p.facts,p.fits,p.caution,
  p.price,p.product?.price,p.product?.description,
  String(p.bodyHtml||'').replace(/<[^>]*>/g,' '),
  (Array.isArray(p.faq)?p.faq:[]).flatMap(x=>[x?.q,x?.a]),
 );
 if(commercial.unsupported)return 'claim';
 if(commercial.amounts.length&&(checks.length>1||commercial.amounts.some(n=>n!==first.amount)||
    commercial.dates.some(d=>d!==today(new Date(first.checkedAt)))))return 'changed';
 if(['create_product','update_product'].includes(item.kind)){
  const change=p.changes||p.product||{};
  if(change.price||change.name&&norm(change.name)!==norm(first.title)||
    change.description&&norm(change.description)!==norm(first.description))return 'claim';
 }
 return '';
}

export async function liveDestinations(db,items,{readOnly=false}={}){
 const campaignPairs=await Promise.all(items.map(async item=>[item.id,await reviewCampaignId({
  ...item,payload_json:item.payload_json||JSON.stringify(item.payload||{}),
 })]));
 const ids=campaignPairs.map(([,id])=>id).filter(Boolean);
 const query=()=>db.batch([
  db.prepare('SELECT campaign_id FROM shopee_link_jobs WHERE campaign_id IN (SELECT value FROM json_each(?))').bind(JSON.stringify(ids)),
  db.prepare("SELECT product_id,link,listing FROM affiliate_release_links WHERE scope='catalog'"),
 ]);
 let results;
 if(!readOnly){await ensureAffiliateReleaseLinks(db);results=await query();}
 else try{results=await query();}
 catch(error){
  // Bootstrap only when a fresh Preview does not have these two tables yet.
  // Other errors must not silently drop Shopee/link evidence.
  if(!/no such table:\s*(?:shopee_link_jobs|affiliate_release_links)\b/i.test(String(error)))throw error;
  await ensureAffiliateReleaseLinks(db);results=await query();
 }
 const [jobs,proof]=results;
 return {shopee:new Set(campaignPairs.filter(([,id])=>jobs.results.some(x=>x.campaign_id===id)).map(([id])=>id)),
  catalog:new Map(proof.results.map(x=>[x.product_id,x]))};
}

export function reviewLiveEvidence(item,site,map,now=Date.now(),destinations){
 const targets=reviewTargets(item,site);
 if(targets===null)return null;
 const verdict=(state,checks=[])=>({ready:state==='verified',state,reason:messages[state]||'',checks,
   handle:state==='verified'?JSON.stringify(checks.map(c=>[c.itemId,c.catalogId,c.seller,c.amount,c.title,c.productId,c.affiliate])):''});
 const p=item.payload||{};
 if(!targets.length)return verdict('mismatch');
 if(destinations?.shopee.has(item.id))return verdict('unmapped');
 const product=targets[0];
 if(['link','sourceLink'].some(k=>p[k]&&p[k]!==product.link)||
   item.kind==='social_creative'&&p.name&&norm(p.name)!==norm(product.name))return verdict('mismatch');
 const checks=[];
 for(const p of targets){
  const row=map.get(key(p));
  if(!row||(binding(p)&&row.binding!==binding(p)))return verdict('missing');
  if(row.checkedAt>now||row.checkedAt<=now-LIVE_REVIEW_TTL)return verdict('expired');
  if(row.state!=='verified')return verdict(row.state);
  const registered=destinations?.catalog.get(p.id);
  if(registered?.link===p.link&&extractMlbId(registered.listing)!==row.itemId)return verdict('mismatch');
  checks.push(row);
 }
 const failed=claims(item,checks);
 const presented=checks.map(({checkedAt,listing,title,amount,itemId,catalogId,seller,productId,affiliate})=>({
  checkedAt,listing,title,amount,price:money.format(amount/100),itemId,catalogId,seller,productId,affiliate,
 }));
 return verdict(failed||'verified',presented);
}

async function refresh(env,product,descriptions=false){
 const db=env.TRAFFIC_DB,k=key(product),started=Date.now();
 let entry;try{entry=await checkReviewListing(env,product,{descriptions});}catch{entry={state:'error'};}
 entry={...entry,productId:product.id,affiliate:product.link,binding:binding(product)};
 await db.prepare(`CREATE TABLE IF NOT EXISTS review_live_checks (
   product_key TEXT PRIMARY KEY, checked_at INTEGER NOT NULL, evidence TEXT NOT NULL
 )`).run();
 await db.prepare(`INSERT INTO review_live_checks VALUES (?,?,?) ON CONFLICT(product_key) DO UPDATE
  SET checked_at=excluded.checked_at,evidence=excluded.evidence WHERE checked_at<=excluded.checked_at`)
  .bind(k,started,JSON.stringify(entry)).run();
 // A history-storage failure cannot invalidate an existing live quote.
 await recordOfficialCampaignQuote(env,entry,started).catch(()=>{});
 return [k,{...entry,checkedAt:started}];
}

export async function refreshSingleReview(env,item,site){
 const targets=reviewTargets(item,site);
 if(targets===null)return null;
 const before=await liveDestinations(env.TRAFFIC_DB,[item]);
 const map=before.shopee.has(item.id)?new Map():new Map(await Promise.all(targets.map(p=>refresh(env,p,['update_product','create_product'].includes(item.kind)))));
 return reviewLiveEvidence(item,site,map,Date.now(),await liveDestinations(env.TRAFFIC_DB,[item]));
}

export async function tickLiveReviews(env){
 if(!await scheduledPricesAllowed(env))return {paused:true};
 const db=env.TRAFFIC_DB;
 const site=await readSite(db);
 const {results}=await db.prepare(`SELECT id,kind,title,payload_json FROM ai_proposals
  WHERE ${requiresReview} OR (status='awaiting_review' AND kind='update_product') ORDER BY created_at DESC LIMIT 100`).all();
 const prioritized=new Map();
 const destinations=await liveDestinations(db,results);
 for(const row of results){
  let payload;try{payload=JSON.parse(row.payload_json);}catch{continue}
  if(destinations.shopee.has(row.id))continue;
  for(const p of reviewTargets({...row,payload},site)||[]){
   const k=key(p);
   prioritized.set(k,{p,description:['update_product','create_product'].includes(row.kind)||Boolean(prioritized.get(k)?.description)});
  }
 }
 const previous=await readLiveReviewChecks(db,[...prioritized.values()].map(x=>x.p));
 const now=Date.now();
 const due=[...prioritized.entries()].filter(([k,{p}])=>{
  const row=previous.get(k);
  const max=row?.state==='verified'?4*60000:row?.state==='unmapped'?30*60000:recentFailed;
  return !row||(binding(p)&&row.binding!==binding(p))||row.checkedAt<=now-max;
 }).sort(([a],[b])=>(previous.get(a)?.checkedAt||0)-(previous.get(b)?.checkedAt||0)).slice(0,4);
 if(due.length)await renewReviewAccess(env).catch(()=>{});
 await Promise.allSettled(due.map(([,x])=>refresh(env,x.p,x.description)));
 if(now%3600000<5*60000)
  await db.prepare("DELETE FROM review_live_checks WHERE checked_at<?").bind(now-7*86400000).run().catch(()=>{});
 if((now-3*3600000)%86400000<5*60000)await pruneOfficialCampaignQuotes(env,now).catch(()=>{});
}
