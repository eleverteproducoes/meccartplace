const params = new URLSearchParams(location.search);
const campaignParam = params.get('mc_campaign');
const utmSource = (params.get('utm_source') || '').toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 24);
const trackedCampaign = /^c-[a-f0-9]{24}$/.test(campaignParam || '') ? campaignParam : null;
const explicitPreviewTest=location.hostname==='feature-control-theme.meccartplace.pages.dev'&&/^(qa|teste|smoke)$/.test(utmSource);
function recordTraffic(event,campaign=trackedCampaign) {
  if(explicitPreviewTest)return;
  const suffix = campaign ? '|' + campaign : (utmSource ? '|utm_' + utmSource : '');
  navigator.sendBeacon('/api/traffic', event + suffix);
}

recordTraffic('view');
document.querySelectorAll('[data-product] .product-button').forEach(link => {
  const product = link.closest('[data-product]').dataset.product;
  link.addEventListener('click', () => recordTraffic(product));
  link.addEventListener('auxclick', event => {
    if (event.button === 1) recordTraffic(product);
  });
});

document.querySelectorAll('a[data-editorial-campaign][data-editorial-product]').forEach(link=>{
 const {editorialCampaign,editorialProduct}=link.dataset;
 if(!/^c-[a-f0-9]{24}$/.test(editorialCampaign)||!/^[a-z0-9_-]{1,80}$/.test(editorialProduct))return;
 link.addEventListener('click',()=>recordTraffic(editorialProduct,editorialCampaign));
 link.addEventListener('auxclick',event=>{if(event.button===1)recordTraffic(editorialProduct,editorialCampaign);});
});
