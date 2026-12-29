import { today, MAX_CENTS } from '../assets/finance-model.js';
import { verifiedOffers,officialSnapshot } from './agent-policy.js';
import { receiptBoundOfficialOffers } from './price-publication-receipts.js';
import { readSite } from './site.js';

export const FACT_PRICE_EXPIRED='Preço sem cotação oficial atual para este mesmo anúncio. Atualize a cotação ou retire o valor.';
export const FACT_PRICE_CHANGED='O preço ou a data da peça não bate com a última cotação oficial. Revise a peça antes de divulgar.';
export const FACT_UNSUPPORTED='Há alegação de desconto, estoque, frete, condição, urgência ou preço não verificável. Retire a alegação antes de divulgar.';
export const PREVIEW_FACTS_WINDOW_MS=60*60*1000;
const normalize=value=>String(value||'').normalize('NFD').replace(/\p{Diacritic}/gu,'').toLowerCase().replace(/[\u200b-\u200f\ufeff]/g,'').replace(/\s+/g,' ').trim();
const neutral=[
 /(?:^|[.!?]\s+)(?:toque no link do story para abrir a vitrine e )?(?:confira|consulte|veja) (?:o )?preco(?: atual)?(?:,)? (?:o )?frete e (?:a )?(?:disponibilidade|estoque) (?:no mercado livre|na shopee|no anuncio|na loja)(?=\.|!|$)/g,
 /(?:^|[.!?]\s+)(?:confira|consulte|veja) (?:a )?disponibilidade (?:no anuncio|na loja|no mercado livre|na shopee)(?=\.|!|$)/g,
 /(?:^|[.!?]\s+)(?:confira|consulte|veja) (?:o )?preco (?:atual )?(?:no anuncio|na loja|no mercado livre|na shopee)(?=\.|!|$)/g,
];
const conditioned=/\b(?:descontos?|off|economiz\w*|economia|cashback|cup(?:om|ons)|promoc(?:ao|oes|ional)|liquidac\w*|frete\b|entrega\s+(?:gratis|garantida|hoje|amanha)|estoque|esgotad\w*|dispon[ií]ve(?:l|is)|disponibilidade|pronta entrega|ultim[ao]s? unidades?|so hoje|apenas hoje|imperdivel|(?:menor|melhor) preco|mais barat\w*|preco (?:de|por|especial|exclusivo|oficial|limitado)|parcel\w*|pix|boleto|a vista|a partir de|ate (?:hoje|amanha|domingo|segunda|terca|quarta|quinta|sexta|sabado)|por tempo limitado|preco (?:sujeito|promocional)|chances? de ganhar)\b|\d\s*(?:%|por cento)|\b\d+\s*x\s*(?:de\s*)?(?:r\s*\$|sem juros)/i;
const moneyRx=/(?:r\s*\$|brl\s*)\s*((?:\d{1,3}(?:\.\d{3})+|\d+)(?:,\d{2})?)(?!\d|[,.]\d)/gi;
const otherMoney=/(?:[$€£]|\b(?:reais|centavos)\b|\b\d{1,6}[,.]\d{2}\b|\b(?:por|de|preco|valor|a partir de|so|apenas)\s*:?\s*\d{1,8}\b(?!\s*(?:ml|g|kg|w|cm|s|dias|meses)\b))/i;
const dateRx=/\b(?:preco conferid[oa] em\s+)?(\d{2}\/\d{2}\/\d{4}|\d{4}-\d{2}-\d{2})\b/gi;
const amountOf=chunk=>Math.round(Number(chunk.replace(/\./g,'').replace(',','.'))*100);
const dateOf=v=>v.includes('/')?v.split('/').reverse().join('-'):v;

export function releaseClaims(...segments){
 const amounts=new Set(),dates=new Set();let unsupported=false;
 for(const segment of segments.flat(Infinity)){
  if(typeof segment!=='string'||!segment.trim())continue;
  let value=normalize(segment.replace(/https?:\/\/[^\s<>()]+/gi,' '));
  for(const phrase of neutral)value=value.replace(phrase,' ');
  if(conditioned.test(value))unsupported=true;
  value=value.replace(moneyRx,(_,str)=>{amounts.add(amountOf(str));return ' ';});
  value=value.replace(dateRx,(_,date)=>{dates.add(dateOf(date));return ' ';});
  if(otherMoney.test(value))unsupported=true;
 }
 if([...amounts].some(n=>!Number.isSafeInteger(n)||n<1||n>MAX_CENTS))unsupported=true;
 return {unsupported,amounts:[...amounts],dates:[...dates]};
}
export function evaluateReleaseFacts(claims,offer,destination,now=Date.now()){
 if(claims.unsupported||claims.amounts.length>1)return {ok:false,error:FACT_UNSUPPORTED};
 if(!claims.amounts.length)return {ok:true,kind:'editorial'};
 if(!offer||offer.source!=='official'||offer.product?.link!==destination||!Number.isSafeInteger(offer.checkedAt)||
  offer.checkedAt>now||offer.checkedAt<=now-PREVIEW_FACTS_WINDOW_MS)return {ok:false,error:FACT_PRICE_EXPIRED};
 if(offer.amount!==claims.amounts[0]||claims.dates.some(d=>d!==today(new Date(offer.checkedAt))))
  return {ok:false,error:FACT_PRICE_CHANGED};
 return {ok:true,kind:'price',checkedAt:offer.checkedAt,amount:offer.amount};
}
export async function verifiedReleaseOffers(db,site,now=Date.now()){
 const offers=(await verifiedOffers(db,site,now,undefined,{requireOfficialIdentity:false})).filter(offer=>offer.source==='official');
 if(!offers.length)return [];
 const monitor=await db.prepare('SELECT * FROM automation_state WHERE id=1').first();
 const raw=officialSnapshot(monitor,now);
 const observed=Object.fromEntries(offers.map(o=>[o.product.id,{...raw[o.product.id],link:o.product.link,price:o.amount/100,checkedAt:o.checkedAt}]));
 const admitted=await receiptBoundOfficialOffers(db,observed,site.products,now).catch(()=>({}));
 const approved=offers.filter(o=>admitted[o.product.id]).map(o=>({...o,checkedAt:admitted[o.product.id].checkedAt}));
 if(!approved.length)return [];
 const present=await db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='offer_reference_checks'").first();
 if(!present)return approved;
 const {results}=await db.prepare(`SELECT product_id,reference_url,MAX(checked_at) AS checked_at FROM offer_reference_checks
 WHERE result IN ('changed','gone','unavailable') AND checked_at BETWEEN ? AND ? GROUP BY product_id,reference_url`)
 .bind(now-PREVIEW_FACTS_WINDOW_MS,now).all();
 const dispute=new Map((results||[]).map(r=>[r.product_id+'|'+r.reference_url,r.checked_at]));
 return approved.filter(o=>o.checkedAt>(dispute.get(o.product.id+'|'+o.product.link)||0));
}
export async function releaseFacts(db,{productId,destination,segments,now=Date.now(),quotes,loader=verifiedReleaseOffers}){
 const claims=releaseClaims(segments);
 let quote;
 if(!claims.unsupported&&claims.amounts.length===1){
  const offers=quotes??await loader(db,await readSite(db),now).catch(()=>[]);
  quote=offers.find(q=>q.product?.id===productId&&q.product?.visible);
 }
 return evaluateReleaseFacts(claims,quote,destination,now);
}
export function creativeFactSegments(row){
 const payload=row?.reelScript||row||{}, plan=payload.videoPlan;
 const fields=x=>[x?.title,x?.headline,x?.cta,x?.caption,x?.disclosure,x?.text,x?.screenText,x?.narration,x?.voice];
 return [row?.title,row?.caption,row?.story_headline,row?.story_cta,row?.price_label,fields(payload),
  (payload.scenes||[]).map(fields),fields(plan),(plan?.scenes||[]).map(fields)];
}
