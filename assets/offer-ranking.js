export function compare(a,b){
  return a.cost-b.cost || b.total-a.total || a.delivery-b.delivery;
}
export function rankOffers(offers,destination,now){
  const eligible=offers.filter(o=>destination && o.destination===destination && o.fresh &&
    o.checked<=now && now-o.checked<=86400000 && !o.blocked && (!o.verdict || o.verdict.kind==='buy') && o.total>=75 &&
    Number.isSafeInteger(o.cost) && o.cost>0 && Number.isSafeInteger(o.delivery)).sort(compare);
  const [first,second]=eligible;
  const tied=!!second && compare(first,second)===0;
  return {eligible,tied,winner:second&&!tied?first:null,savings:second?second.cost-first.cost:null};
}
