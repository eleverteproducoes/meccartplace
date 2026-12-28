import { mayaArtStillValid } from './maya-learning.js';
import { selectionHolds } from './brand-selection.js';
import { creativeFactSegments, releaseFacts } from './release-facts.js';
import { campaignCreativeReviewPermits, campaignReviewPermits } from './review-publication-choice.js';
import { campaignId, campaignLink } from '../assets/marketing-model.js';
import { readSite, extractMlbId } from './site.js';
import { ensureMarketing } from './marketing.js';
import { ensureShopeeLinks, shopeeListingMatchesProduct, shopeeProductUrl, shopeeShortUrl, SHOPEE_PREVIEW } from './shopee-links.js';

export const LINK_GUARD_PREVIEW=SHOPEE_PREVIEW;
export const LINK_GATE_ERROR='Confira o link de afiliado e o anúncio exato em Marketing → Links de afiliado antes de liberar.';
const ttl=30*86400000;
const signature=p=>JSON.stringify([p.name,p.category,p.description,p.link]);
const productKey=id=>typeof id==='string'&&/^[a-z0-9][a-z0-9_-]{0,79}$/.test(id);
const mlHosts=['mercadolivre.com.br','www.mercadolivre.com.br','produto.mercadolivre.com.br'];
function mlUrl(value,{allowFragment=false}={}){
 if(typeof value!=='string'||value.length>1000||/[\s\\]/u.test(value))return null;
 const u=URL.parse(value);
 if(!u||u.protocol!=='https:'||u.username||u.password||u.port||(!allowFragment&&u.hash))return null;
 return u;
}
function mlProductId(url){
 return mlHosts.includes(url?.hostname)&&!/^\/(?:social|afiliados|sec|redir|jms)(?:\/|$)/i.test(url.pathname)?extractMlbId(url.pathname):'';
}
const marketItem=/^MLB-?(\d{6,14})$/i;
export function canonicalMercadoLivreListing(value){
 const url=mlUrl(value,{allowFragment:true});
 if(!url||!mlHosts.includes(url.hostname))return '';
 const path=url.pathname;
 const bits=[...url.searchParams.getAll('wid'),...new URLSearchParams(url.hash.slice(1)).getAll('wid')];
 const sellerIds=bits.map(v=>v.match(marketItem)?.[1]||'');
 if(sellerIds.includes('')||new Set(sellerIds).size>1)return '';
 const direct=path.match(/^\/MLB-?(\d{6,14})(?:-[^/]+)?\/?$/i);
 if(direct){
  if(sellerIds.length&&sellerIds[0]!==direct[1])return '';
  return 'https://produto.mercadolivre.com.br/MLB-'+direct[1];
 }
 const userProduct=/^\/[^/]+\/up\/MLBU\d{6,14}\/?$/i.test(path);
 const catalogProduct=/^\/(?:[^/]+\/)?p\/MLB\d{6,14}\/?$/i.test(path);
 if((userProduct||catalogProduct)&&sellerIds.length)return 'https://produto.mercadolivre.com.br/MLB-'+sellerIds[0];
 if(userProduct||url.hash)return '';
 // Preserve previously supported direct/catalog paths without misidentifying a campaign/query ID as a seller listing.
 return mlProductId(url)?url.origin+url.pathname:'';
}
const mlAffiliate=value=>{
 const u=mlUrl(value);
 return Boolean(u&&(u.hostname==='meli.la'?/^\/[a-z0-9]+\/?$/i.test(u.pathname)&&!u.search:
  mlProductId(u)&&['matt_tool','matt_word','ref'].some(k=>u.searchParams.get(k))));
};
export function verifiedMercadoLivreInput(affiliate,listing){
 const a=mlUrl(affiliate),listingId=mlProductId(mlUrl(canonicalMercadoLivreListing(listing)));
 if(!a||!listingId)return false;
 if(a.hostname==='meli.la')return /^\/[a-z0-9]+\/?$/i.test(a.pathname)&&!a.search;
 return mlProductId(a)===listingId&&['matt_tool','matt_word','ref'].some(k=>a.searchParams.has(k)&&a.searchParams.get(k));
}
async function ensure(db){
 await ensureShopeeLinks(db);
 await db.prepare(`CREATE TABLE IF NOT EXISTS affiliate_release_links (
  scope TEXT NOT NULL,key TEXT NOT NULL,product_id TEXT NOT NULL,snapshot TEXT NOT NULL,
  link TEXT NOT NULL,listing TEXT NOT NULL,verified_at INTEGER NOT NULL,PRIMARY KEY(scope,key)
 )`).run();
}
const validAt=(row,product,now)=>Boolean(row&&row.product_id===product.id&&row.snapshot===signature(product)&&
  row.verified_at<=now&&row.verified_at>now-ttl);
// Display metadata only. Release decisions continue to use validAt and the exact link checks.
const proofDates=(row,product,now,link,listing)=>row&&row.product_id===product.id&&row.snapshot===signature(product)&&
 row.link===link&&row.listing===listing&&Number.isSafeInteger(row.verified_at)&&row.verified_at>0&&row.verified_at<=now
 ?{verifiedAt:row.verified_at,expiresAt:row.verified_at+ttl}:{verifiedAt:null,expiresAt:null};
const finishedJob=job=>job&&['manual','generated'].includes(job.state)&&shopeeProductUrl(job.origin_url)===job.origin_url&&shopeeShortUrl(job.short_url)===job.short_url;
const proof=(db,scope,key)=>db.prepare('SELECT * FROM affiliate_release_links WHERE scope=? AND key=?').bind(scope,key).first();
const jobFor=(db,id)=>db.prepare('SELECT * FROM shopee_link_jobs WHERE campaign_id=?').bind(id).first();
const productFor=(site,id)=>site.products.find(p=>p.visible&&p.id===id);
const queryCampaign=(db,id)=>db.prepare("SELECT * FROM marketing_campaigns WHERE id=? AND status IN ('planned','active')").bind(id).first();

export async function confirmReleaseLink(db,input,options){
 return (await saveReleaseLinkProof(db,input,options))==='saved';
}
export async function saveReleaseLinkProof(db,input,{now=Date.now()}={}){
 if(input?.confirmed!==true)return 'attestation';
 if(!productKey(input.productId)||!['catalog','shopee'].includes(input.scope))return 'select';
 const site=await readSite(db),product=productFor(site,input.productId);
 if(!product)return 'missing_product';
 await ensure(db);
 let key=product.id, listing='', link='';
 if(input.scope==='shopee'){
  if(!campaignId(input.campaignId))return 'select';
  await ensureMarketing(db);
  const [campaign,job]=await Promise.all([queryCampaign(db,input.campaignId),jobFor(db,input.campaignId)]);
  if(campaign?.target!==product.id)return 'campaign_changed';
  if(job&&!shopeeListingMatchesProduct(product.id,job.origin_url))return 'wrong_product';
  if(!finishedJob(job))return 'shopee_pending';
  if(job.product_id!==product.id||input.link!==job.short_url)return 'link_changed';
  if(shopeeProductUrl(input.listing)!==job.origin_url)return 'listing_changed';
  key=campaign.id;link=job.short_url;listing=job.origin_url;
 }else{
  if(input.link!==product.link)return 'link_changed';
  if(shopeeProductUrl(input.listing))return 'wrong_partner';
  if(!verifiedMercadoLivreInput(input.link,input.listing))return 'catalog_listing';
  link=product.link;listing=canonicalMercadoLivreListing(input.listing);
 }
 await db.prepare(`INSERT INTO affiliate_release_links(scope,key,product_id,snapshot,link,listing,verified_at)
 VALUES(?,?,?,?,?,?,?) ON CONFLICT(scope,key) DO UPDATE SET product_id=excluded.product_id,snapshot=excluded.snapshot,
 link=excluded.link,listing=excluded.listing,verified_at=excluded.verified_at`)
 .bind(input.scope,key,product.id,signature(product),link,listing,now).run();
 return 'saved';
}

// The Marketing flow and the publication guard share this decision.
export function releaseLinkDecision(product,job,p,now=Date.now()){
 if(!product?.visible)return {reason:'missing_product'};
 if(job){
  if(job.product_id!==product.id||(job.origin_url&&!shopeeListingMatchesProduct(product.id,job.origin_url)))return {reason:'shopee_wrong_product'};
  if(!finishedJob(job))return {reason:job.state==='needs_review'?'shopee_uncertain':'shopee_waiting'};
  if(validAt(p,product,now)&&p.link===job.short_url&&p.listing===job.origin_url)return {url:p.link,partner:'shopee'};
  return {reason:'shopee_unchecked'};
 }
 if(validAt(p,product,now)&&p.link===product.link&&verifiedMercadoLivreInput(p.link,p.listing))
  return {url:p.link,partner:'mercadolivre'};
 return {reason:'catalog_unchecked'};
}
export async function releaseDestination(db,{productId,id='',site,now=Date.now(),includeListing=false}){
 site??=await readSite(db);
 const product=productFor(site,productId);
 if(!product||(await selectionHolds(db,[product])).has(product.id))return null;
 await ensure(db);
 const job=id?await jobFor(db,id):null;
 const p=await proof(db,job?'shopee':'catalog',job?id:product.id);
 const result=releaseLinkDecision(product,job,p,now);
 return result.url?(includeListing?{...result,listing:p.listing}:result):null;
}
export const ensureAffiliateReleaseLinks=ensure;
export function compatibleReleaseText(text,destination){
 const value=String(text||'');
 const urls=value.match(/(?:https?:\/\/|www\.)[^\s<>()]+/gi)||[];
 if(urls.some(url=>url!==destination.url))return false;
 return destination.partner==='shopee'?!/mercado\s*livre|meli\.la/i.test(value):
  destination.partner==='mercadolivre'?!/shopee|shope\.ee/i.test(value):true;
}
export async function guardedCampaign(db,origin,id){
 if(!campaignId(id))return null;
 await ensureMarketing(db);
 const c=await queryCampaign(db,id);
 if(!c)return null;
 if(c.target==='catalog'){
  const ok=compatibleReleaseText(c.caption,{url:'',partner:'catalog'})&&
   (origin!==LINK_GUARD_PREVIEW||(await releaseFacts(db,{productId:'catalog',segments:[c.name,c.caption]})).ok);
  return ok?{...c,url:campaignLink(origin,c)}:null;
 }
 if(!await campaignReviewPermits(db,c.id,c.target,c.caption))return null;
 const destination=await releaseDestination(db,{productId:c.target,id});
 if(!destination||!compatibleReleaseText(c.caption,destination))return null;
 if(origin===LINK_GUARD_PREVIEW&&!(await releaseFacts(db,{productId:c.target,destination:destination.url,segments:[c.name,c.caption]})).ok)return null;
 return {...c,url:destination.url};
}
export async function guardedCreative(db,row){
 if(!row?.product_id||!row.reelScript?.affiliateLink)return null;
 if(row.campaign_id){
  await ensureMarketing(db);
  const campaign=await queryCampaign(db,row.campaign_id);
  if(campaign?.target!==row.product_id||!await campaignReviewPermits(db,campaign.id,row.product_id,campaign.caption))return null;
  if(!await campaignCreativeReviewPermits(db,campaign.id,row.product_id))return null;
 }
 const d=await releaseDestination(db,{productId:row.product_id,id:row.campaign_id,includeListing:true});
 // Never swap a price- or photo-bearing creative to a different merchant.
 if(!d||row.reelScript.affiliateLink!==d.url||!compatibleReleaseText(row.caption,d))return null;
 if(row.reelScript.mayaArt?.kind==='photo'){
  const site=await readSite(db);
  const product=site.products.find(x=>x.visible&&x.id===row.product_id);
  if(!await mayaArtStillValid(db,product,row.reelScript.mayaArt,{listing:d.listing}))return null;
 }
 const facts=await releaseFacts(db,{productId:row.product_id,destination:d.url,segments:creativeFactSegments(row)});
 return facts.ok?d:null;
}

export async function releaseSettings(db,now=Date.now()){
 const site=await readSite(db);await ensure(db);await ensureMarketing(db);
 const [proofs,jobs]=await db.batch([
  db.prepare('SELECT * FROM affiliate_release_links'),
  db.prepare(`SELECT j.*,c.name FROM shopee_link_jobs j JOIN marketing_campaigns c
   ON c.id=j.campaign_id AND c.target=j.product_id WHERE c.status IN ('planned','active')
   AND j.state IN ('generated','manual') ORDER BY j.created_at DESC LIMIT 200`),
 ]);
 const map=new Map((proofs.results||[]).map(p=>[p.scope+'|'+p.key,p]));
 const products=site.products.filter(p=>p.visible&&mlAffiliate(p.link)).map(p=>{
  const row=map.get('catalog|'+p.id);
  return {id:p.id,name:p.name,link:p.link,listing:row?.listing||'',confirmed:validAt(row,p,now)&&row.link===p.link&&verifiedMercadoLivreInput(row.link,row.listing),
   ...proofDates(row,p,now,p.link,row?.listing)};
 });
 const shopee=(jobs.results||[]).filter(j=>finishedJob(j)&&productFor(site,j.product_id)).map(j=>{
  const p=map.get('shopee|'+j.campaign_id),product=productFor(site,j.product_id);
  return {id:j.campaign_id,productId:j.product_id,name:j.name,link:j.short_url,listing:j.origin_url,
   blocked:!shopeeListingMatchesProduct(j.product_id,j.origin_url),
   confirmed:shopeeListingMatchesProduct(j.product_id,j.origin_url)&&validAt(p,product,now)&&p.link===j.short_url&&p.listing===j.origin_url,
   ...proofDates(p,product,now,j.short_url,j.origin_url)};
 });
 return {products,shopee};
}
