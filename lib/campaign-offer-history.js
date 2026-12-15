import { previewOrigin } from './meli-oauth.js';

const DAY=86400000, HOUR=3600000;
const regionDay=ts=>Math.floor((ts-3*HOUR)/DAY);
const basisKey='public-list-channel_marketplace-unit';
export const campaignHistoryEnabled=env=>env?.CAMPAIGN_PACKAGES_ENABLED==='1'&&
 env.CAMPAIGN_CREATIVE_PROVIDER==='mercadolivre'&&env.MELI_OAUTH_ORIGIN===previewOrigin;

function validGtin(code){
 return typeof code==='string'&&/^(?:[0-9]{8}|[0-9]{12,14})$/.test(code)&&!/^0+$/.test(code)&&
  [...code].reverse().reduce((sum,d,i)=>sum+Number(d)*(i%2?3:1),0)%10===0;
}
// Derive a separate history capability, not quote eligibility. Missing or
// ambiguous official fields suppress the claim but don't change that checker.
export function publicExactHistoryBasis(item,sale){
 if(!Array.isArray(item?.variations)||item.variations.length||
    !Array.isArray(item.payment_method_prices)||item.payment_method_prices.length||
    !Array.isArray(item.tags)||item.tags.some(tag=>typeof tag!=='string'||/price_by_quantity|bulk|business|promo/i.test(tag))||
    !Array.isArray(item.attributes)||!/^MLB[0-9]+$/.test(item.catalog_product_id||'')||
    sale?.currency_id!=='BRL'||!Object.hasOwn(sale,'regular_amount')||sale.regular_amount!==null||
    (sale.type!==undefined&&sale.type!=='standard')||
    (sale.metadata!=null&&(typeof sale.metadata!=='object'||Array.isArray(sale.metadata)||Object.keys(sale.metadata).length))||
    Object.keys(sale).some(k=>/(?:payment|coupon|discount|promotion|quantity|tier)/i.test(k)))return null;

 const conditions=sale.conditions;
 if(conditions!=null&&(!conditions||typeof conditions!=='object'||Array.isArray(conditions)||
    Object.keys(conditions).some(k=>!['eligible','context_restrictions'].includes(k))||
    (conditions.eligible!==undefined&&conditions.eligible!==true)||
    (conditions.context_restrictions!==undefined&&(!Array.isArray(conditions.context_restrictions)||
     conditions.context_restrictions.some(x=>x!=='channel_marketplace')))))return null;

 const gtins=item.attributes.filter(a=>a?.id==='GTIN');
 if(gtins.length!==1||!validGtin(gtins[0].value_name))return null;
 const gtin=gtins[0].value_name.padStart(14,'0');
 const values=gtins[0].values;
 if(values!==undefined&&(!Array.isArray(values)||values.length!==1||!validGtin(values[0]?.name)||
    values[0].name.padStart(14,'0')!==gtin))return null;
 return {variantKey:'catalog:'+item.catalog_product_id+'|gtin:'+gtin,paymentKey:basisKey};
}

export function campaignHistoryIdentity({productId,listingUrl,sellerKey,variantKey,paymentKey,partner}={}){
 if(partner!=='mercadolivre'||typeof productId!=='string'||!/^[a-zA-Z0-9_-]{1,120}$/.test(productId)||
    typeof listingUrl!=='string'||!/^https:\/\/produto\.mercadolivre\.com\.br\/MLB-[0-9]+$/.test(listingUrl)||
    typeof sellerKey!=='string'||!/^[1-9][0-9]{0,18}$/.test(sellerKey)||
    typeof variantKey!=='string'||!/^catalog:MLB[0-9]+\|gtin:[0-9]{14}$/.test(variantKey)||
    paymentKey!==basisKey)return null;
 const gtin=variantKey.split(':').at(-1);
 return validGtin(gtin)?[productId,listingUrl,sellerKey,variantKey,paymentKey]:null;
}

export async function recordOfficialCampaignQuote(env, entry, checkedAt){
 if(!campaignHistoryEnabled(env)||entry?.state!=='verified'||!Number.isSafeInteger(checkedAt)||checkedAt<1||
    !Number.isSafeInteger(entry.amount)||entry.amount<1||entry.amount>100_000_000||
    !Number.isSafeInteger(entry.seller)||!/^MLB[0-9]+$/.test(entry.itemId)||!/^MLB[0-9]+$/.test(entry.catalogId)||
    !entry.auditBasis?.variantKey?.startsWith('catalog:'+entry.catalogId+'|gtin:')||
    entry.listing!=='https://produto.mercadolivre.com.br/MLB-'+entry.itemId.slice(3))return;
 const identity=campaignHistoryIdentity({
  ...entry.auditBasis,partner:'mercadolivre',productId:entry.productId,listingUrl:entry.listing,sellerKey:String(entry.seller)
 });
 if(!identity)return;
 const db=env.TRAFFIC_DB;
 const day=regionDay(checkedAt);
 await db.batch([
  db.prepare(`CREATE TABLE IF NOT EXISTS campaign_official_price_days(
   product_id TEXT NOT NULL, listing_url TEXT NOT NULL, seller_key TEXT NOT NULL,
   variant_key TEXT NOT NULL, payment_key TEXT NOT NULL, day INTEGER NOT NULL,
   checked_at INTEGER NOT NULL, amount INTEGER NOT NULL,
   PRIMARY KEY(product_id, listing_url, seller_key, variant_key, payment_key, day))`),
  db.prepare('CREATE INDEX IF NOT EXISTS campaign_official_price_retention ON campaign_official_price_days(day)'),
  db.prepare(`INSERT INTO campaign_official_price_days VALUES (?,?,?,?,?,?,?,?)
   ON CONFLICT(product_id,listing_url,seller_key,variant_key,payment_key,day) DO UPDATE SET
    checked_at=excluded.checked_at,amount=excluded.amount
   WHERE excluded.amount<campaign_official_price_days.amount OR
    (excluded.amount=campaign_official_price_days.amount AND excluded.checked_at<campaign_official_price_days.checked_at)`)
   .bind(...identity,day,checkedAt,entry.amount),
 ]);
}

export async function pruneOfficialCampaignQuotes(env, now){
 if(!campaignHistoryEnabled(env))return;
 await env.TRAFFIC_DB.prepare('DELETE FROM campaign_official_price_days WHERE day<?')
  .bind(regionDay(now)-35).run();
}

export async function readOfficialCampaignHistory(env, offer, now){
 if(!campaignHistoryEnabled(env))return [];
 const identity=campaignHistoryIdentity(offer);
 if(!identity)return [];
 let rows;try{
  ({results:rows}=await env.TRAFFIC_DB.prepare(`SELECT checked_at,amount FROM campaign_official_price_days
   WHERE product_id=? AND listing_url=? AND seller_key=? AND variant_key=? AND payment_key=? AND day BETWEEN ? AND ?
   ORDER BY day`).bind(...identity,regionDay(now)-31,regionDay(now)).all());
 }catch{return [];}
 const {productId,listingUrl,sellerKey,variantKey,paymentKey,partner}=offer;
 return (rows||[]).map(row=>({productId,listingUrl,sellerKey,variantKey,paymentKey,partner,
  checkedAt:row.checked_at,amount:row.amount,source:'official',currency:'BRL'}));
}
