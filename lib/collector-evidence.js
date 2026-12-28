// Shared conservative checks for the local Node collector and Pages API.
// Do not treat a collection as a human approval or as an official API quote.
import { MAX_CENTS } from '../assets/finance-model.js';
const hosts={
 mercadolivre:new Set(['meli.la','mercadolivre.com.br','www.mercadolivre.com.br','produto.mercadolivre.com.br']),
 magalu:new Set(['magazineluiza.com.br','www.magazineluiza.com.br','magazinevoce.com.br','www.magazinevoce.com.br','divulgador.magalu.com','magalu.com','www.magalu.com']),
};
export const collectorExecutors=new Set(['windows','termux','other']);
export const collectorErrors=new Set(['unsupported','redirect_invalid','http_error','too_large','network_error','listing_unconfirmed','listing_changed','product_mismatch','variant_unconfirmed','ambiguous_offer','unavailable','price_not_found','invalid_evidence','invalid_item','save_failed']);
export function collectorUrl(value){
 try{
  if(typeof value!=='string'||value.length>1200||/[\s\\]/u.test(value))return null;
  const url=new URL(value);
  if(url.protocol!=='https:'||url.username||url.password||url.port)return null;
  const partner=Object.keys(hosts).find(p=>hosts[p].has(url.hostname));
  return partner?{url,partner}:null;
 }catch{return null;}
}
const mlId=value=>String(value||'').match(/^MLB-?(\d{6,14})$/i)?.[1]||'';
export function listingIdentity(value){
 const entry=collectorUrl(value);if(!entry)return null;
 const {url,partner}=entry,path=url.pathname;
 if(partner==='mercadolivre'){
  if(url.hostname==='meli.la'||/^\/(social|afiliados|sec|redir|jms)(?:\/|$)/i.test(path))return null;
  const item=path.match(/^\/MLB-?(\d{6,14})(?:-[^/]+)?\/?$/i)?.[1]||'';
  const catalog=path.match(/\/p\/(MLB\d{6,14})\/?$/i)?.[1]?.toUpperCase()||'';
  const user=path.match(/\/up\/(MLBU\d{6,14})\/?$/i)?.[1]?.toUpperCase()||'';
  const fragments=new URLSearchParams(url.hash.slice(1));
  const sellerIds=[...url.searchParams.getAll('wid'),...fragments.getAll('wid')].map(mlId);
  for(const raw of [...url.searchParams.getAll('pdp_filters'),...fragments.getAll('pdp_filters')]){
   for(const m of raw.matchAll(/(?:^|[|,])item_id:(MLB-?\d{6,14})(?=$|[|,])/gi))sellerIds.push(mlId(m[1]));
  }
  if(sellerIds.includes('')||new Set([item,...sellerIds].filter(Boolean)).size>1)return null;
  if(!item&&!catalog&&!user)return null;
  const seller=item||sellerIds[0]||'';
  return {partner,seller,product:catalog||user,identity:seller?'MLB-'+seller:catalog||user};
 }
 const sku=path.match(/\/p\/([a-z0-9]{4,30})(?:\/|$)/i)?.[1]?.toLowerCase();
 return sku?{partner,seller:'',product:sku,identity:sku}:null;
}
export function sameListing(expected,actual){
 const a=typeof expected==='string'?listingIdentity(expected):expected;
 const b=typeof actual==='string'?listingIdentity(actual):actual;
 if(!a||!b||a.partner!==b.partner)return false;
 if(a.seller)return a.seller===b.seller&&(!a.product||!b.product||a.product===b.product);
 return !!a.product&&a.product===b.product;
}
const normalize=value=>String(value||'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase()
 .replace(/\b(?:white|branca)\b/g,'branco').replace(/\b(?:black|preta)\b/g,'preto')
 .replace(/usb[\s-]*c\b/g,'usbc').replace(/(\d)[.,](\d{3})\b/g,'$1$2')
 .replace(/(\d)\s*(ml|gb|tb|w|v)\b/g,'$1$2').replace(/(\d)\s*btus?\b/g,'$1 btu')
 .replace(/[^a-z0-9]+/g,' ').trim();
const stop=new Set('a o os as de do da dos das e com para em un unidade produto original adaptador carregador fone fones ouvido fonte bluetooth wireless sem fio ar condicionado split'.split(' '));
const colors=new Set(['preto','branco','azul','rosa','verde','vermelho','cinza','grafite','prata','dourado','bege']);
export function productIdentity(expectedName,title,color=''){
 const expected=normalize(expectedName),observed=normalize(title+' '+color);
 if(!expected||!observed)return 'product_mismatch';
 const actual=new Set(observed.split(' ')),tokens=expected.split(' ');
 const requiredColors=tokens.filter(t=>colors.has(t));
 if(requiredColors.length){
  const colorTokens=normalize(color).split(' ').filter(t=>colors.has(t));
  const declared=colorTokens.length?colorTokens:[...actual].filter(t=>colors.has(t));
  if(requiredColors.some(t=>!declared.includes(t))||declared.some(t=>!requiredColors.includes(t)))return 'variant_unconfirmed';
 }
 const requiredVolt=tokens.filter(t=>/^(?:110v|127v|220v|bivolt)$/.test(t));
 if(requiredVolt.length&&[...actual].some(t=>/^(?:110v|127v|220v|bivolt)$/.test(t)&&!requiredVolt.includes(t)))return 'variant_unconfirmed';
 const terms=tokens.filter(t=>!stop.has(t)&&!colors.has(t));
 if(terms.length<2||terms.some(t=>!actual.has(t)))return 'product_mismatch';
 return '';
}
export function cleanAudit(a,partner){
 if(!a||typeof a!=='object'||Array.isArray(a)||a.partner!==partner)return null;
 const out={partner};
 if(typeof a.storeName==='string'&&a.storeName.trim()&&a.storeName.length<=100&&!/[<>\x00-\x1f]/.test(a.storeName))out.storeName=a.storeName.trim();
 for(const k of ['inStock','isOfficial','soldByMagalu','deliveredByMagalu'])if(typeof a[k]==='boolean')out[k]=a[k];
 if(typeof a.medal==='string'&&/^(?:mercado[líi]+der\s*)?(?:platinum|gold)$/i.test(a.medal))out.medal=a.medal;
 if(Number.isInteger(a.thermometer)&&a.thermometer>=1&&a.thermometer<=5)out.thermometer=a.thermometer;
 if(typeof a.rating==='number'&&Number.isFinite(a.rating)&&a.rating>=0&&a.rating<=5)out.rating=a.rating;
 return out;
}
export function validateCollectorEvidence(product,item){
 const entry=collectorUrl(product.link),e=item?.evidence;
 if(!entry||!e||e.method!=='jsonld_offer'||typeof e.title!=='string'||e.title.length>240||typeof e.color!=='string'||e.color.length>80)return 'invalid_evidence';
 const final=listingIdentity(e.listingUrl);
 if(!final||final.partner!==entry.partner||final.identity!==e.listingId)return 'listing_unconfirmed';
 const expected=product.expectedListing|| (listingIdentity(product.link)?product.link:'');
 if(expected&&!sameListing(expected,final))return 'listing_changed';
 const mismatch=productIdentity(product.name,e.title,e.color);
 if(mismatch)return mismatch;
 if(!Number.isSafeInteger(item.amount)||item.amount<1||item.amount>MAX_CENTS)return 'invalid_item';
 if(cleanAudit(item.storeAudit,entry.partner)?.inStock!==true)return 'invalid_evidence';
 return '';
}

function structuredProducts(html){
 const list=[];
 for(const match of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)){
  if(!/\btype\s*=\s*["']application\/ld\+json["']/i.test(match[1]))continue;
  try{
   const raw=JSON.parse(match[2]),nodes=(Array.isArray(raw)?raw:[raw]).flatMap(n=>Array.isArray(n?.['@graph'])?n['@graph']:[n]);
   for(const item of nodes)if([item?.['@type']].flat().includes('Product'))list.push(item);
  }catch{}
 }
 return list;
}
const priceCents=raw=>{
 const v=String(raw??'');if(!/^\d{1,7}(?:\.\d{1,2})?$/.test(v))return 0;
 const [a,b='']=v.split('.'),n=Number(a)*100+Number(b.padEnd(2,'0'));
 return Number.isSafeInteger(n)&&n>0&&n<=MAX_CENTS?n:0;
};
const error=code=>({error:code});
function auditFrom(offer,partner){
 const seller=offer.seller,org=seller&&typeof seller==='object'&&!Array.isArray(seller)?seller:{};
 const fields={partner,inStock:true,storeName:typeof seller==='string'?seller:org.name};
 // Seller's explicit signals only, never the Product rating or a global page badge.
 for(const k of ['isOfficial','soldByMagalu','deliveredByMagalu','medal','thermometer'])if(Object.hasOwn(org,k))fields[k]=org[k];
 const rating=org.aggregateRating;
 if(rating?.bestRating===undefined||Number(rating.bestRating)===5){
  if(rating?.ratingValue!==undefined&&/^\d(?:\.\d+)?$/.test(String(rating.ratingValue)))fields.rating=Number(rating.ratingValue);
 }
 return cleanAudit(fields,partner);
}
export function extractCollectorPrice(html,product,finalUrl){
 const start=collectorUrl(product.link),final=listingIdentity(finalUrl);
 if(!start||!final||final.partner!==start.partner)return error('listing_unconfirmed');
 const expected=product.expectedListing||(listingIdentity(product.link)?product.link:'');
 if(expected&&!sameListing(expected,final))return error('listing_changed');
 // A canonical product URL, if the document exposes one, must agree with the redirect.
 for(const tag of html.matchAll(/<link\b[^>]*>/gi)){
  if(!/\brel\s*=\s*["']canonical["']/i.test(tag[0]))continue;
  const href=tag[0].match(/\bhref\s*=\s*["']([^"']+)["']/i)?.[1];
  let canonical;try{canonical=href&&listingIdentity(new URL(href.replaceAll('&amp;','&'),finalUrl).href)}catch{}
  if(canonical&&!sameListing(canonical,final)&&!sameListing(final,canonical))return error('listing_changed');
 }
 const nodes=structuredProducts(html),matches=[];
 let rejected='price_not_found';
 for(const p of nodes){
  const title=typeof p.name==='string'?p.name.trim():'',color=typeof p.color==='string'?p.color.trim():'';
  const mismatch=productIdentity(product.name,title,color);
  if(mismatch){rejected=mismatch;continue;}
  const allOffers=[p.offers].flat().filter(Boolean),offers=allOffers.filter(o=>o?.['@type']==='Offer'&&o.priceCurrency==='BRL');
  // A competing product/offer identifier, where present, must agree with the actual listing.
  const urls=[p.url,p['@id'],...offers.map(o=>o.url)].filter(x=>typeof x==='string'&&listingIdentity(x));
  if(urls.some(url=>{const candidate=listingIdentity(url);return !sameListing(candidate,final)&&!sameListing(final,candidate)})){rejected='listing_changed';continue;}
  // Marketplace IDs in structured data, if explicitly identifiable, cannot contradict the URL.
  const ids=[p.sku,p.productID,...offers.map(o=>o.sku)].filter(x=>typeof x==='string'&&/^MLBU?-?\d{6,14}$/i.test(x));
  if(final.partner==='mercadolivre'&&ids.some(x=>{
   const v=x.toUpperCase().replace('-','');
   return v!==final.identity.replace('-','')&&v!==final.product;
  })){rejected='listing_changed';continue;}
  const explicit=urls.some(url=>sameListing(listingIdentity(url),final)||sameListing(final,listingIdentity(url)))||
   ids.some(x=>x.toUpperCase().replace('-','')===final.identity.replace('-','')||x.toUpperCase().replace('-','')===final.product);
  if(nodes.length>1&&!explicit){rejected='listing_unconfirmed';continue;}
  if(offers.length!==1||allOffers.length!==1){rejected='ambiguous_offer';continue;}
  const offer=offers[0],availability=String(offer.availability||'').split(/[\/#]/).at(-1);
  if(availability!=='InStock'){rejected=['OutOfStock','SoldOut','Discontinued'].includes(availability)?'unavailable':'price_not_found';continue;}
  // Never infer a price from installments, aggregate price ranges or recommendation cards.
  const amount=priceCents(offer.price);
  const specs=[offer.priceSpecification].flat().filter(Boolean);
  const conditional=offer.eligibleQuantity||offer.validForMemberTier||offer.eligibleCustomerType||offer.acceptedPaymentMethod||
   specs.some(spec=>spec.paymentMethod||spec.eligibleQuantity||spec.validForMemberTier||spec.price!=null&&priceCents(spec.price)!==amount);
  const until=Date.parse(offer.priceValidUntil||'');
  const expiresAt=typeof offer.priceValidUntil==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(offer.priceValidUntil)?until+86400000:until;
  const expired=offer.priceValidUntil&&(!Number.isFinite(expiresAt)||expiresAt<=Date.now());
  if(!amount||conditional||expired){rejected='price_not_found';continue;}
  if(title.length>240||color.length>80){rejected='invalid_evidence';continue;}
  matches.push({amount,storeAudit:auditFrom(offer,final.partner),evidence:{method:'jsonld_offer',listingUrl:finalUrl,listingId:final.identity,title,color}});
 }
 if(matches.length!==1)return error(matches.length?'ambiguous_offer':rejected);
 return matches[0];
}
