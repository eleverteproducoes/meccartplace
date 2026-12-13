export function parseTarget(input) {
  const raw=String(input).trim().replace(/^R\$\s*/i,'');
  if(!/^(?:\d{1,7}|\d{1,3}(?:\.\d{3})+)(?:,\d{1,2})?$/.test(raw) && !/^\d{1,7}\.\d{1,2}$/.test(raw))return null;
  const value=raw.includes(',') || /\.\d{3}$/.test(raw) ? raw.replaceAll('.','').replace(',','.') : raw;
  const cents=Math.round(Number(value)*100);
  return cents>0 && cents<=100000000 ? cents:null;
}

export function checkTarget(alert,listing,now){
  if(!listing || listing.link!==alert.link)return {state:'changed'};
  const {offer,verdict,link}=listing;
  const official=offer?.link===link && Number.isFinite(offer.price) && Number.isSafeInteger(offer.checkedAt)
    && offer.checkedAt<=now && now-offer.checkedAt<3600000;
  const manual=verdict?.link===link && Number.isSafeInteger(verdict.checked) && verdict.checked<=now
    && now-verdict.checked<86400000 && ['buy','wait','avoid'].includes(verdict.kind);
  const amount=official?Math.round(offer.price*100):manual?verdict.amount:null;
  if(!Number.isSafeInteger(amount)||amount<=0||amount>100000000)return {state:'unknown'};
  const checked=official?offer.checkedAt:verdict.checked;
  return {state:amount<=alert.target?'hit':'above',amount,checked,
    source:official?'Monitor':'Conferência manual',expires:checked+(official?3600000:86400000)};
}
