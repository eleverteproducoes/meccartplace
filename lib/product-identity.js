// Conservative title identity. Strip listing language, never discard a model number,
// quantity, colour, capacity, kit size or a variant such as Pro/Active/Intense.
export function productTitleKey(value){
 return String(value||'').slice(0,300).normalize('NFD').replace(/\p{M}/gu,'').toLowerCase()
  .replace(/\b(?:lataffa|lattaffa)\b/g,'lattafa')
  .replace(/\bxiaomi\s+redmi\b/g,'redmi')
  .replace(/\beau de parfum\b/g,'edp').replace(/\beau de toilette\b/g,'edt')
  .replace(/(\d)\s+(ml|mg|gb|tb|mah|hz|mm|cm|w|kg|g)\b/g,'$1$2')
  .replace(/[^a-z0-9]+/g,' ').trim().split(/\s+/)
  .map(token=>({fones:'fone',perfumes:'perfume',carregadores:'carregador'}[token]||token))
  .filter(token=>token&&!['original','oficial','lacrado','novo','nova','autentico','autentica','frete','gratis','oferta','promocao','de','da','do','para'].includes(token))
  .filter((token,_,tokens)=>token!=='perfume'||!tokens.some(t=>/^\d+ml$/.test(t))||tokens.length<4)
  .sort().join(' ');
}
export function identityKeys(item){
 const title=productTitleKey(item?.name??item?.product_name??item?.title);
 const catalog=String(item?.catalog_id||'').toUpperCase();
 return [title&&'title:'+title,/^MLB\d+$/.test(catalog)&&'ml-catalog:'+catalog].filter(Boolean);
}
export function productGroups(items){
 const groups=[], owners=new Map();
 for(const item of items){
  const keys=identityKeys(item), hits=[...new Set(keys.map(k=>owners.get(k)).filter(Boolean))];
  const group=hits[0]||{items:[],keys:new Set()};
  if(!hits.length)groups.push(group);
  for(const other of hits.slice(1)){
   group.items.push(...other.items);
   for(const k of other.keys){group.keys.add(k);owners.set(k,group);}
   groups.splice(groups.indexOf(other),1);
  }
  group.items.push(item);
  for(const k of keys){group.keys.add(k);owners.set(k,group);}
 }
 return groups;
}
export function sameProductIds(products,product){
 const key=productTitleKey(product?.name);
 return [...new Set([product.id,...(key?products.filter(p=>productTitleKey(p.name)===key).map(p=>p.id):[])])];
}
