import { internalTrafficHref, previewQA, supportedAffiliateUrl, trafficContext, trafficPayload, validTrafficCampaign, validTrafficProduct } from './traffic-source.js';
const context=trafficContext(location.href);
const explicitPreviewTest=location.hostname==='feature-control-theme.meccartplace.pages.dev'&&previewQA(context.utm);
function recordTraffic(event,campaign=context.campaign){
 if(explicitPreviewTest)return;
 const body=trafficPayload(event,{...context,campaign});
 if(!navigator.sendBeacon?.('/api/traffic',body))
  fetch('/api/traffic',{method:'POST',body,keepalive:true,credentials:'same-origin'}).catch(()=>{});
}
recordTraffic('view');

// Preserve the entry source only on internal buying journeys. Never append a
// parameter to an external affiliate URL or turn navigation into a sale click.
for(const link of document.querySelectorAll('a[href]')){
 const href=link.getAttribute('href');
 if(href&&!href.startsWith('#'))link.setAttribute('href',internalTrafficHref(href,location.href,context));
}
const known=new Map([...document.querySelectorAll('a[data-traffic-product][href]')].filter(a=>validTrafficProduct(a.dataset.trafficProduct)&&supportedAffiliateUrl(a.href)).map(a=>[a.href,a.dataset.trafficProduct]));
function click(event){
 if(event.defaultPrevented||event.type==='click'&&event.button!==0||event.type==='auxclick'&&event.button!==1)return;
 const link=event.target.closest?.('a[href]');
 if(!link||!supportedAffiliateUrl(link.href))return;
 const id=link.dataset.editorialProduct||link.dataset.trafficProduct||
  (link.matches('.product-button')?link.closest('[data-product]')?.dataset.product:null)||known.get(link.href);
 if(!validTrafficProduct(id))return;
 const editorial=link.dataset.editorialCampaign;
 if(editorial&&!validTrafficCampaign(editorial))return;
 recordTraffic(id,editorial||context.campaign);
}
document.addEventListener('click',click);
document.addEventListener('auxclick',click);
