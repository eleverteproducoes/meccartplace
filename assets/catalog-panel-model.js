// Presentation only: this module neither collects nor writes quotes.
export const OFFICIAL_TTL=3600000;
export const ALTERNATIVE_TTL=86400000;
export const PAGE_SIZE=10;
export const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
export function catalogState(product,published){
 const base=published.find(x=>x.id===product.id);
 return !base||!same(product,base)?'draft':base.visible?'published':'hidden';
}
export function replaceProduct(products,edited,baseline){
 if(!edited?.id)return null;
 const idx=products.findIndex(x=>x.id===edited.id);
 if(idx<0)return baseline===null&&products.length<100?[edited,...products]:null;
 if(baseline===null||!same(products[idx],baseline))return null;
 return products.map((p,i)=>i===idx?edited:p);
}
export function paginate(rows,page,size=PAGE_SIZE){
 const pages=Math.max(1,Math.ceil(rows.length/size)),current=Math.max(1,Math.min(pages,Number.isSafeInteger(page)?page:1));
 return {page:current,pages,rows:rows.slice((current-1)*size,current*size),total:rows.length};
}
const valid=(amount,checkedAt,now)=>Number.isSafeInteger(amount)&&amount>0&&amount<=100000000&&Number.isSafeInteger(checkedAt)&&checkedAt>0&&checkedAt<=now;
const sources=new Set(['official','manual','mercadolivre','magalu','facebook','shopee']);
const make=(row,now)=>row&&sources.has(row.source)&&valid(row.amount,row.checkedAt,now)?{amount:row.amount,checkedAt:row.checkedAt,source:row.source}:null;
export function catalogPrice(product,base,record,now=Date.now()){
 const unknown={state:'missing',label:'Não confirmado',amount:null,checkedAt:null,source:null};
 if(!base||product.id!==base.id)return unknown;
 if(product.link!==base.link)return {...unknown,state:'stale',label:'Desatualizado',reason:'Anúncio alterado; a cotação anterior não se aplica.'};
 if(record?.link!==product.link)return unknown;
 const h=record.health?.link===product.link?record.health:null;
 const r=record.radar?.link===product.link?record.radar:null;
 const live=make(h,now);
 const radar=make(r&&{amount:r.amount,checkedAt:r.checked,source:r.source},now);
 const official=make(record.official,now);
 const prior=make(record.prior,now);
 const candidates=[live,radar,official,prior].filter(Boolean).sort((a,b)=>b.checkedAt-a.checkedAt);
 if(!candidates.length)return unknown;
 const last=candidates[0],ttl=last.source==='official'?OFFICIAL_TTL:ALTERNATIVE_TTL;
 const newerInvalid=h?.referenceChecks?.some(x=>x.listing&&['changed','gone','unavailable'].includes(x.result)&&x.checkedAt>=last.checkedAt);
 const priorInvalid=record.prior?.state==='stale'&&record.prior.checkedAt>=last.checkedAt;
 const invalid=Boolean(newerInvalid||r?.changed||r?.available===false||priorInvalid);
 const expired=now-last.checkedAt>=ttl;
 const current=live&&live.checkedAt===last.checkedAt&&live.amount===last.amount&&live.source===last.source;
 return {...last,expires:last.checkedAt+ttl,state:expired||invalid?'stale':current?'confirmed':'unconfirmed',
  label:expired||invalid?'Desatualizado':current?'Conferido':'Não confirmado'};
}
export const priceSources={official:'Monitor oficial',manual:'Conferência manual',mercadolivre:'Mercado Livre',magalu:'Magalu',facebook:'Meta',shopee:'Shopee'};
